#!/usr/bin/env python3
"""
Universal 30fps Pure-Visual Tactile Motion Renderer (ZERO TEXT, ZERO CHROME)
Implements `playbook/shared/consistent_tactile_motion_guidelines.md` identically for:
  - Smooth Split (1080x840)
  - Locked Split (1080x960)
"""

from __future__ import annotations

import json
import math
import os
import subprocess
import sys
from pathlib import Path

try:
    import cairo
except ModuleNotFoundError:
    if sys.executable != "/usr/bin/python3" and os.path.exists("/usr/bin/python3"):
        os.execv("/usr/bin/python3", ["/usr/bin/python3", *sys.argv])
    raise


def clamp(v: float, lo: float = 0.0, hi: float = 1.0) -> float:
    return lo if v < lo else hi if v > hi else v


def ease_out_cubic(t: float) -> float:
    t = clamp(t)
    return 1.0 - (1.0 - t) ** 3


def ease_in_out_cubic(t: float) -> float:
    t = clamp(t)
    return 4.0 * t * t * t if t < 0.5 else 1.0 - ((-2.0 * t + 2.0) ** 3) / 2.0


def tactile_spring(t: float) -> float:
    if t <= 0.0:
        return 0.0
    if t >= 1.0:
        return 1.0
    return 1.0 - math.exp(-7.2 * t) * math.cos(11.0 * t)


def hex_to_rgb(hex_str: str) -> tuple[float, float, float]:
    s = (hex_str or "#FFFFFF").strip().lstrip("#")
    if len(s) != 6:
        return (1.0, 1.0, 1.0)
    return (int(s[0:2], 16) / 255.0, int(s[2:4], 16) / 255.0, int(s[4:6], 16) / 255.0)


def lerp_rgb(a: tuple[float, float, float], b: tuple[float, float, float], t: float) -> tuple[float, float, float]:
    t = clamp(t)
    return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t)


def rounded_rect(ctx: cairo.Context, x: float, y: float, w: float, h: float, r: float) -> None:
    if r <= 0.5:
        ctx.rectangle(x, y, w, h)
        return
    r = min(r, w / 2.0, h / 2.0)
    ctx.new_sub_path()
    ctx.arc(x + w - r, y + r, r, -math.pi / 2, 0)
    ctx.arc(x + w - r, y + h - r, r, 0, math.pi / 2)
    ctx.arc(x + r, y + h - r, r, math.pi / 2, math.pi)
    ctx.arc(x + r, y + r, r, math.pi, 3 * math.pi / 2)
    ctx.close_path()


def get_palette(theme: str) -> dict:
    if theme == "light":
        return {
            "bg": hex_to_rgb("#F5F9FC"),
            "bg2": hex_to_rgb("#E3ECF7"),
            "grid": hex_to_rgb("#94A3B8"),
            "grid_alpha": 0.18,
            "glow1": hex_to_rgb("#2563EB"),
            "glow2": hex_to_rgb("#DF815E"),
            "glow_alpha": 0.16,
            "chassis": hex_to_rgb("#DCE6F2"),
            "surface": hex_to_rgb("#FFFFFF"),
            "surface_dormant": hex_to_rgb("#E8EFF8"),
            "border": hex_to_rgb("#CBD5E1"),
            "bevel": (1.0, 1.0, 1.0),
            "ink": hex_to_rgb("#0F172A"),
            "muted": hex_to_rgb("#64748B"),
            "accent": hex_to_rgb("#2563EB"),
            "accent2": hex_to_rgb("#DF815E"),
            "positive": hex_to_rgb("#10B981"),
            "negative": hex_to_rgb("#EF4444"),
            "cursor_fill": hex_to_rgb("#0F172A"),
            "cursor_stroke": hex_to_rgb("#FFFFFF"),
        }
    return {
        "bg": hex_to_rgb("#05070D"),
        "bg2": hex_to_rgb("#0B0E16"),
        "grid": hex_to_rgb("#303138"),
        "grid_alpha": 0.24,
        "glow1": hex_to_rgb("#1A2547"),
        "glow2": hex_to_rgb("#261B0E"),
        "glow_alpha": 0.88,
        "chassis": hex_to_rgb("#161923"),
        "surface": hex_to_rgb("#1E2230"),
        "surface_dormant": hex_to_rgb("#11131B"),
        "border": hex_to_rgb("#323646"),
        "bevel": (1.0, 1.0, 1.0),
        "ink": hex_to_rgb("#F8FAFC"),
        "muted": hex_to_rgb("#64748B"),
        "accent": hex_to_rgb("#E5BC6B"),
        "accent2": hex_to_rgb("#5E7FFE"),
        "positive": hex_to_rgb("#34A368"),
        "negative": hex_to_rgb("#EE6A50"),
        "cursor_fill": hex_to_rgb("#FFFFFF"),
        "cursor_stroke": hex_to_rgb("#05070D"),
    }


