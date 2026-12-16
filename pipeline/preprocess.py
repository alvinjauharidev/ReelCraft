#!/usr/bin/env python3
"""
ReelCraft 0-token pre-processing pipeline.

    upload ──► auto-editor (cut silence) ──► faster-whisper (word timestamps)
                                         └─► transcript.json  (+ transcript.srt)

No LLM is involved: this stage costs zero tokens. The agent only ever reads the
resulting `transcript.json` (Hemat Token mode) instead of the raw video.

Progress is written atomically to `<out-dir>/status.json` so any process
(Next.js API, CLI, Docker healthcheck) can poll it, and also echoed to stdout as
JSON lines.

Usage:
    .venv/bin/python pipeline/preprocess.py \
        --job demo --input shared-media/uploads/demo/source.mp4 \
        --out-dir shared-media/processed/demo [--model base] [--compute-type int8]
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import time
import traceback
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
VENV_BIN = Path(sys.executable).parent


class Status:
    """Atomic status.json writer + JSON-lines echo."""

    def __init__(self, job: str, out_dir: Path, source: str):
        self.path = out_dir / "status.json"
        self.state = {
            "job": job,
            "state": "running",
            "stage": "queued",
            "progress": 0.0,
            "message": "Queued",
            "source": source,
            "startedAt": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
            "updatedAt": None,
            "stages": {
                "probe": "pending",
                "cut": "pending",
                "transcribe": "pending",
            },
            "outputs": {},
            "error": None,
        }
        self._last_write = 0.0

    def update(self, force: bool = False, **fields):
        self.state.update(fields)
        self.state["updatedAt"] = time.strftime("%Y-%m-%dT%H:%M:%S%z")
        now = time.time()
        if not force and now - self._last_write < 0.25:
            return
        self._last_write = now
        tmp = self.path.with_suffix(".json.tmp")
        tmp.write_text(json.dumps(self.state, indent=2, ensure_ascii=False), encoding="utf-8")
        os.replace(tmp, self.path)
        print(json.dumps({"event": "status", **{k: self.state[k] for k in ("stage", "progress", "message", "state")}}), flush=True)

    def stage(self, name: str, value: str, **fields):
        self.state["stages"][name] = value
        self.update(force=True, **fields)


def rel(path: Path) -> str:
    """Path relative to the project root: the shared-media contract."""
    try:
        return path.resolve().relative_to(ROOT).as_posix()
    except ValueError:
        return str(path)


def ffprobe(path: Path) -> dict:
    out = subprocess.run(
        [
            "ffprobe", "-v", "error", "-print_format", "json",
            "-show_entries", "format=duration:stream=codec_type,width,height,r_frame_rate,sample_aspect_ratio:stream_side_data=rotation:stream_tags=rotate",
            str(path),
        ],
        capture_output=True, text=True, check=True,
    )
    data = json.loads(out.stdout or "{}")
    video = next((s for s in data.get("streams", []) if s.get("codec_type") == "video"), {})
    has_audio = any(s.get("codec_type") == "audio" for s in data.get("streams", []))
    fps = 30.0
    if video.get("r_frame_rate") and "/" in video["r_frame_rate"]:
        num, den = video["r_frame_rate"].split("/")
        fps = round(float(num) / float(den or 1), 3) if float(den or 1) else 30.0

    raw_w = int(video.get("width") or 0)
    raw_h = int(video.get("height") or 0)
    sar = video.get("sample_aspect_ratio") or "1:1"
    if ":" in sar:
        try:
            sn, sd = sar.split(":")
            if float(sn) > 0 and float(sd) > 0:
                raw_w = int(round(raw_w * (float(sn) / float(sd))))
        except ValueError:
            pass

    rot = 0
    if video.get("tags", {}).get("rotate"):
        try:
            rot = int(float(video["tags"]["rotate"]))
        except ValueError:
            rot = 0
    else:
        for sd in video.get("side_data_list") or []:
            if "rotation" in sd:
                rot = int(float(sd["rotation"]))
                break
    if abs(rot) % 360 in (90, 270) and raw_w and raw_h:
        raw_w, raw_h = raw_h, raw_w

    return {
        "duration": float(data.get("format", {}).get("duration", 0) or 0),
        "width": raw_w or video.get("width"),
        "height": raw_h or video.get("height"),
        "fps": fps,
        "hasAudio": has_audio,
    }


def run_auto_editor(src: Path, dst: Path, margin: str, status: Status, lo: float, hi: float) -> None:
    exe = VENV_BIN / "auto-editor"
    cmd = [str(exe if exe.exists() else "auto-editor"), str(src), "-o", str(dst),
           "--margin", margin, "--progress", "machine", "--no-open"]
    threads = os.environ.get("FFMPEG_THREADS")
    proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, bufsize=1)
    pattern = re.compile(r"^(?P<title>.*?)~(?P<cur>[\d.]+)~(?P<total>[\d.]+)~")
    phase = 0  # 0 = analyse, 1 = encode
    tail: list[str] = []
    assert proc.stdout is not None
    buf = ""
    while True:
        ch = proc.stdout.read(1)
        if ch == "" and proc.poll() is not None:
            break
        if ch in ("\r", "\n"):
            line, buf = buf.strip(), ""
            if not line:
                continue
            tail.append(line)
            tail[:] = tail[-20:]
            m = pattern.match(line)
            if not m:
                continue
            title = m.group("title").strip()
            cur, total = float(m.group("cur")), float(m.group("total")) or 1.0
            if title.lower().startswith("analyz"):
                phase = 0
            else:
                phase = 1
            frac = (0.3 * min(cur / total, 1.0)) if phase == 0 else (0.3 + 0.7 * min(cur / total, 1.0))
            status.update(progress=round(lo + (hi - lo) * frac, 1),
                          message=f"auto-editor: {'analysing silence' if phase == 0 else 'rendering cut'} ({int(frac * 100)}%)")
        else:
            buf += ch
    if proc.wait() != 0 or not dst.exists():
        raise RuntimeError("auto-editor failed:\n" + "\n".join(tail[-10:]))
    _ = threads  # reserved: auto-editor follows ffmpeg defaults


def decode_audio_ffmpeg(media: Path, sr: int = 16000):
    """Decode to float32 mono PCM with the system ffmpeg.

    faster-whisper's own decoder depends on a specific PyAV API that newer PyAV
    releases (pulled in by auto-editor) removed; piping through ffmpeg keeps the
    two packages independent of each other.
    """
    import numpy as np

    proc = subprocess.run(
        ["ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error", "-i", str(media),
         "-vn", "-ac", "1", "-ar", str(sr), "-f", "f32le", "-"],
        capture_output=True, check=True,
    )
    return np.frombuffer(proc.stdout, dtype=np.float32).copy()


def run_whisper(media: Path, duration: float, args, status: Status, lo: float, hi: float) -> dict:
    from faster_whisper import WhisperModel  # imported lazily: heavy

    cpu_threads = int(os.environ.get("WHISPER_CPU_THREADS", "0") or 0)
    status.update(force=True, message=f"Loading faster-whisper '{args.model}' ({args.compute_type}, CPU)…",
                  progress=lo)
    model = WhisperModel(
        args.model,
        device=args.device,
        compute_type=args.compute_type,
        cpu_threads=cpu_threads,
        download_root=os.environ.get("WHISPER_MODEL_DIR") or None,
    )
    language = None if args.language in (None, "", "auto") else args.language
    status.update(force=True, message="Decoding audio (ffmpeg → 16 kHz mono)…")
    audio = decode_audio_ffmpeg(media)
    segments_iter, info = model.transcribe(
        audio,
        language=language,
        word_timestamps=True,
        vad_filter=args.vad,
        beam_size=args.beam_size,
        condition_on_previous_text=False,
    )
    total = max(duration or info.duration or 1.0, 0.01)
    segments, words = [], []
    for seg in segments_iter:
        seg_words = []
        for w in seg.words or []:
            item = {
                "text": w.word.strip(),
                "start": round(max(0.0, w.start), 3),
                "end": round(min(w.end, total), 3),
                "probability": round(w.probability, 3),
            }
            seg_words.append(item)
            words.append(item)
        segments.append({
            "id": seg.id,
            "start": round(seg.start, 3),
            "end": round(min(seg.end, total), 3),
            "text": seg.text.strip(),
            "words": seg_words,
        })
        frac = min(seg.end / total, 1.0)
        status.update(progress=round(lo + (hi - lo) * frac, 1),
                      message=f"faster-whisper: {int(frac * 100)}% · {len(words)} words")
    return {
        "language": info.language,
        "languageProbability": round(info.language_probability, 3),
        "segments": segments,
        "words": words,
    }


def srt_ts(t: float) -> str:
    ms = int(round(max(t, 0) * 1000))
    return f"{ms // 3600000:02d}:{ms % 3600000 // 60000:02d}:{ms % 60000 // 1000:02d},{ms % 1000:03d}"


def write_srt(segments: list[dict], path: Path) -> None:
    lines = []
    for i, seg in enumerate(segments, 1):
        lines += [str(i), f"{srt_ts(seg['start'])} --> {srt_ts(seg['end'])}", seg["text"], ""]
    path.write_text("\n".join(lines), encoding="utf-8")


def main() -> int:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--job", required=True)
    p.add_argument("--input", required=True)
    p.add_argument("--out-dir", required=True)
    p.add_argument("--model", default=os.environ.get("WHISPER_MODEL", "base"))
    p.add_argument("--compute-type", default=os.environ.get("WHISPER_COMPUTE_TYPE", "int8"))
    p.add_argument("--device", default=os.environ.get("WHISPER_DEVICE", "cpu"))
    p.add_argument("--language", default=os.environ.get("WHISPER_LANGUAGE", "auto"))
    p.add_argument("--beam-size", type=int, default=int(os.environ.get("WHISPER_BEAM_SIZE", "1")))
    p.add_argument("--margin", default=os.environ.get("AUTO_EDITOR_MARGIN", "0.2s"))
    p.add_argument("--vad", action="store_true", default=os.environ.get("WHISPER_VAD", "0") == "1")
    p.add_argument("--skip-cut", action="store_true")
    p.add_argument("--stabilize", action="store_true")
    p.add_argument("--smoothness", type=float, default=50.0)
    args = p.parse_args()

    os.chdir(ROOT)  # every path in the shared-media contract is root-relative
    src = Path(args.input)
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    status = Status(args.job, out_dir, rel(src))
    status.update(force=True, stage="probe", message="Probing source…")

    try:
        # 1. probe -----------------------------------------------------------
        status.stage("probe", "running", progress=1)
        meta_src = ffprobe(src)
        status.stage("probe", "done", progress=5, message=f"Source {meta_src['duration']:.1f}s "
                     f"{meta_src['width']}x{meta_src['height']}@{meta_src['fps']}")

        # 1b. Optional 2-Pass Smooth Video Stabilizer (libvidstab) --------------
        video_src = src
        stabilizer_info: dict = {"stabilized": False}
        if args.stabilize:
            s_val = max(10.0, min(100.0, float(args.smoothness)))
            smoothing = round(8 + (s_val / 100.0) * 37)
            maxshift = round(20 + (s_val / 100.0) * 60)
            maxangle = f"{(s_val / 100.0) * 0.10:.3f}"

            trf_path = out_dir / "transforms.trf"
            stabilized_mp4 = out_dir / "video_stabilized.mp4"

            status.update(
                force=True,
                stage="stabilize",
                progress=6,
                message="Menganalisis & menstabilkan guncangan video (Smooth Stabilizer)...",
            )
            # Pass 1: Detect camera shake vectors
            subprocess.run(
                [
                    "ffmpeg", "-hide_banner", "-y", "-nostdin",
                    "-i", str(src),
                    "-vf", f"vidstabdetect=shakiness=8:accuracy=15:result={trf_path.as_posix()}",
                    "-f", "null", "-",
                ],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            # Pass 2: Smooth stabilization + adaptive auto-zoom (optzoom=2, zero black borders)
            subprocess.run(
                [
                    "ffmpeg", "-hide_banner", "-y", "-nostdin",
                    "-i", str(src),
                    "-vf", (
                        f"vidstabtransform=input={trf_path.as_posix()}:smoothing={smoothing}"
                        f":maxshift={maxshift}:maxangle={maxangle}:optzoom=2:zoomspeed=0.15"
                        f":interpol=bicubic,unsharp=5:5:0.8:3:3:0.4"
                    ),
                    "-c:v", "libx264", "-crf", "18", "-preset", "fast", "-an",
                    str(stabilized_mp4),
                ],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            video_src = stabilized_mp4
            stabilizer_info = {
                "stabilized": True,
                "smoothness": s_val,
                "smoothing": smoothing,
                "maxshift": maxshift,
                "maxangle": maxangle,
            }

        # 2. DeepFilterNet3 + FFmpeg Mastering + Strict Muxing ---------------
        # Audio is always extracted & cleaned from raw `src`, then strictly muxed onto `video_src` (-map 0:v:0 -map 1:a:0)
        work_src = video_src
        denoise_info: dict = {}
        if meta_src["hasAudio"]:
            status.update(force=True, stage="denoise", progress=9,
                          message="DeepFilterNet3: cleaning audio & mastering (-16 LUFS)…")
            sys.path.insert(0, str(ROOT / "scripts"))
            from clean_audio import clean_video_audio, enhance_denoised_wav, mux_strict  # type: ignore
            from denoise_audio import compute_noise_floor_metrics  # type: ignore

            cleaned_src = out_dir / "cleaned_source.mp4"
            cres = clean_video_audio(src, out_dir, mux_out=None, dry_mux=True)
            mux_strict(video_src, Path(cres["audio_denoised"]), cleaned_src)
            work_src = cleaned_src

            try:
                metrics = compute_noise_floor_metrics(
                    Path(cres["raw_audio"]),
                    Path(cres["deepfilter_wav"]),
                )
            except Exception:
                metrics = {
                    "noise_db": 8.0,
                    "noise_category": "moderate",
                    "noise_label": "Kebisingan Sedang",
                    "recommended_intensity": 70,
                }
            denoise_info = {
                "recommended_intensity": metrics.get("recommended_intensity", 70),
                "noise_db": metrics.get("noise_db", 8.0),
                "noise_category": metrics.get("noise_category", "moderate"),
                "noise_label": metrics.get("noise_label", "Kebisingan Sedang"),
                "denoise_engine": cres.get("engine", "deepfilternet3-cli"),
                "clean_master_wav": rel(Path(cres["clean_master"])),
            }

        # 3. auto-editor (on cleaned_source.mp4 so video & clean audio cut in sync)
        cut = out_dir / "cut.mp4"
        if args.skip_cut or not meta_src["hasAudio"]:
            shutil.copyfile(work_src, cut)
            status.stage("cut", "skipped", stage="cut", progress=45,
                         message="Silence cut skipped (no audio track)" if not meta_src["hasAudio"] else "Silence cut skipped")
        else:
            status.stage("cut", "running", stage="cut", progress=12, message="auto-editor: starting…")
            run_auto_editor(work_src, cut, args.margin, status, 12, 45)
            status.stage("cut", "done", progress=45, message="Silence removed")
        meta_cut = ffprobe(cut)

        # Extract post-cut audio_denoised.wav (Dry) & generate audio_enhanced.wav (Wet) for 1:1 preview & render mix
        if meta_cut["hasAudio"]:
            denoised_cut_wav = out_dir / "audio_denoised.wav"
            enhanced_cut_wav = out_dir / "audio_enhanced.wav"
            subprocess.run(
                [
                    "ffmpeg", "-hide_banner", "-y", "-nostdin",
                    "-i", str(cut),
                    "-vn", "-acodec", "pcm_s16le", "-ar", "48000", "-ac", "1",
                    str(denoised_cut_wav),
                ],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            enhance_denoised_wav(denoised_cut_wav, enhanced_cut_wav)
            denoise_info["audio_denoised_url"] = f"/api/media/processed/{args.job}/audio_denoised.wav"
            denoise_info["audio_enhanced_url"] = f"/api/media/processed/{args.job}/audio_enhanced.wav"
            denoise_info["raw_audio_url"] = denoise_info["audio_denoised_url"]
            denoise_info["clean_audio_url"] = denoise_info["audio_enhanced_url"]

        # 4. faster-whisper --------------------------------------------------
        status.stage("transcribe", "running", stage="transcribe", progress=46)
        if meta_cut["hasAudio"]:
            asr = run_whisper(cut, meta_cut["duration"], args, status, 46, 98)
        else:
            asr = {"language": None, "languageProbability": 0, "segments": [], "words": []}
        transcript = {
            "schema": "reelcraft/transcript@1",
            "job": args.job,
            "media": rel(cut),
            "source": rel(src),
            "duration": round(meta_cut["duration"], 3),
            "sourceDuration": round(meta_src["duration"], 3),
            "removedSeconds": round(max(meta_src["duration"] - meta_cut["duration"], 0), 3),
            "video": {k: meta_cut[k] for k in ("width", "height", "fps")},
            "asr": {"engine": "faster-whisper", "model": args.model, "computeType": args.compute_type,
                    "device": args.device},
            **asr,
        }
        tpath = out_dir / "transcript.json"
        tpath.write_text(json.dumps(transcript, indent=2, ensure_ascii=False), encoding="utf-8")
        write_srt(asr["segments"], out_dir / "transcript.srt")

        # Write captions.json with clean 2-4 word phrases + word-level timestamps
        caption_cues = []
        words_list = asr.get("words") or []
        if words_list:
            chunk_size = 3
            for idx in range(0, len(words_list), chunk_size):
                chunk = words_list[idx : idx + chunk_size]
                caption_cues.append({
                    "id": f"cap-{len(caption_cues) + 1}",
                    "start": round(float(chunk[0]["start"]), 3),
                    "end": round(float(chunk[-1]["end"]), 3),
                    "text": " ".join(str(w["text"]).strip() for w in chunk if str(w.get("text", "")).strip()),
                    "words": [
                        {"text": str(w["text"]).strip(), "start": round(float(w["start"]), 3), "end": round(float(w["end"]), 3)}
                        for w in chunk
                    ],
                })
        else:
            for idx, seg in enumerate(asr.get("segments") or []):
                caption_cues.append({
                    "id": f"cap-{idx + 1}",
                    "start": round(float(seg["start"]), 3),
                    "end": round(float(seg["end"]), 3),
                    "text": str(seg.get("text", "")).strip(),
                    "words": [],
                })
        cpath = out_dir / "captions.json"
        cpath.write_text(
            json.dumps(
                {
                    "schema": "reelcraft/captions@1",
                    "job": args.job,
                    "style": "embed",
                    "cues": caption_cues,
                },
                indent=2,
                ensure_ascii=False,
            ),
            encoding="utf-8",
        )
        status.stage("transcribe", "done")

        status.update(
            force=True,
            state="done",
            stage="done",
            progress=100,
            message=f"Ready · {meta_cut['duration']:.1f}s after cut "
                    f"(-{transcript['removedSeconds']:.1f}s) · {len(asr['words'])} words",
            outputs={
                "cut": rel(cut),
                "transcript": rel(tpath),
                "captions": rel(cpath),
                "srt": rel(out_dir / "transcript.srt"),
                "duration": transcript["duration"],
                "sourceDuration": transcript["sourceDuration"],
                "words": len(asr["words"]),
                "language": asr["language"],
                "video": transcript["video"],
                **stabilizer_info,
                **denoise_info,
            },
            **stabilizer_info,
            **denoise_info,
        )
        return 0
    except Exception as exc:  # noqa: BLE001 — surface everything to the UI
        status.update(force=True, state="error", message=str(exc).splitlines()[0][:300],
                      error={"message": str(exc), "trace": traceback.format_exc()[-4000:]})
        return 1


if __name__ == "__main__":
    sys.exit(main())
