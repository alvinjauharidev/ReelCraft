#!/usr/bin/env python3
"""
Sub-pixel Face-Anchored Camera Framing, Ultra-Smooth Dynamic Zoom,
Bottom Dark Gradient Vignette, and Warm Radial Light Leak (#FC9301).

Uses OpenCV (cv2.CascadeClassifier + cv2.warpAffine INTER_LANCZOS4 + BORDER_REPLICATE)
and pipes raw frames to FFmpeg for fast encoding.
"""

from __future__ import annotations

import argparse
import json
import math
import subprocess
import sys
from pathlib import Path

import cv2
import numpy as np


def ease_in_out_sine(t: float) -> float:
    t = max(0.0, min(1.0, t))
    return 0.5 * (1.0 - math.cos(math.pi * t))


def ease_in_out_cubic(t: float) -> float:
    t = max(0.0, min(1.0, t))
    return 4.0 * (t ** 3) if t < 0.5 else 1.0 - ((-2.0 * t + 2.0) ** 3) / 2.0


def detect_face_anchor(video_path: str, width: int, height: int) -> tuple[float, float]:
    cap = cv2.VideoCapture(video_path)
    total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT)) or 100
    cascade = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")
    xs: list[float] = []
    ys: list[float] = []

    for idx in np.linspace(3, max(8, total - 3), 10, dtype=int):
        cap.set(cv2.CAP_PROP_POS_FRAMES, int(idx))
        ok, frame = cap.read()
        if not ok or frame is None:
            continue
        if frame.shape[1] != width or frame.shape[0] != height:
            frame = cv2.resize(frame, (width, height), interpolation=cv2.INTER_AREA)
        gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
        faces = cascade.detectMultiScale(gray, 1.1, 4, minSize=(int(width * 0.12), int(width * 0.12)))
        if len(faces) > 0:
            x, y, fw, fh = max(faces, key=lambda f: f[2] * f[3])
            xs.append(x + fw * 0.5)
            ys.append(y + fh * 0.5)

    cap.release()
    if xs and ys:
        return float(np.median(xs)), float(np.median(ys))
    return width * 0.5, height * 0.42


def build_bottom_vignette(width: int, height: int) -> np.ndarray:
    """Subtle bottom dark gradient (Y = 1300..1850 on 1920) for crisp white Dual-Line subtitle contrast."""
    y_start = int(height * (1300.0 / 1920.0))
    y_end = int(height * (1850.0 / 1920.0))
    mask = np.ones((height, 1, 1), dtype=np.float32)
    for y in range(y_start, min(height, y_end)):
        p = (y - y_start) / max(1, y_end - y_start)
        # Sinusoidal falloff up to 30% dark
        dark = 0.30 * math.sin(math.pi * 0.5 * p)
        mask[y, 0, 0] = 1.0 - dark
    if y_end < height:
        mask[y_end:, 0, 0] = 0.70
    return np.repeat(mask, width, axis=1)


def build_light_leak_flare(width: int, height: int) -> np.ndarray:
    """Warm radial Light Leak (#FC9301 -> #FF7700 -> #FFF0DD) in BGR float32 [0..1] for screen blend."""
    yy, xx = np.mgrid[0:height, 0:width].astype(np.float32)
    cx = width * 0.82
    cy = height * 0.43
    dist = np.sqrt(((xx - cx) / (width * 0.65)) ** 2 + ((yy - cy) / (height * 0.38)) ** 2)
    falloff = np.clip(1.0 - dist, 0.0, 1.0) ** 1.8

    # Core #FFF0DD (BGR: 221,240,255) -> Mid #FF7700 (BGR: 0,119,255) -> Outer #FC9301 (BGR: 1,147,252)
    core = np.clip(1.0 - dist * 2.2, 0.0, 1.0)
    b = (1.0 * (1.0 - core) + 221.0 * core) / 255.0
    g = (135.0 * (1.0 - core) + 240.0 * core) / 255.0
    r = (252.0 * (1.0 - core) + 255.0 * core) / 255.0
    flare = np.stack([b * falloff, g * falloff, r * falloff], axis=-1)
    return np.clip(flare, 0.0, 1.0).astype(np.float32)


def split_progress_at(t: float, ranges: list[dict], trans_dur: float = 0.42) -> float:
    best = 0.0
    for r in ranges:
        s = float(r["start"])
        e = float(r["end"])
        if s <= t <= e:
            p_in = min(1.0, (t - s) / trans_dur)
            p_out = min(1.0, (e - t) / trans_dur)
            best = max(best, ease_in_out_cubic(min(p_in, p_out)))
    return best