def draw_living_backdrop(ctx: cairo.Context, w: float, h: float, s: float, tg: float, pal: dict) -> None:
    grad = cairo.LinearGradient(0, 0, 0, h)
    grad.add_color_stop_rgb(0.0, *pal["bg"])
    grad.add_color_stop_rgb(1.0, *pal["bg2"])
    ctx.set_source(grad)
    ctx.rectangle(0, 0, w, h)
    ctx.fill()

    step = 44.0 * s
    dx = (tg * 12.0 * s) % step
    dy = (tg * 7.0 * s) % step
    ctx.set_line_width(1.0 * s)
    ctx.set_source_rgba(*pal["grid"], pal["grid_alpha"])
    gx = -step + dx
    while gx < w + step:
        ctx.move_to(gx, 0)
        ctx.line_to(gx, h)
        gx += step
    gy = -step + dy
    while gy < h + step:
        ctx.move_to(0, gy)
        ctx.line_to(w, gy)
        gy += step
    ctx.stroke()

    pulse = 0.85 + 0.15 * math.sin(tg * 1.8)
    g1 = cairo.RadialGradient(w * 0.18, h * 0.20, 10 * s, w * 0.18, h * 0.20, w * 0.65)
    g1.add_color_stop_rgba(0.0, *pal["glow1"], pal["glow_alpha"] * pulse)
    g1.add_color_stop_rgba(1.0, *pal["glow1"], 0.0)
    ctx.set_source(g1)
    ctx.rectangle(0, 0, w, h)
    ctx.fill()

    g2 = cairo.RadialGradient(w * 0.84, h * 0.82, 10 * s, w * 0.84, h * 0.82, w * 0.58)
    g2.add_color_stop_rgba(0.0, *pal["glow2"], pal["glow_alpha"] * (1.85 - pulse))
    g2.add_color_stop_rgba(1.0, *pal["glow2"], 0.0)
    ctx.set_source(g2)
    ctx.rectangle(0, 0, w, h)
    ctx.fill()

    for i in range(14):
        px = ((0.11 * i + 0.06) % 0.92 + 0.04) * w + math.sin(tg * (0.7 + i * 0.11) + i) * 16 * s
        py = ((0.17 * i + 0.09) % 0.88 + 0.06) * h + math.cos(tg * (0.55 + i * 0.09) + i * 2) * 12 * s
        pr = (2.2 + (i % 3) * 1.3) * s
        pa = 0.18 + 0.15 * math.sin(tg * 2.2 + i * 1.3)
        ctx.arc(px, py, pr, 0, 2 * math.pi)
        ctx.set_source_rgba(*pal["accent"], clamp(pa, 0.05, 0.36))
        ctx.fill()


def draw_tactile_card(
    ctx: cairo.Context,
    s: float,
    x: float,
    y: float,
    w: float,
    h: float,
    r: float,
    fill_rgb: tuple[float, float, float],
    border_rgb: tuple[float, float, float],
    alpha: float = 1.0,
    glow_rgb: tuple[float, float, float] | None = None,
    glow_strength: float = 0.0,
) -> None:
    if alpha <= 0.02:
        return
    # Layered ambient drop shadow
    for idx, sa in enumerate([0.22, 0.12, 0.06]):
        sp = (idx + 1) * 5 * s
        rounded_rect(ctx, x - sp * 0.25, y + sp * 0.7, w + sp * 0.5, h + sp * 0.5, r + sp * 0.2)
        ctx.set_source_rgba(0, 0, 0, sa * alpha)
        ctx.fill()

    # Outer glow bloom when powered/active
    if glow_rgb is not None and glow_strength > 0.05:
        for gi in range(2):
            gp = (gi + 1) * 6 * s
            rounded_rect(ctx, x - gp, y - gp, w + 2 * gp, h + 2 * gp, r + gp * 0.5)
            ctx.set_source_rgba(*glow_rgb, 0.14 * glow_strength * alpha / (gi + 1))
            ctx.fill()

    # Main tactile body
    rounded_rect(ctx, x, y, w, h, r)
    ctx.set_source_rgba(*fill_rgb, alpha)
    ctx.fill_preserve()
    ctx.set_line_width(1.8 * s)
    ctx.set_source_rgba(*border_rgb, 0.92 * alpha)
    ctx.stroke()

    # Top-edge specular bevel (1.5px)
    ctx.save()
    rounded_rect(ctx, x + 2 * s, y + 1.5 * s, w - 4 * s, h - 3 * s, max(2.0, r - 2 * s))
    ctx.clip()
    ctx.set_line_width(1.6 * s)
    ctx.set_source_rgba(1.0, 1.0, 1.0, 0.16 * alpha)
    ctx.move_to(x + r * 0.5, y + 2 * s)
    ctx.line_to(x + w - r * 0.5, y + 2 * s)
    ctx.stroke()
    ctx.restore()


