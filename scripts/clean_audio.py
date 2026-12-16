#!/usr/bin/env python3
"""
Broadcast Audio Cleaning & Strict Muxing Pipeline (DeepFilterNet3 + FFmpeg Mastering).

Strict Order:
  1. Extract raw audio from input video to 48kHz mono WAV (`raw_audio.wav`).
  2. Run DeepFilterNet3 CPU (`df.enhance` / `deepFilter`) -> `./temp_audio/raw_audio_DeepFilterNet3.wav`.
  3. Run FFmpeg broadcast mastering (`highpass=f=80,acompressor=threshold=-18dB:ratio=3:attack=5:release=50,loudnorm=I=-16:TP=-1.5:LRA=11`) -> `clean_master.wav`.
  4. (Optional `--mux <out.mp4>`) Mux video with `-map 0:v:0 -map 1:a:0` so original noisy audio is completely discarded.
"""

from __future__ import annotations

import argparse
import contextlib
import json
import subprocess
import sys
import types
from pathlib import Path


def _ensure_torchaudio_compat() -> None:
    """Provide torchaudio.backend.common shim for DeepFilterNet 0.5.6 on torchaudio >= 2.2."""
    import torchaudio  # type: ignore

    if "torchaudio.backend" not in sys.modules:
        m_b = types.ModuleType("torchaudio.backend")
        m_c = types.ModuleType("torchaudio.backend.common")

        class _AudioMetaData:
            def __init__(
                self,
                sample_rate: int = 48000,
                num_frames: int = 0,
                num_channels: int = 1,
                bits_per_sample: int = 16,
                encoding: str = "PCM_S",
            ) -> None:
                self.sample_rate = sample_rate
                self.num_frames = num_frames
                self.num_channels = num_channels
                self.bits_per_sample = bits_per_sample
                self.encoding = encoding

        m_c.AudioMetaData = getattr(torchaudio, "AudioMetaData", _AudioMetaData)
        m_b.common = m_c  # type: ignore[attr-defined]
        sys.modules["torchaudio.backend"] = m_b
        sys.modules["torchaudio.backend.common"] = m_c