def zoom_at(t: float, zoom_cues: list[dict], trans_dur: float = 0.50) -> float:
    # Subtle breathing drift: 1.02x <-> 1.07x
    z = 1.02 + 0.025 * (1.0 - math.cos(math.pi * t / 3.2))
    for cue in zoom_cues:
        s = float(cue["start"])
        e = float(cue["end"])
        if s <= t <= e:
            d = min(trans_dur, max(0.18, (e - s) * 0.35))
            p = min((t - s) / d, (e - t) / d)
            target = min(1.24, max(1.04, float(cue.get("scale") or 1.15)))
            delta = max(0.02, target - 1.03)
            z += delta * ease_in_out_sine(p)
    return min(1.24, z)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--config", required=True)
    args = parser.parse_args()

    cfg = json.loads(Path(args.config).read_text(encoding="utf-8"))
    in_path = cfg["inputVideo"]
    out_path = cfg["outputVideo"]
    width = int(cfg.get("width", 1080))
    height = int(cfg.get("height", 1920))
    fps = float(cfg.get("fps", 30))
    split_ranges = cfg.get("splitRanges", [])
    zoom_cues = cfg.get("zoomCues", [])
    light_leak_at = cfg.get("lightLeakAt")
    light_leak_dur = float(cfg.get("lightLeakDur", 0.34))
    split_target_cy = float(cfg.get("splitTargetCy", 0.71))
    static_locked = bool(cfg.get("staticLocked", False))

    face_cx, face_cy = detect_face_anchor(in_path, width, height)
    print(json.dumps({"event": "face_detected", "face_cx": round(face_cx, 1), "face_cy": round(face_cy, 1)}), flush=True)

    vignette = None
    flare = build_light_leak_flare(width, height) if light_leak_at is not None else None

    cap = cv2.VideoCapture(in_path)
    if not cap.isOpened():
        raise RuntimeError(f"Cannot open input video: {in_path}")

    ffmpeg_cmd = [
        "ffmpeg", "-hide_banner", "-y", "-nostdin",
        "-f", "rawvideo", "-pix_fmt", "bgr24",
        "-s", f"{width}x{height}", "-r", str(fps), "-i", "-",
        "-c:v", "libx264", "-preset", "fast", "-crf", "14",
        "-pix_fmt", "yuv420p", out_path,
    ]
    proc = subprocess.Popen(ffmpeg_cmd, stdin=subprocess.PIPE, stderr=subprocess.PIPE)
    assert proc.stdin is not None

    frame_idx = 0
    while True:
        ok, frame = cap.read()
        if not ok or frame is None:
            break
        if frame.shape[1] != width or frame.shape[0] != height:
            frame = cv2.resize(frame, (width, height), interpolation=cv2.INTER_LANCZOS4)

        t = frame_idx / fps
        if static_locked:
            split_p = 1.0
            eff_zoom = 1.0
            target_cx = width * 0.50
            target_cy = height * split_target_cy
        else:
            split_p = split_progress_at(t, split_ranges, 0.42)
            cur_zoom = zoom_at(t, zoom_cues, 0.50)
            eff_zoom = cur_zoom * (1.0 - 0.12 * split_p)

            target_cx = width * 0.50
            target_cy = height * (0.44 + (split_target_cy - 0.44) * split_p)

        tx = target_cx - eff_zoom * face_cx
        ty = target_cy - eff_zoom * face_cy
        # Prevent top border gap when in full-screen
        if split_p < 0.01 and ty > 0:
            ty = 0.0

        M = np.array(
            [
                [eff_zoom, 0.0, tx],
                [0.0, eff_zoom, ty],
            ],
            dtype=np.float64,
        )
        warped = cv2.warpAffine(
            frame,
            M,
            (width, height),
            flags=cv2.INTER_CUBIC,
            borderMode=cv2.BORDER_REPLICATE,
        )

        # Apply warm radial Light Leak (#FC9301, screen blend, 0.34s) only during the 10-frame window
        if flare is not None and light_leak_at is not None:
            ll_start = float(light_leak_at) - light_leak_dur * 0.5
            ll_end = ll_start + light_leak_dur
            if ll_start <= t <= ll_end:
                p = (t - ll_start) / max(0.01, light_leak_dur)
                intensity = (math.sin(math.pi * p) ** 1.35) * 0.85
                src_n = warped.astype(np.float32) / 255.0
                fl = flare * intensity
                screened = 1.0 - (1.0 - src_n) * (1.0 - fl)
                warped = np.clip(screened * 255.0, 0.0, 255.0).astype(np.uint8)

        proc.stdin.write(warped.tobytes())
        frame_idx += 1

    cap.release()
    proc.stdin.close()
    ret = proc.wait()
    if ret != 0:
        err = proc.stderr.read().decode("utf-8", errors="ignore") if proc.stderr else ""
        raise RuntimeError(f"FFmpeg pipe failed ({ret}): {err[-400:]}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