def draw_vector_icon(
    ctx: cairo.Context,
    icon_theme: str,
    cx: float,
    cy: float,
    size: float,
    rgb: tuple[float, float, float],
    alpha: float,
    tg: float,
) -> None:
    if alpha <= 0.02:
        return
    ctx.save()
    ctx.translate(cx, cy)
    r = size * 0.5
    ctx.set_line_cap(cairo.LINE_CAP_ROUND)
    ctx.set_line_join(cairo.LINE_JOIN_ROUND)

    if icon_theme == "ai-spark":
        # 4-point AI sparkle star + orbiting mini star
        ctx.move_to(0, -r * 0.88)
        ctx.curve_to(r * 0.14, -r * 0.14, r * 0.14, -r * 0.14, r * 0.88, 0)
        ctx.curve_to(r * 0.14, r * 0.14, r * 0.14, r * 0.14, 0, r * 0.88)
        ctx.curve_to(-r * 0.14, r * 0.14, -r * 0.14, r * 0.14, -r * 0.88, 0)
        ctx.curve_to(-r * 0.14, -r * 0.14, -r * 0.14, -r * 0.14, 0, -r * 0.88)
        ctx.close_path()
        ctx.set_source_rgba(*rgb, alpha)
        ctx.fill()
        # Mini orbiting dot
        ox = r * 0.62
        oy = -r * 0.62 + math.sin(tg * 3.0) * r * 0.08
        ctx.arc(ox, oy, r * 0.14, 0, 2 * math.pi)
        ctx.fill()

    elif icon_theme == "timeline-cut":
        # 3 video track bars + glowing vertical cut playhead
        for idx, (tw, ox) in enumerate([(1.3, -0.65), (0.9, -0.35), (1.1, -0.55)]):
            ty = (-0.52 + idx * 0.42) * r
            rounded_rect(ctx, ox * r, ty, tw * r, 0.24 * r, 0.08 * r)
            ctx.set_source_rgba(*rgb, alpha * (0.65 if idx != 1 else 1.0))
            ctx.fill()
        # Playhead vertical cut line
        px = math.sin(tg * 2.0) * r * 0.25
        ctx.set_line_width(max(2.5, r * 0.11))
        ctx.set_source_rgba(*rgb, alpha)
        ctx.move_to(px, -r * 0.78)
        ctx.line_to(px, r * 0.78)
        ctx.stroke()

    elif icon_theme == "audio-wave":
        # 5 dynamic equalizer bars
        for i in range(5):
            bx = (-0.64 + i * 0.32) * r
            bh = (0.45 + 0.45 * abs(math.sin(tg * 3.8 + i * 0.9))) * r
            rounded_rect(ctx, bx - r * 0.09, -bh * 0.5, r * 0.18, bh, r * 0.09)
            ctx.set_source_rgba(*rgb, alpha)
            ctx.fill()

    elif icon_theme == "device-chip":
        # Tactile processor chip + pins
        core = r * 0.95
        rounded_rect(ctx, -core * 0.5, -core * 0.5, core, core, r * 0.18)
        ctx.set_line_width(max(2.5, r * 0.11))
        ctx.set_source_rgba(*rgb, alpha)
        ctx.stroke()
        rounded_rect(ctx, -core * 0.22, -core * 0.22, core * 0.44, core * 0.44, r * 0.08)
        ctx.fill()
        for p in [-0.25, 0.25]:
            ctx.move_to(p * r, -core * 0.5)
            ctx.line_to(p * r, -core * 0.76)
            ctx.move_to(p * r, core * 0.5)
            ctx.line_to(p * r, core * 0.76)
            ctx.move_to(-core * 0.5, p * r)
            ctx.line_to(-core * 0.76, p * r)
            ctx.move_to(core * 0.5, p * r)
            ctx.line_to(core * 0.76, p * r)
        ctx.stroke()

    elif icon_theme == "rocket-speed":
        # Crisp lightning / speed bolt
        ctx.move_to(r * 0.14, -r * 0.85)
        ctx.line_to(-r * 0.48, r * 0.06)
        ctx.line_to(-r * 0.04, r * 0.06)
        ctx.line_to(-r * 0.18, r * 0.85)
        ctx.line_to(r * 0.50, -r * 0.08)
        ctx.line_to(r * 0.04, -r * 0.08)
        ctx.close_path()
        ctx.set_source_rgba(*rgb, alpha)
        ctx.fill()

    else:
        # lock-shield
        ctx.move_to(0, -r * 0.82)
        ctx.line_to(r * 0.68, -r * 0.52)
        ctx.curve_to(r * 0.68, r * 0.25, r * 0.35, r * 0.65, 0, r * 0.86)
        ctx.curve_to(-r * 0.35, r * 0.65, -r * 0.68, r * 0.25, -r * 0.68, -r * 0.52)
        ctx.close_path()
        ctx.set_line_width(max(2.5, r * 0.11))
        ctx.set_source_rgba(*rgb, alpha)
        ctx.stroke()
        ctx.move_to(-r * 0.24, r * 0.02)
        ctx.line_to(-r * 0.05, r * 0.24)
        ctx.line_to(r * 0.30, -r * 0.18)
        ctx.stroke()

    ctx.restore()


