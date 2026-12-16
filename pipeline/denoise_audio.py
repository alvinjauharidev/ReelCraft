#!/usr/bin/env python3
"""
Pre-Denoise Engine + Auto-Detect Noise Floor for ReelCraft.
1) Extracts raw_audio.wav (48kHz) from input video.
2) Runs DeepFilterNet3 (CPU) if available, otherwise falls back to FFmpeg `afftdn=nr=22:nf=-40`.
3) Computes background/pause RMS energy difference (noise_db) between raw_audio.wav and clean_audio.wav
   to recommend denoise intensity:
   - < 6 dB  -> 35% ("Ruangan Tenang")
   - 6-14 dB -> 70% ("Kebisingan Sedang")
   - > 14 dB -> 90% ("Bising / Outdoor")
"""

import argparse
import json
import subprocess
import sys
from pathlib import Path

import numpy as np
import soundfile as sf


def extract_raw_audio(video_path: Path, raw_wav: Path, sr: int = 48000) -> None:
    subprocess.run(
        [
            "ffmpeg", "-hide_banner", "-y", "-nostdin",
            "-i", str(video_path),
            "-vn", "-acodec", "pcm_s16le", "-ar", str(sr), "-ac", "1",
            str(raw_wav),
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )


def run_deepfilternet(raw_wav: Path, clean_wav: Path) -> bool:
    try:
        from df.enhance import enhance, init_df, load_audio, save_audio  # type: ignore
    except ImportError:
        return False

    model, df_state, _ = init_df()
    audio, _ = load_audio(str(raw_wav), sr=df_state.sr())
    enhanced = enhance(model, df_state, audio)
    save_audio(str(clean_wav), enhanced, df_state.sr())
    return True


def run_ffmpeg_afftdn(raw_wav: Path, clean_wav: Path, sr: int = 48000) -> None:
    subprocess.run(
        [
            "ffmpeg", "-hide_banner", "-y", "-nostdin",
            "-i", str(raw_wav),
            "-af", "highpass=f=65,afftdn=nr=22:nf=-40",
            "-acodec", "pcm_s16le", "-ar", str(sr), "-ac", "1",
            str(clean_wav),
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )


def compute_noise_floor_metrics(raw_wav: Path, clean_wav: Path) -> dict:
    raw, sr_r = sf.read(str(raw_wav), dtype="float64")
    clean, sr_c = sf.read(str(clean_wav), dtype="float64")
    if raw.ndim > 1:
        raw = np.mean(raw, axis=1)
    if clean.ndim > 1:
        clean = np.mean(clean, axis=1)

    n = min(len(raw), len(clean))
    if n < 480:
        return {
            "noise_db": 0.0,
            "noise_category": "low",
            "noise_label": "Ruangan Tenang",
            "recommended_intensity": 35,
        }

    raw = raw[:n]
    clean = clean[:n]

    # 50ms frames to measure pause/background noise floor (bottom 20% non-zero energy frames)
    hop = max(1, int(0.05 * sr_r))
    frames = n // hop
    if frames < 4:
        rms_raw = float(np.sqrt(np.mean(raw ** 2) + 1e-12))
        rms_clean = float(np.sqrt(np.mean(clean ** 2) + 1e-12))
        diff_rms = float(np.sqrt(np.mean((raw - clean) ** 2) + 1e-12))
        noise_db = max(0.0, 20.0 * np.log10((rms_raw + 1e-9) / (rms_clean + 1e-9)))
        if noise_db < 1.0 and diff_rms > 1e-5:
            noise_db = max(0.0, 20.0 * np.log10((rms_raw + 1e-9) / max(1e-9, rms_raw - diff_rms)))
    else:
        raw_f = raw[: frames * hop].reshape(frames, hop)
        clean_f = clean[: frames * hop].reshape(frames, hop)
        raw_rms_f = np.sqrt(np.mean(raw_f ** 2, axis=1) + 1e-12)
        clean_rms_f = np.sqrt(np.mean(clean_f ** 2, axis=1) + 1e-12)

        # Select quietest 25% of frames (excluding pure digital silence < -70 dBFS)
        valid = raw_rms_f > 3e-4
        if np.sum(valid) >= 3:
            idx_sorted = np.argsort(raw_rms_f[valid])
            k = max(1, int(len(idx_sorted) * 0.25))
            sel = idx_sorted[:k]
            bg_raw = float(np.median(raw_rms_f[valid][sel]))
            bg_clean = float(np.median(clean_rms_f[valid][sel]))
            noise_db = max(0.0, 20.0 * np.log10((bg_raw + 1e-9) / (bg_clean + 1e-9)))
        else:
            noise_db = 0.0

    noise_db = round(float(noise_db), 2)
    if noise_db < 6.0:
        category = "low"
        label = "Ruangan Tenang"
        rec = 35
    elif noise_db <= 14.0:
        category = "moderate"
        label = "Kebisingan Sedang"
        rec = 70
    else:
        category = "high"
        label = "Bising / Outdoor"
        rec = 90

    return {
        "noise_db": noise_db,
        "noise_category": category,
        "noise_label": label,
        "recommended_intensity": rec,
    }


def prepare_denoise_for_video(video_path: Path, out_dir: Path) -> dict:
    out_dir.mkdir(parents=True, exist_ok=True)
    raw_wav = out_dir / "raw_audio.wav"
    clean_wav = out_dir / "clean_audio.wav"

    extract_raw_audio(video_path, raw_wav, sr=48000)
    used_df = run_deepfilternet(raw_wav, clean_wav)
    if not used_df:
        run_ffmpeg_afftdn(raw_wav, clean_wav, sr=48000)

    metrics = compute_noise_floor_metrics(raw_wav, clean_wav)
    return {
        "ok": True,
        "engine": "deepfilternet3" if used_df else "ffmpeg-afftdn",
        "raw_audio": str(raw_wav),
        "clean_audio": str(clean_wav),
        **metrics,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Pre-denoise audio and auto-detect noise floor")
    parser.add_argument("--video", required=True, help="Input video path")
    parser.add_argument("--out-dir", required=True, help="Output directory for raw_audio.wav and clean_audio.wav")
    args = parser.parse_args()

    res = prepare_denoise_for_video(Path(args.video), Path(args.out_dir))
    print(json.dumps(res))
    return 0


if __name__ == "__main__":
    sys.exit(main())
