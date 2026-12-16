#!/usr/bin/env python3
"""
Render ultra-soft, short studio micro-SFX (.wav) locally on CPU using NumPy/SciPy
(and earshot fallback with bright=-0.6, dur=0.22 for custom briefs).
All outputs are strictly capped <= 0.28s with smooth fade-in (15ms) and fade-out (60ms).
"""

import argparse
import json
import os
import re
import sys
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import butter, filtfilt

from earshot import sounds
from earshot.make import make


STUDIO_SFX_MAP = {
    # Direct studio micro-SFX names
    "whoosh_soft": "whoosh_soft",
    "pop_soft": "pop_soft",
    "click_soft": "click_soft",
    # Panel / Slide / Zoom -> whoosh_soft
    "whoosh/fast": "whoosh_soft",
    "whoosh/soft": "whoosh_soft",
    "whoosh/sweep": "whoosh_soft",
    "slide/paper": "whoosh_soft",
    "slide/panel": "whoosh_soft",
    "slide/sweep": "whoosh_soft",
    # Badge / Card / Pop / Notify -> pop_soft
    "thump/door": "pop_soft",
    "thump/soft": "pop_soft",
    "thump/appear": "pop_soft",
    "notify/knock": "pop_soft",
    "notify/pop": "pop_soft",
    "notify/single": "pop_soft",
    # Click / Toggle / Tick / Hover -> click_soft
    "toggle/key_down": "click_soft",
    "toggle/micro": "click_soft",
    "success/shutter": "click_soft",
    "success/click": "click_soft",
    "tick/key": "click_soft",
    "tick/soft": "click_soft",
    "hover/fingertip": "click_soft",
    "hover_tick/soft": "click_soft",
}


def safe_filename(cue: str) -> str:
    return re.sub(r"[^a-zA-Z0-9_.-]+", "_", cue).strip("_") or "sfx"