def draw_check_symbol(ctx: cairo.Context, cx: float, cy: float, size: float, rgb: tuple[float, float, float], alpha: float) -> None:
    if alpha <= 0.02:
        return
    r = size * 0.5
    ctx.save()
    ctx.set_line_cap(cairo.LINE_CAP_ROUND)
    ctx.set_line_join(cairo.LINE_JOIN_ROUND)
    ctx.set_line_width(max(3.0, r * 0.26))
    ctx.set_source_rgba(*rgb, alpha)
    ctx.move_to(cx - r * 0.45, cy + r * 0.04)
    ctx.line_to(cx - r * 0.10, cy + r * 0.38)
    ctx.line_to(cx + r * 0.48, cy - r * 0.34)
    ctx.stroke()
    ctx.restore()


def draw_cross_symbol(ctx: cairo.Context, cx: float, cy: float, size: float, rgb: tuple[float, float, float], alpha: float) -> None:
    if alpha <= 0.02:
        return
    r = size * 0.38
    ctx.save()
    ctx.set_line_cap(cairo.LINE_CAP_ROUND)
    ctx.set_line_width(max(3.0, r * 0.30))
    ctx.set_source_rgba(*rgb, alpha)
    ctx.move_to(cx - r, cy - r)
    ctx.line_to(cx + r, cy + r)
    ctx.move_to(cx + r, cy - r)
    ctx.line_to(cx - r, cy + r)
    ctx.stroke()
    ctx.restore()


def draw_cursor_and_ripple(ctx: cairo.Context, s: float, cx: float, cy: float, tap_p: float, pal: dict) -> None:
    if 0.0 < tap_p < 1.0:
        rad = (10 + 54 * ease_out_cubic(tap_p)) * s
        ctx.arc(cx, cy, rad, 0, 2 * math.pi)
        ctx.set_line_width(3.0 * s)
        ctx.set_source_rgba(*pal["accent"], (1.0 - tap_p) * 0.85)
        ctx.stroke()

    tap_scale = 1.0 - 0.18 * math.sin(clamp(tap_p * 3.0) * math.pi) if 0.0 < tap_p < 0.34 else 1.0
    ctx.save()
    ctx.translate(cx, cy)
    ctx.scale(tap_scale * 1.25, tap_scale * 1.25)
    ctx.move_to(0, 0)
    ctx.line_to(0, 24 * s)
    ctx.line_to(7 * s, 18 * s)
    ctx.line_to(13 * s, 28 * s)
    ctx.line_to(17 * s, 26 * s)
    ctx.line_to(11 * s, 16 * s)
    ctx.line_to(19 * s, 15 * s)
    ctx.close_path()
    ctx.set_source_rgba(*pal["cursor_fill"], 0.97)
    ctx.fill_preserve()
    ctx.set_line_width(1.6 * s)
    ctx.set_source_rgba(*pal["cursor_stroke"], 0.9)
    ctx.stroke()
    ctx.restore()


# =====================================================================
# 6 PURE-VISUAL TACTILE RIGS (55-70% STAGE FILL, ZERO TEXT)
# =====================================================================