def extract_raw_audio(input_video: Path, raw_wav: Path) -> None:
    subprocess.run(
        [
            "ffmpeg", "-hide_banner", "-y", "-nostdin",
            "-i", str(input_video),
            "-vn", "-acodec", "pcm_s16le", "-ar", "48000", "-ac", "1",
            str(raw_wav),
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )


def run_deepfilternet3(raw_wav: Path, temp_dir: Path) -> tuple[Path, str]:
    temp_dir.mkdir(parents=True, exist_ok=True)
    expected_out = temp_dir / f"{raw_wav.stem}_DeepFilterNet3.wav"
    if expected_out.exists():
        expected_out.unlink()

    try:
        import soundfile as sf  # type: ignore
        import torch  # type: ignore

        _ensure_torchaudio_compat()
        from df.enhance import enhance, init_df  # type: ignore

        torch.set_num_threads(4)
        with contextlib.redirect_stdout(sys.stderr):
            model, df_state, _ = init_df()
            data, sr = sf.read(str(raw_wav), dtype="float32")
            if data.ndim > 1:
                data = data.mean(axis=1)
            audio_tensor = torch.from_numpy(data).unsqueeze(0)
            enhanced = enhance(model, df_state, audio_tensor)
        out_np = enhanced.squeeze(0).cpu().numpy()
        sf.write(str(expected_out), out_np, int(df_state.sr()), subtype="PCM_16")
        return expected_out, "deepfilternet3"
    except Exception:
        # Fallback to FFmpeg afftdn only if DeepFilterNet3 is unavailable
        subprocess.run(
            [
                "ffmpeg", "-hide_banner", "-y", "-nostdin",
                "-i", str(raw_wav),
                "-af", "highpass=f=80,afftdn=nr=22:nf=-40",
                "-acodec", "pcm_s16le", "-ar", "48000", "-ac", "1",
                str(expected_out),
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        return expected_out, "ffmpeg-afftdn-fallback"


def enhance_denoised_wav(denoised_wav: Path, enhanced_wav: Path) -> None:
    """Apply Premiere Pro Vocal Enhancer chain (Warmth EQ + Boxiness Cut + De-Esser + Compressor + Limiter + Loudnorm)."""
    af_chain = (
        "highpass=f=85,"
        "equalizer=f=180:width_type=o:width=1.2:g=4.5,"
        "equalizer=f=450:width_type=o:width=1.0:g=-3.0,"
        "equalizer=f=3500:width_type=o:width=1.5:g=2.5,"
        "deesser=i=0.4:m=0.5:f=0.5:s=o,"
        "acompressor=threshold=-22dB:ratio=4.5:attack=4:release=60:makeup=4dB,"
        "alimiter=limit=0.95,"
        "loudnorm=I=-16:TP=-1.5:LRA=11"
    )
    subprocess.run(
        [
            "ffmpeg", "-hide_banner", "-y", "-nostdin",
            "-i", str(denoised_wav),
            "-af", af_chain,
            "-acodec", "pcm_s16le", "-ar", "48000", "-ac", "1",
            str(enhanced_wav),
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )


def normalize_denoised_wav(df_wav: Path, out_wav: Path) -> None:
    """Normalize DeepFilterNet3 output to -16 LUFS without Vocal Enhancer EQ (Dry reference)."""
    subprocess.run(
        [
            "ffmpeg", "-hide_banner", "-y", "-nostdin",
            "-i", str(df_wav),
            "-af", "highpass=f=80,alimiter=limit=0.95,loudnorm=I=-16:TP=-1.5:LRA=11",
            "-acodec", "pcm_s16le", "-ar", "48000", "-ac", "1",
            str(out_wav),
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )


def master_audio(df_wav: Path, clean_master_wav: Path) -> None:
    enhance_denoised_wav(df_wav, clean_master_wav)


def mux_strict(input_video: Path, clean_master_wav: Path, output_video: Path) -> None:
    output_video.parent.mkdir(parents=True, exist_ok=True)
    tmp_out = output_video.with_name(f"{output_video.stem}.mux.tmp{output_video.suffix}")
    subprocess.run(
        [
            "ffmpeg", "-hide_banner", "-y", "-nostdin",
            "-i", str(input_video),
            "-i", str(clean_master_wav),
            "-map", "0:v:0",
            "-map", "1:a:0",
            "-c:v", "copy",
            "-c:a", "aac",
            "-b:a", "192k",
            "-ar", "48000",
            "-shortest",
            "-movflags", "+faststart",
            str(tmp_out),
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    tmp_out.replace(output_video)


def clean_video_audio(input_video: Path, out_dir: Path, mux_out: Path | None = None, dry_mux: bool = False) -> dict:
    out_dir.mkdir(parents=True, exist_ok=True)
    raw_wav = out_dir / "raw_audio.wav"
    temp_dir = out_dir / "temp_audio"
    denoised_wav = out_dir / "audio_denoised.wav"
    clean_master = out_dir / "clean_master.wav"

    extract_raw_audio(input_video, raw_wav)
    df_wav, engine = run_deepfilternet3(raw_wav, temp_dir)
    normalize_denoised_wav(df_wav, denoised_wav)
    enhance_denoised_wav(denoised_wav, clean_master)

    if mux_out is not None:
        mux_strict(input_video, denoised_wav if dry_mux else clean_master, mux_out)

    return {
        "ok": True,
        "engine": engine,
        "raw_audio": str(raw_wav),
        "deepfilter_wav": str(df_wav),
        "audio_denoised": str(denoised_wav),
        "clean_master": str(clean_master),
        "muxed_video": str(mux_out) if mux_out else None,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Clean video audio via DeepFilterNet3 + FFmpeg mastering")
    parser.add_argument("--input", required=True, help="Input video file (.mp4)")
    parser.add_argument("--out-dir", required=True, help="Directory for raw_audio.wav, temp_audio/, clean_master.wav")
    parser.add_argument("--mux", default=None, help="Optional output video path with strict -map 0:v:0 -map 1:a:0")
    args = parser.parse_args()

    res = clean_video_audio(
        Path(args.input),
        Path(args.out_dir),
        Path(args.mux) if args.mux else None,
    )
    print(json.dumps(res))
    return 0


if __name__ == "__main__":
    sys.exit(main())