def apply_fade_envelope(
    audio: np.ndarray,
    sr: int,
    fade_in_ms: float = 15.0,
    fade_out_ms: float = 60.0,
    max_dur_s: float = 0.28,
) -> np.ndarray:
    max_samples = max(1, int(round(max_dur_s * sr)))
    if len(audio) > max_samples:
        audio = audio[:max_samples].copy()

    n = len(audio)
    fi = min(int(round(fade_in_ms * 0.001 * sr)), max(1, n // 4))
    fo = min(int(round(fade_out_ms * 0.001 * sr)), max(1, n // 2))

    env = np.ones(n, dtype=np.float64)
    if fi > 0:
        # Raised-cosine fade-in (15ms)
        env[:fi] = 0.5 * (1.0 - np.cos(np.pi * np.linspace(0.0, 1.0, fi)))
    if fo > 0:
        # Raised-cosine fade-out (60ms)
        env[-fo:] = 0.5 * (1.0 + np.cos(np.pi * np.linspace(0.0, 1.0, fo)))

    return audio * env


def normalize_peak_db(audio: np.ndarray, target_db: float = -12.0) -> np.ndarray:
    peak = float(np.max(np.abs(audio))) if len(audio) else 0.0
    if peak < 1e-9:
        return audio
    target_amp = 10.0 ** (target_db / 20.0)
    return audio * (target_amp / peak)


def synth_whoosh_soft(sr: int = 48000, dur: float = 0.25) -> np.ndarray:
    """Filtered pink-noise sweep (low-pass 1800 Hz, 0.25s) for smooth split-panel entry/exit."""
    rng = np.random.default_rng(42)
    n = int(round(dur * sr))
    white = rng.standard_normal(n)

    # Spectral shaping to pink noise (1/sqrt(f))
    freqs = np.fft.rfftfreq(n, d=1.0 / sr)
    spec = np.fft.rfft(white)
    scale = np.ones_like(freqs)
    nz = freqs > 20.0
    scale[nz] = 1.0 / np.sqrt(freqs[nz] / 100.0)
    scale[~nz] = 0.0
    pink = np.fft.irfft(spec * scale, n=n)

    # Butterworth low-pass at 1800 Hz
    b, a = butter(3, 1800.0 / (0.5 * sr), btype="low")
    filtered = filtfilt(b, a, pink)

    # Smooth air-swell curve
    t = np.linspace(0.0, 1.0, n)
    swell = np.sin(np.pi * t) ** 1.3
    out = apply_fade_envelope(filtered * swell, sr, fade_in_ms=15.0, fade_out_ms=60.0, max_dur_s=dur)
    return normalize_peak_db(out, target_db=-14.0)


def synth_pop_soft(sr: int = 48000, dur: float = 0.12) -> np.ndarray:
    """Fast sine-wave pitch drop (320Hz -> 140Hz, 0.12s) for cards/badges."""
    n = int(round(dur * sr))
    t = np.linspace(0.0, dur, n, endpoint=False)
    # Exponential frequency glide 320 -> 140 Hz
    f_start, f_end = 320.0, 140.0
    k = np.log(f_end / f_start) / dur
    phase = 2.0 * np.pi * f_start * (np.exp(k * t) - 1.0) / k
    body = np.sin(phase) + 0.12 * np.sin(2.0 * phase)
    decay = np.exp(-18.0 * t)
    out = apply_fade_envelope(body * decay, sr, fade_in_ms=15.0, fade_out_ms=60.0, max_dur_s=dur)
    return normalize_peak_db(out, target_db=-12.0)


def synth_click_soft(sr: int = 48000, dur: float = 0.06) -> np.ndarray:
    """Warm damped 800Hz click transient (0.06s) for cursor clicks / checkmarks."""
    n = int(round(dur * sr))
    t = np.linspace(0.0, dur, n, endpoint=False)
    # Subtle downward pitch settle 800Hz -> 520Hz with fast damping
    freq = 520.0 + 280.0 * np.exp(-90.0 * t)
    phase = 2.0 * np.pi * np.cumsum(freq) / sr
    tone = np.sin(phase) * np.exp(-55.0 * t)
    # Very gentle low-passed tactile body
    b, a = butter(2, 1600.0 / (0.5 * sr), btype="low")
    warm = filtfilt(b, a, tone)
    out = apply_fade_envelope(warm, sr, fade_in_ms=15.0, fade_out_ms=60.0, max_dur_s=dur)
    return normalize_peak_db(out, target_db=-13.0)


def resolve_studio_kind(raw_cue: str) -> str | None:
    cue = (raw_cue or "").strip().lower()
    if cue in STUDIO_SFX_MAP:
        return STUDIO_SFX_MAP[cue]
    if any(k in cue for k in ("whoosh", "slide", "panel", "sweep", "zoom")):
        return "whoosh_soft"
    if any(k in cue for k in ("pop", "badge", "card", "notify", "thump", "knock")):
        return "pop_soft"
    if any(k in cue for k in ("click", "toggle", "tick", "key", "check", "shutter", "hover")):
        return "click_soft"
    return None


def write_stereo_wav(wav_path: Path, mono: np.ndarray, sr: int = 48000) -> None:
    stereo = np.column_stack([mono, mono]).astype(np.float32)
    sf.write(str(wav_path), stereo, sr, subtype="PCM_24")


def main() -> int:
    parser = argparse.ArgumentParser(description="Render soft studio micro-SFX wav files from JSON spec")
    parser.add_argument("--spec", required=True, help="Path to JSON spec file")
    parser.add_argument("--out-dir", required=True, help="Directory to store generated .wav files")
    parser.add_argument("--lufs", type=float, default=-22.0, help="Target fallback earshot LUFS (default: -22.0)")
    args = parser.parse_args()

    spec_path = Path(args.spec)
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    with spec_path.open("r", encoding="utf-8") as f:
        spec = json.load(f)

    cues = spec.get("cues", [])
    if not isinstance(cues, list):
        print(json.dumps({"ok": False, "error": "Invalid cues list"}))
        return 1

    sr = 48000
    valid_ids = set(sounds.ids())
    rendered_cache: dict[str, str] = {}
    results: list[dict] = []

    for idx, item in enumerate(cues):
        if not isinstance(item, dict):
            continue
        cue_id = str(item.get("id") or f"sfx-{idx + 1}")
        start = max(0.0, float(item.get("start", 0.0)))
        raw_cue = str(item.get("sfx_cue") or "whoosh_soft").strip()

        studio_kind = resolve_studio_kind(raw_cue) or "whoosh_soft"
        cache_key = studio_kind

        if cache_key in rendered_cache and os.path.exists(rendered_cache[cache_key]):
            wav_path = rendered_cache[cache_key]
        else:
            wav_file = out_dir / f"{safe_filename(studio_kind)}.wav"
            if studio_kind == "whoosh_soft":
                write_stereo_wav(wav_file, synth_whoosh_soft(sr=sr, dur=0.25), sr=sr)
            elif studio_kind == "pop_soft":
                write_stereo_wav(wav_file, synth_pop_soft(sr=sr, dur=0.12), sr=sr)
            elif studio_kind == "click_soft":
                write_stereo_wav(wav_file, synth_click_soft(sr=sr, dur=0.06), sr=sr)
            else:
                # Earshot fallback with damped brightness and short duration (<= 0.22s)
                if raw_cue in valid_ids:
                    make(sound=raw_cue, out=str(wav_file), lufs=args.lufs, sr=sr, bits=24, bright=-0.6, dur=0.22)
                else:
                    make(want=raw_cue.replace("/", " "), out=str(wav_file), lufs=args.lufs, sr=sr, bits=24, bright=-0.6, dur=0.22)
                data, file_sr = sf.read(str(wav_file), dtype="float64")
                if data.ndim > 1:
                    data = np.mean(data, axis=1)
                trimmed = apply_fade_envelope(data, file_sr, fade_in_ms=15.0, fade_out_ms=60.0, max_dur_s=0.28)
                write_stereo_wav(wav_file, normalize_peak_db(trimmed, target_db=-13.0), sr=file_sr)

            wav_path = str(wav_file)
            rendered_cache[cache_key] = wav_path

        results.append({
            "id": cue_id,
            "start": round(start, 3),
            "sfx_cue": raw_cue,
            "resolved_sound": studio_kind,
            "wav": wav_path,
        })

    print(json.dumps({"ok": True, "count": len(results), "cues": results}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