def draw_scene_connect_power_up(
    ctx: cairo.Context, w: float, h: float, s: float, u: float, tg: float, icon_theme: str, pal: dict
) -> None:
    mx = w * 0.09
    cw = w - 2 * mx
    box_w = cw * 0.36
    box_h = h * 0.56
    by = (h - box_h) * 0.5 + math.sin(tg * 2.0) * 4 * s
    lx = mx
    rx = mx + cw - box_w

    lp = tactile_spring(u / 0.20)
    draw_tactile_card(ctx, s, lx, by + (1 - lp) * 24 * s, box_w, box_h, 18 * s, pal["surface"], pal["accent2"], clamp(lp), pal["accent2"], 0.4)
    draw_vector_icon(ctx, "device-chip", lx + box_w * 0.5, by + box_h * 0.45, box_w * 0.46, pal["accent2"], clamp(lp), tg)

    # Energy connector cable
    conn_p = ease_in_out_cubic((u - 0.18) / 0.34)
    x1, x2 = lx + box_w, rx
    ym = by + box_h * 0.5
    ctx.set_line_width(5.0 * s)
    ctx.set_source_rgba(*pal["border"], 0.65)
    ctx.move_to(x1, ym)
    ctx.line_to(x2, ym)
    ctx.stroke()

    if conn_p > 0.01:
        cur_x = x1 + (x2 - x1) * conn_p
        ctx.set_line_width(6.0 * s)
        ctx.set_source_rgba(*pal["accent"], 0.98)
        ctx.move_to(x1, ym)
        ctx.line_to(cur_x, ym)
        ctx.stroke()
        ctx.arc(cur_x, ym, 9 * s, 0, 2 * math.pi)
        ctx.fill()

    # Right target card powers up with micro-recoil + glow bloom
    power_p = ease_out_cubic((u - 0.52) / 0.28)
    recoil = math.sin(clamp((u - 0.52) / 0.14) * math.pi) * 8 * s if 0.52 <= u <= 0.66 else 0.0
    draw_tactile_card(
        ctx, s, rx + recoil, by, box_w, box_h, 18 * s,
        lerp_rgb(pal["surface_dormant"], pal["surface"], power_p),
        lerp_rgb(pal["border"], pal["positive"], power_p),
        0.65 + 0.35 * power_p,
        pal["positive"],
        power_p,
    )
    draw_vector_icon(ctx, icon_theme, rx + recoil + box_w * 0.5, by + box_h * 0.42, box_w * 0.50, lerp_rgb(pal["muted"], pal["accent"], power_p), 0.45 + 0.55 * power_p, tg)
    if power_p > 0.2:
        draw_check_symbol(ctx, rx + recoil + box_w * 0.5, by + box_h * 0.78, 42 * s, pal["positive"], power_p)

    if 0.52 <= u <= 0.72:
        sp = (u - 0.52) / 0.20
        ctx.arc(x2, ym, (12 + 46 * sp) * s, 0, 2 * math.pi)
        ctx.set_line_width(3.0 * s)
        ctx.set_source_rgba(*pal["accent"], 1.0 - sp)
        ctx.stroke()


def draw_scene_state_flip(
    ctx: cairo.Context, w: float, h: float, s: float, u: float, tg: float, icon_theme: str, pal: dict
) -> None:
    mx = w * 0.09
    cw = w - 2 * mx
    gap = 32 * s
    card_w = (cw - gap) * 0.5
    card_h = h * 0.60
    cy = (h - card_h) * 0.5 + math.sin(tg * 2.1) * 3.5 * s

    lp = tactile_spring(u / 0.20)
    draw_tactile_card(ctx, s, mx, cy + (1 - lp) * 20 * s, card_w, card_h, 18 * s, pal["surface_dormant"], pal["negative"], 0.85 * clamp(lp))
    draw_vector_icon(ctx, icon_theme, mx + card_w * 0.5, cy + card_h * 0.42, card_w * 0.40, pal["muted"], 0.5 * clamp(lp), tg)
    draw_cross_symbol(ctx, mx + card_w * 0.5, cy + card_h * 0.76, 44 * s, pal["negative"], clamp(lp))

    wipe_p = ease_in_out_cubic((u - 0.22) / 0.28)
    if wipe_p > 0.01:
        ctx.set_line_width(5.0 * s)
        ctx.set_line_cap(cairo.LINE_CAP_ROUND)
        ctx.set_source_rgba(*pal["negative"], 0.95)
        ctx.move_to(mx + card_w * 0.18, cy + card_h * 0.42)
        ctx.line_to(mx + card_w * 0.18 + (card_w * 0.64) * wipe_p, cy + card_h * 0.42)
        ctx.stroke()

    rx = mx + card_w + gap
    flip_p = ease_out_cubic((u - 0.48) / 0.28)
    draw_tactile_card(
        ctx, s, rx, cy, card_w, card_h, 18 * s,
        lerp_rgb(pal["surface_dormant"], pal["surface"], flip_p),
        lerp_rgb(pal["border"], pal["positive"], flip_p),
        0.55 + 0.45 * flip_p,
        pal["positive"],
        flip_p,
    )
    draw_vector_icon(ctx, icon_theme, rx + card_w * 0.5, cy + card_h * 0.42, card_w * 0.44, lerp_rgb(pal["muted"], pal["accent"], flip_p), 0.45 + 0.55 * flip_p, tg)
    if flip_p > 0.2:
        draw_check_symbol(ctx, rx + card_w * 0.5, cy + card_h * 0.76, 46 * s, pal["positive"], flip_p)

    if 0.36 <= u <= 0.78:
        mp = ease_in_out_cubic((u - 0.36) / 0.14)
        cur_x = mx + card_w * 0.5 + (rx + card_w * 0.5 - (mx + card_w * 0.5)) * mp
        cur_y = cy + card_h * 0.55
        tap_p = clamp((u - 0.48) / 0.26) if u >= 0.48 else 0.0
        draw_cursor_and_ripple(ctx, s, cur_x, cur_y, tap_p, pal)


def draw_scene_scan_extract(
    ctx: cairo.Context, w: float, h: float, s: float, u: float, tg: float, icon_theme: str, pal: dict
) -> None:
    mx = w * 0.10
    cw = w - 2 * mx
    row_h = h * 0.18
    gap = 24 * s
    sy = (h - (3 * row_h + 2 * gap)) * 0.5
    scan_u = clamp((u - 0.12) / 0.74)
    beam_y = sy + scan_u * (3 * (row_h + gap))

    icons = [icon_theme, "timeline-cut", "ai-spark"]
    for i in range(3):
        rp = tactile_spring((u - i * 0.08) / 0.22)
        ry = sy + i * (row_h + gap) + math.sin(tg * 2.0 + i) * 2.5 * s
        act_p = ease_out_cubic((u - (0.12 + (i + 0.45) * (0.74 / 3.0))) / 0.16)
        draw_tactile_card(
            ctx, s, mx + (1 - rp) * 28 * s, ry, cw, row_h, 16 * s,
            lerp_rgb(pal["surface_dormant"], pal["surface"], act_p),
            lerp_rgb(pal["border"], pal["positive"], act_p),
            (0.55 + 0.45 * act_p) * clamp(rp),
            pal["positive"],
            act_p * 0.65,
        )
        # Left squircle icon
        draw_vector_icon(ctx, icons[i], mx + 64 * s, ry + row_h * 0.5, row_h * 0.58, lerp_rgb(pal["muted"], pal["accent"], act_p), clamp(rp), tg)
        # Visual progress skeleton bars (no text!)
        bar_w = cw * 0.46
        rounded_rect(ctx, mx + 128 * s, ry + row_h * 0.34, bar_w, 12 * s, 6 * s)
        ctx.set_source_rgba(*lerp_rgb(pal["border"], pal["accent2"], act_p), 0.85 * clamp(rp))
        ctx.fill()
        rounded_rect(ctx, mx + 128 * s, ry + row_h * 0.58, bar_w * 0.68, 10 * s, 5 * s)
        ctx.set_source_rgba(*pal["muted"], 0.45 * clamp(rp))
        ctx.fill()
        # Right check badge
        if act_p > 0.2:
            draw_check_symbol(ctx, mx + cw - 54 * s, ry + row_h * 0.5, 40 * s, pal["positive"], act_p)

    if 0.12 <= u <= 0.88:
        ctx.set_line_width(4.0 * s)
        ctx.set_source_rgba(*pal["accent"], 0.95)
        ctx.move_to(mx - 16 * s, beam_y)
        ctx.line_to(mx + cw + 16 * s, beam_y)
        ctx.stroke()


def draw_scene_toggle_panel(
    ctx: cairo.Context, w: float, h: float, s: float, u: float, tg: float, icon_theme: str, pal: dict
) -> None:
    mx = w * 0.12
    cw = w - 2 * mx
    ch_h = h * 0.68
    cy = (h - ch_h) * 0.5
    draw_tactile_card(ctx, s, mx, cy, cw, ch_h, 22 * s, pal["chassis"], pal["border"], 0.96)

    row_h = (ch_h - 92 * s) / 3.0
    gap = 18 * s
    sy = cy + 28 * s
    icons = [icon_theme, "audio-wave", "rocket-speed"]

    for i in range(3):
        ry = sy + i * (row_h + gap)
        snap_u = 0.18 + i * 0.22
        on_p = ease_out_cubic((u - snap_u) / 0.14)

        draw_tactile_card(
            ctx, s, mx + 24 * s, ry, cw - 48 * s, row_h, 14 * s,
            lerp_rgb(pal["surface_dormant"], pal["surface"], on_p),
            lerp_rgb(pal["border"], pal["accent2"], on_p),
            0.65 + 0.35 * on_p,
            pal["accent2"],
            on_p * 0.5,
        )
        draw_vector_icon(ctx, icons[i], mx + 74 * s, ry + row_h * 0.5, row_h * 0.54, lerp_rgb(pal["muted"], pal["accent"], on_p), 0.5 + 0.5 * on_p, tg)
        # Mechanical toggle pill
        tw, th = 88 * s, 44 * s
        tx = mx + cw - tw - 48 * s
        ty = ry + (row_h - th) * 0.5
        rounded_rect(ctx, tx, ty, tw, th, th * 0.5)
        ctx.set_source_rgba(*lerp_rgb(pal["border"], pal["positive"], on_p), 0.98)
        ctx.fill()
        knob_x = tx + 22 * s + (tw - 44 * s) * on_p
        ctx.arc(knob_x, ty + th * 0.5, 16 * s, 0, 2 * math.pi)
        ctx.set_source_rgba(*pal["ink"], 1.0)
        ctx.fill()


def draw_scene_gauge_meter(
    ctx: cairo.Context, w: float, h: float, s: float, u: float, tg: float, icon_theme: str, pal: dict
) -> None:
    mx = w * 0.10
    cw = w - 2 * mx
    card_h = h * 0.64
    cy = (h - card_h) * 0.5 + math.sin(tg * 2.0) * 3 * s
    draw_tactile_card(ctx, s, mx, cy, cw, card_h, 22 * s, pal["surface"], pal["accent2"], 0.96, pal["accent2"], 0.35)

    gx = mx + cw * 0.34
    gy = cy + card_h * 0.52
    rad = min(cw * 0.22, card_h * 0.34)
    start_ang = math.pi * 0.75
    full_span = math.pi * 1.5
    sweep_p = tactile_spring((u - 0.10) / 0.72)

    ctx.set_line_cap(cairo.LINE_CAP_ROUND)
    ctx.set_line_width(18 * s)
    ctx.set_source_rgba(*pal["border"], 0.75)
    ctx.arc(gx, gy, rad, start_ang, start_ang + full_span)
    ctx.stroke()

    if sweep_p > 0.01:
        ctx.set_source_rgba(*pal["accent"], 0.98)
        ctx.arc(gx, gy, rad, start_ang, start_ang + full_span * 0.85 * sweep_p)
        ctx.stroke()

    draw_vector_icon(ctx, icon_theme, gx, gy, rad * 0.85, pal["accent"], 0.95, tg)

    # Right live vertical signal bars
    rx = mx + cw * 0.64
    bar_w = 24 * s
    for i in range(4):
        bx = rx + i * 44 * s
        max_bh = card_h * 0.52
        bh = max_bh * (0.35 + 0.55 * abs(math.sin(tg * 2.8 + i * 0.85))) * clamp(u / 0.35)
        by = cy + card_h * 0.76 - bh
        rounded_rect(ctx, bx, by, bar_w, bh, 8 * s)
        ctx.set_source_rgba(*pal["positive" if i == 3 else "accent2"], 0.92)
        ctx.fill()


def draw_scene_grid_reticle(
    ctx: cairo.Context, w: float, h: float, s: float, u: float, tg: float, icon_theme: str, pal: dict
) -> None:
    mx = w * 0.09
    cw = w - 2 * mx
    gap = 26 * s
    tile_w = (cw - 2 * gap) / 3.0
    tile_h = h * 0.48
    ty = (h - tile_h) * 0.5
    icons = [icon_theme, "timeline-cut", "rocket-speed"]

    for i in range(3):
        tx = mx + i * (tile_w + gap)
        lock_p = ease_out_cubic((u - (0.14 + i * 0.24)) / 0.18)
        lift = lock_p * 12 * s + math.sin(tg * 2.2 + i) * 3 * s
        draw_tactile_card(
            ctx, s, tx, ty - lift, tile_w, tile_h, 20 * s,
            lerp_rgb(pal["surface_dormant"], pal["surface"], lock_p),
            lerp_rgb(pal["border"], pal["accent"], lock_p),
            0.55 + 0.45 * lock_p,
            pal["accent"],
            lock_p * 0.8,
        )
        draw_vector_icon(ctx, icons[i], tx + tile_w * 0.5, ty - lift + tile_h * 0.46, tile_w * 0.48, lerp_rgb(pal["muted"], pal["accent"], lock_p), 0.45 + 0.55 * lock_p, tg)
        if lock_p > 0.25:
            draw_check_symbol(ctx, tx + tile_w * 0.5, ty - lift + tile_h * 0.80, 34 * s, pal["positive"], lock_p)


def render_tactile_scene_frame(
    ctx: cairo.Context, w: float, h: float, s: float, t_local: float, tg: float, dur: float, scene: dict, pal: dict
) -> None:
    draw_living_backdrop(ctx, w, h, s, tg, pal)
    u = clamp(t_local / max(0.5, dur))
    stype = str(scene.get("sceneType", "connect-power-up"))
    icon_theme = str(scene.get("iconTheme", "ai-spark"))

    if stype == "state-flip":
        draw_scene_state_flip(ctx, w, h, s, u, tg, icon_theme, pal)
    elif stype == "scan-extract":
        draw_scene_scan_extract(ctx, w, h, s, u, tg, icon_theme, pal)
    elif stype == "toggle-panel":
        draw_scene_toggle_panel(ctx, w, h, s, u, tg, icon_theme, pal)
    elif stype == "gauge-meter":
        draw_scene_gauge_meter(ctx, w, h, s, u, tg, icon_theme, pal)
    elif stype == "grid-reticle":
        draw_scene_grid_reticle(ctx, w, h, s, u, tg, icon_theme, pal)
    else:
        draw_scene_connect_power_up(ctx, w, h, s, u, tg, icon_theme, pal)


def render_clip(out_mp4: Path, width: int, height: int, fps: int, theme: str, scenes: list[dict]) -> None:
    pal = get_palette(theme)
    s = width / 1080.0
    total_dur = max(0.5, max(float(sc["end"]) for sc in scenes) - min(float(sc["start"]) for sc in scenes))
    t0 = min(float(sc["start"]) for sc in scenes)
    n_frames = max(1, int(math.ceil(total_dur * fps)))

    cmd = [
        "ffmpeg", "-hide_banner", "-y", "-nostdin",
        "-f", "rawvideo", "-pix_fmt", "bgra",
        "-s", f"{width}x{height}", "-r", str(fps), "-i", "-",
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "18",
        "-pix_fmt", "yuv420p", str(out_mp4),
    ]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stderr=subprocess.PIPE)
    assert proc.stdin is not None

    surf = cairo.ImageSurface(cairo.FORMAT_ARGB32, width, height)
    ctx = cairo.Context(surf)

    for f_idx in range(n_frames):
        tg = t0 + f_idx / float(fps)
        active_idx = 0
        for idx, sc in enumerate(scenes):
            if float(sc["start"]) <= tg <= float(sc["end"]):
                active_idx = idx
                break
            if tg > float(sc["end"]):
                active_idx = idx
        sc = scenes[active_idx]
        t_local = max(0.0, tg - float(sc["start"]))
        sc_dur = max(0.5, float(sc["end"]) - float(sc["start"]))

        render_tactile_scene_frame(ctx, float(width), float(height), s, t_local, tg, sc_dur, sc, pal)
        surf.flush()
        proc.stdin.write(surf.get_data())

    proc.stdin.close()
    err = proc.stderr.read() if proc.stderr else b""
    proc.wait()
    if proc.returncode != 0:
        raise RuntimeError(f"ffmpeg failed ({proc.returncode}): {err.decode('utf-8', 'ignore')[-500:]}")


def main() -> int:
    if len(sys.argv) < 2:
        print("Usage: render_tactile_panel.py <manifest.json>", file=sys.stderr)
        return 1
    manifest_path = Path(sys.argv[1])
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    width = int(manifest.get("width", 1080))
    height = int(manifest.get("height", 840))
    fps = int(manifest.get("fps", 30))
    theme = "light" if manifest.get("theme") == "light" else "dark"
    is_locked_split = bool(manifest.get("lockedSplit", False))

    outputs = []
    if is_locked_split:
        out_mp4 = Path(manifest["outputVideo"])
        out_mp4.parent.mkdir(parents=True, exist_ok=True)
        render_clip(out_mp4, width, height, fps, theme, manifest.get("scenes", []))
        outputs.append({"id": "locked-panel", "video": str(out_mp4)})
    else:
        out_dir = Path(manifest["outDir"])
        out_dir.mkdir(parents=True, exist_ok=True)
        for sc in manifest.get("scenes", []):
            out_mp4 = out_dir / f"{sc['id']}.mp4"
            render_clip(out_mp4, width, height, fps, theme, [sc])
            outputs.append({"id": sc["id"], "video": str(out_mp4)})

    print(json.dumps({"ok": True, "rendered": outputs}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
