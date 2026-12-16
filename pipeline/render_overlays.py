#!/usr/bin/env python3
"""
Pro-Editor Vector Overlay Renderer (2x Supersampled Cairo + PangoCairo -> Lanczos Downscale).
Enforces 100% consistent Light Mode (Clean Apple / Fluent OS) or Dark Mode (Obsidian Studio)
across all Split-Demo cards and Floating HUD Pills.
"""

from __future__ import annotations

import json
import math
import os
import sys
from pathlib import Path

try:
    import cairo
    import gi
    from PIL import Image
except ModuleNotFoundError:
    if sys.executable != "/usr/bin/python3" and os.path.exists("/usr/bin/python3"):
        os.execv("/usr/bin/python3", ["/usr/bin/python3", *sys.argv])
    raise

gi.require_version("Pango", "1.0")
gi.require_version("PangoCairo", "1.0")
from gi.repository import Pango, PangoCairo  # noqa: E402


THEMES = {
    "light": {
        "bg_top": "#F5F9FC",
        "bg_bottom": "#E6EEF8",
        "grid": "#2563EB",
        "grid_alpha": 0.06,
        "card_bg": "#FFFFFF",
        "card_alt": "#FAF7F2",
        "card_header": "#F8FAFC",
        "card_border": "#E2E8F0",
        "card_border_alpha": 1.0,
        "text_primary": "#0F172A",
        "text_sub": "#475569",
        "accent": "#2563EB",
        "accent_alt": "#DF815E",
        "success": "#16A34A",
        "silence_bg": "#DF815E",
        "silence_alpha": 0.16,
        "term_bg": "#F1F5F9",
        "term_text": "#0F172A",
        "hud_bg": "#FFFFFF",
        "hud_alpha": 0.94,
        "hud_border": "#E2E8F0",
        "hud_border_alpha": 1.0,
        "hud_title": "#0F172A",
        "hud_cat": "#475569",
        "hud_badge": "#2563EB",
        "seam": "#CBD5E1",
    },
    "dark": {
        "bg_top": "#0B0E14",
        "bg_bottom": "#0B0E14",
        "grid": "#1E293B",
        "grid_alpha": 0.65,
        "card_bg": "#131722",
        "card_alt": "#161B28",
        "card_header": "#181D2B",
        "card_border": "#FFFFFF",
        "card_border_alpha": 0.12,
        "text_primary": "#F8FAFC",
        "text_sub": "#94A3B8",
        "accent": "#38BDF8",
        "accent_alt": "#2BAA55",
        "success": "#2BAA55",
        "silence_bg": "#F43F5E",
        "silence_alpha": 0.22,
        "term_bg": "#0D1017",
        "term_text": "#E2E8F0",
        "hud_bg": "#1A1B23",
        "hud_alpha": 0.92,
        "hud_border": "#FFFFFF",
        "hud_border_alpha": 0.14,
        "hud_title": "#F8FAFC",
        "hud_cat": "#94A3B8",
        "hud_badge": "#38BDF8",
        "seam": "#1E293B",
    },
    "reference-light": {
        "bg_top": "#F4F3FC",
        "bg_bottom": "#EAEBFD",
        "grid": "#615ADC",
        "grid_alpha": 0.06,
        "card_bg": "#FFFFFF",
        "card_alt": "#F6F5FC",
        "card_header": "#F4F3FC",
        "card_border": "#EAEBFD",
        "card_border_alpha": 1.0,
        "text_primary": "#18153F",
        "text_sub": "#64748B",
        "accent": "#615ADC",
        "accent_alt": "#9CEE23",
        "success": "#9CEE23",
        "silence_bg": "#EF4444",
        "silence_alpha": 0.16,
        "term_bg": "#14151E",
        "term_text": "#FFFFFF",
        "hud_bg": "#9CEE23",
        "hud_alpha": 0.96,
        "hud_border": "#18153F",
        "hud_border_alpha": 0.12,
        "hud_title": "#0F1123",
        "hud_cat": "#18153F",
        "hud_badge": "#615ADC",
        "seam": "#615ADC",
    },
    "reference-dark": {
        "bg_top": "#0A1133",
        "bg_bottom": "#151937",
        "grid": "#314890",
        "grid_alpha": 0.35,
        "card_bg": "#181D3D",
        "card_alt": "#1E244B",
        "card_header": "#151937",
        "card_border": "#314890",
        "card_border_alpha": 0.85,
        "text_primary": "#F4F5FC",
        "text_sub": "#94A3B8",
        "accent": "#615ADC",
        "accent_alt": "#9CEE23",
        "success": "#9CEE23",
        "silence_bg": "#EF4444",
        "silence_alpha": 0.22,
        "term_bg": "#080A14",
        "term_text": "#F4F5FC",
        "hud_bg": "#181D3D",
        "hud_alpha": 0.94,
        "hud_border": "#615ADC",
        "hud_border_alpha": 0.65,
        "hud_title": "#FFFFFF",
        "hud_cat": "#9CEE23",
        "hud_badge": "#615ADC",
        "seam": "#615ADC",
    },
}


def hex_to_rgba(hex_str: str, alpha: float = 1.0) -> tuple[float, float, float, float]:
    s = (hex_str or "#FFFFFF").strip().lstrip("#")
    if len(s) != 6:
        return (1.0, 1.0, 1.0, alpha)
    r = int(s[0:2], 16) / 255.0
    g = int(s[2:4], 16) / 255.0
    b = int(s[4:6], 16) / 255.0
    return (r, g, b, alpha)


def rounded_rect(ctx: cairo.Context, x: float, y: float, w: float, h: float, r: float) -> None:
    r = min(r, w / 2.0, h / 2.0)
    ctx.new_sub_path()
    ctx.arc(x + w - r, y + r, r, -math.pi / 2, 0)
    ctx.arc(x + w - r, y + h - r, r, 0, math.pi / 2)
    ctx.arc(x + r, y + h - r, r, math.pi / 2, math.pi)
    ctx.arc(x + r, y + r, r, math.pi, 3 * math.pi / 2)
    ctx.close_path()


def draw_text(
    ctx: cairo.Context,
    text: str,
    x: float,
    y: float,
    max_w: float,
    font_desc_str: str,
    color_hex: str,
    alpha: float = 1.0,
    align: Pango.Alignment = Pango.Alignment.LEFT,
) -> int:
    layout = PangoCairo.create_layout(ctx)
    layout.set_width(int(max_w * Pango.SCALE))
    layout.set_alignment(align)
    layout.set_wrap(Pango.WrapMode.WORD_CHAR)
    desc = Pango.FontDescription(font_desc_str)
    layout.set_font_description(desc)
    layout.set_text(text, -1)
    ctx.set_source_rgba(*hex_to_rgba(color_hex, alpha))
    ctx.move_to(x, y)
    PangoCairo.show_layout(ctx, layout)
    _, logical_rect = layout.get_pixel_extents()
    return logical_rect.height


def save_supersampled_png(surf: cairo.ImageSurface, out_path: Path, target_w: int, target_h: int) -> None:
    """Convert 2x Cairo ARGB32 surface to crisp 1x RGBA PNG via PIL Lanczos downscale."""
    buf = bytes(surf.get_data())
    img_2x = Image.frombuffer("RGBA", (surf.get_width(), surf.get_height()), buf, "raw", "BGRA", 0, 1)
    img_1x = img_2x.resize((target_w, target_h), Image.Resampling.LANCZOS)
    img_1x.save(str(out_path), format="PNG", optimize=True)


def draw_panel_background(ctx: cairo.Context, w: int, panel_h: int, pal: dict, s: float) -> None:
    grad = cairo.LinearGradient(0, 0, w, panel_h)
    grad.add_color_stop_rgba(0.0, *hex_to_rgba(pal["bg_top"], 1.0))
    grad.add_color_stop_rgba(1.0, *hex_to_rgba(pal["bg_bottom"], 1.0))
    ctx.set_source(grad)
    ctx.rectangle(0, 0, w, panel_h)
    ctx.fill()

    # Subtle blueprint grid (40px * s)
    step = max(20, round(40 * s))
    ctx.set_source_rgba(*hex_to_rgba(pal["grid"], pal["grid_alpha"]))
    ctx.set_line_width(max(1.0, 1.0 * s))
    for gx in range(0, w, step):
        ctx.move_to(gx, 0)
        ctx.line_to(gx, panel_h)
    for gy in range(0, panel_h, step):
        ctx.move_to(0, gy)
        ctx.line_to(w, gy)
    ctx.stroke()


def draw_seam_divider(ctx: cairo.Context, w: int, panel_h: int, pal: dict, s: float) -> None:
    div_h = max(2, round(2 * s))
    ctx.set_source_rgba(*hex_to_rgba(pal["seam"], 1.0))
    ctx.rectangle(0, panel_h, w, div_h)
    ctx.fill()

    sh_h = round(10 * s)
    grad = cairo.LinearGradient(0, panel_h + div_h, 0, panel_h + div_h + sh_h)
    grad.add_color_stop_rgba(0.0, 0.0, 0.0, 0.0, 0.28)
    grad.add_color_stop_rgba(1.0, 0.0, 0.0, 0.0, 0.0)
    ctx.set_source(grad)
    ctx.rectangle(0, panel_h + div_h, w, sh_h)
    ctx.fill()


def draw_card_frame(
    ctx: cairo.Context, x: float, y: float, w: float, h: float, title: str, badge: str, pal: dict, s: float
) -> None:
    # Soft ambient drop shadow
    for i, a in enumerate([0.08, 0.05, 0.03]):
        pad = (3 - i) * 4 * s
        rounded_rect(ctx, x - pad * 0.3, y + pad * 0.6, w + pad * 0.6, h + pad * 0.5, (24 + i * 2) * s)
        ctx.set_source_rgba(0, 0, 0, a)
        ctx.fill()

    # Main card surface
    rounded_rect(ctx, x, y, w, h, 22 * s)
    ctx.set_source_rgba(*hex_to_rgba(pal["card_bg"], 1.0))
    ctx.fill_preserve()
    ctx.set_line_width(1.5 * s)
    ctx.set_source_rgba(*hex_to_rgba(pal["card_border"], pal["card_border_alpha"]))
    ctx.stroke()

    # Header bar
    hdr_h = 64 * s
    ctx.save()
    rounded_rect(ctx, x, y, w, hdr_h, 22 * s)
    ctx.clip()
    ctx.set_source_rgba(*hex_to_rgba(pal["card_header"], 1.0))
    ctx.rectangle(x, y, w, hdr_h)
    ctx.fill()
    ctx.restore()

    # Header divider line
    ctx.set_source_rgba(*hex_to_rgba(pal["card_border"], pal["card_border_alpha"] * 0.8))
    ctx.rectangle(x, y + hdr_h, w, max(1.0, 1.0 * s))
    ctx.fill()

    # Window traffic dots
    dot_y = y + hdr_h * 0.5
    for idx, dcol in enumerate(["#EF4444", "#F59E0B", "#22C55E"]):
        ctx.set_source_rgba(*hex_to_rgba(dcol, 0.88))
        ctx.arc(x + (34 + idx * 24) * s, dot_y, 6.5 * s, 0, 2 * math.pi)
        ctx.fill()

    draw_text(
        ctx,
        title,
        x + 112 * s,
        y + 18 * s,
        w - 320 * s,
        f"Inter SemiBold {round(22 * s)}px",
        pal["text_primary"],
    )

    # Top-right status pill badge
    if badge:
        bw = 196 * s
        bh = 34 * s
        bx = x + w - bw - 22 * s
        by = y + (hdr_h - bh) * 0.5
        rounded_rect(ctx, bx, by, bw, bh, bh * 0.5)
        ctx.set_source_rgba(*hex_to_rgba(pal["accent"], 0.14))
        ctx.fill()
        draw_text(
            ctx,
            badge,
            bx,
            by + 7 * s,
            bw,
            f"Inter Bold {round(16 * s)}px",
            pal["accent"],
            align=Pango.Alignment.CENTER,
        )


def render_waveform_card(cue: dict, out_path: Path, width: int, scale_1x: float, pal: dict) -> None:
    """Audio Waveform / Cut Visualizer Card (2x supersampled)."""
    ss = 2.0
    s = scale_1x * ss
    w_2x = round(width * ss)
    panel_h = round(840 * s)
    total_h = round(852 * s)

    surf = cairo.ImageSurface(cairo.FORMAT_ARGB32, w_2x, total_h)
    ctx = cairo.Context(surf)
    draw_panel_background(ctx, w_2x, panel_h, pal, s)

    # Card placed with 28px margin below HUD pill (56 + 96 + 28 = 180px)
    cx = 72 * s
    cy = 180 * s
    cw = w_2x - 2 * cx
    ch = 596 * s
    draw_card_frame(
        ctx,
        cx,
        cy,
        cw,
        ch,
        str(cue.get("label") or "Auto-Cut & Silence Removal"),
        "✓ -32dB Silence Cut",
        pal,
        s,
    )

    # Big metric + concise sub-label
    highlight = str(cue.get("highlight") or "").strip()
    sub_label = str(cue.get("subLabel") or "Diedit Full oleh AI").strip()
    draw_text(
        ctx,
        highlight,
        cx + 36 * s,
        cy + 94 * s,
        cw * 0.42,
        f"Inter ExtraBold {round(76 * s)}px",
        pal["text_primary"],
    )
    draw_text(
        ctx,
        sub_label,
        cx + 36 * s,
        cy + 186 * s,
        cw * 0.55,
        f"Inter Medium {round(26 * s)}px",
        pal["text_sub"],
    )

    # Right summary chip
    chip_w = 240 * s
    chip_h = 68 * s
    chip_x = cx + cw - chip_w - 36 * s
    chip_y = cy + 108 * s
    rounded_rect(ctx, chip_x, chip_y, chip_w, chip_h, 16 * s)
    ctx.set_source_rgba(*hex_to_rgba(pal["card_alt"], 1.0))
    ctx.fill_preserve()
    ctx.set_line_width(1.5 * s)
    ctx.set_source_rgba(*hex_to_rgba(pal["card_border"], pal["card_border_alpha"]))
    ctx.stroke()
    draw_text(
        ctx,
        "Jeda Hening",
        chip_x + 20 * s,
        chip_y + 12 * s,
        chip_w - 40 * s,
        f"Inter Medium {round(16 * s)}px",
        pal["text_sub"],
    )
    draw_text(
        ctx,
        "Dipotong Otomatis",
        chip_x + 20 * s,
        chip_y + 34 * s,
        chip_w - 40 * s,
        f"Inter Bold {round(19 * s)}px",
        pal["accent_alt"],
    )

    # Waveform visualization track box
    wf_x = cx + 36 * s
    wf_y = cy + 256 * s
    wf_w = cw - 72 * s
    wf_h = 280 * s
    rounded_rect(ctx, wf_x, wf_y, wf_w, wf_h, 18 * s)
    ctx.set_source_rgba(*hex_to_rgba(pal["term_bg"], 1.0))
    ctx.fill_preserve()
    ctx.set_line_width(1.5 * s)
    ctx.set_source_rgba(*hex_to_rgba(pal["card_border"], pal["card_border_alpha"]))
    ctx.stroke()

    # Highlighted silence-cut zones
    for sx_frac, sw_frac in [(0.24, 0.14), (0.64, 0.13)]:
        zx = wf_x + wf_w * sx_frac
        zw = wf_w * sw_frac
        ctx.set_source_rgba(*hex_to_rgba(pal["silence_bg"], pal["silence_alpha"]))
        ctx.rectangle(zx, wf_y + 24 * s, zw, wf_h - 48 * s)
        ctx.fill()
        # Dashed vertical cut lines
        ctx.set_source_rgba(*hex_to_rgba(pal["accent_alt"], 0.85))
        ctx.set_line_width(2.0 * s)
        ctx.set_dash([8 * s, 6 * s])
        ctx.move_to(zx, wf_y + 20 * s)
        ctx.line_to(zx, wf_y + wf_h - 20 * s)
        ctx.move_to(zx + zw, wf_y + 20 * s)
        ctx.line_to(zx + zw, wf_y + wf_h - 20 * s)
        ctx.stroke()
        ctx.set_dash([])
        draw_text(
            ctx,
            "✂ CUT",
            zx,
            wf_y + 28 * s,
            zw,
            f"Inter Bold {round(14 * s)}px",
            pal["accent_alt"],
            align=Pango.Alignment.CENTER,
        )

    # Audio waveform bars (28 crisp bars)
    heights = [
        0.28, 0.52, 0.78, 0.64, 0.88, 0.45, 0.70, 0.12, 0.08, 0.10, 0.09,
        0.62, 0.92, 0.74, 0.55, 0.84, 0.68, 0.42, 0.11, 0.08, 0.10,
        0.58, 0.86, 0.72, 0.48, 0.66, 0.38, 0.24,
    ]
    n_bars = len(heights)
    bar_area_w = wf_w - 64 * s
    step_x = bar_area_w / n_bars
    bar_w = step_x * 0.54
    mid_y = wf_y + wf_h * 0.54
    for i, amp in enumerate(heights):
        bx = wf_x + 32 * s + i * step_x
        bh = max(14 * s, amp * (wf_h * 0.62))
        is_silence = amp < 0.15
        bcol = pal["accent_alt"] if is_silence else pal["accent"]
        balpha = 0.45 if is_silence else 0.92
        rounded_rect(ctx, bx, mid_y - bh * 0.5, bar_w, bh, bar_w * 0.5)
        ctx.set_source_rgba(*hex_to_rgba(bcol, balpha))
        ctx.fill()

    draw_seam_divider(ctx, w_2x, panel_h, pal, s)
    save_supersampled_png(surf, out_path, width, round(852 * scale_1x))


def render_progress_card(cue: dict, out_path: Path, width: int, scale_1x: float, pal: dict) -> None:
    """Animated Progress & Status Card (2x supersampled)."""
    ss = 2.0
    s = scale_1x * ss
    w_2x = round(width * ss)
    panel_h = round(840 * s)
    total_h = round(852 * s)

    surf = cairo.ImageSurface(cairo.FORMAT_ARGB32, w_2x, total_h)
    ctx = cairo.Context(surf)
    draw_panel_background(ctx, w_2x, panel_h, pal, s)

    cx = 72 * s
    cy = 180 * s
    cw = w_2x - 2 * cx
    ch = 596 * s
    draw_card_frame(
        ctx,
        cx,
        cy,
        cw,
        ch,
        str(cue.get("label") or "AI Motion Pipeline"),
        "✓ Selesai",
        pal,
        s,
    )

    # Crisp 2x vector icon badge on left
    icon_x = cx + 44 * s
    icon_y = cy + 114 * s
    icon_sz = 84 * s
    rounded_rect(ctx, icon_x, icon_y, icon_sz, icon_sz, 20 * s)
    ctx.set_source_rgba(*hex_to_rgba(pal["accent"], 0.14))
    ctx.fill_preserve()
    ctx.set_line_width(2.0 * s)
    ctx.set_source_rgba(*hex_to_rgba(pal["accent"], 0.65))
    ctx.stroke()
    # Spark / play vector glyph inside icon box
    ctx.set_source_rgba(*hex_to_rgba(pal["accent"], 1.0))
    ctx.move_to(icon_x + 32 * s, icon_y + 24 * s)
    ctx.line_to(icon_x + 60 * s, icon_y + 42 * s)
    ctx.line_to(icon_x + 32 * s, icon_y + 60 * s)
    ctx.close_path()
    ctx.fill()

    highlight = str(cue.get("highlight") or "").strip()
    sub_label = str(cue.get("subLabel") or "Render Otomatis 1080p").strip()
    draw_text(
        ctx,
        highlight,
        icon_x + icon_sz + 28 * s,
        cy + 98 * s,
        cw - 200 * s,
        f"Inter ExtraBold {round(68 * s)}px",
        pal["text_primary"],
    )
    draw_text(
        ctx,
        sub_label,
        icon_x + icon_sz + 28 * s,
        cy + 182 * s,
        cw - 200 * s,
        f"Inter Medium {round(26 * s)}px",
        pal["text_sub"],
    )

    # Terminal / CLI Execution Card inside
    term_x = cx + 36 * s
    term_y = cy + 258 * s
    term_w = cw - 72 * s
    term_h = 200 * s
    rounded_rect(ctx, term_x, term_y, term_w, term_h, 18 * s)
    ctx.set_source_rgba(*hex_to_rgba(pal["term_bg"], 1.0))
    ctx.fill_preserve()
    ctx.set_line_width(1.5 * s)
    ctx.set_source_rgba(*hex_to_rgba(pal["card_border"], pal["card_border_alpha"]))
    ctx.stroke()

    cmd_text = str(cue.get("text") or "").strip()
    if not cmd_text.startswith(">") and not cmd_text.startswith("$"):
        cmd_text = f"> {cmd_text}"
    draw_text(
        ctx,
        cmd_text,
        term_x + 28 * s,
        term_y + 38 * s,
        term_w - 56 * s,
        f"DejaVu Sans Mono Medium {round(28 * s)}px",
        pal["term_text"],
    )
    draw_text(
        ctx,
        "1080×1920 · 30fps · 0% Manual Timeline",
        term_x + 28 * s,
        term_y + 104 * s,
        term_w - 56 * s,
        f"Inter Medium {round(22 * s)}px",
        pal["text_sub"],
    )

    # Progress bar track at bottom of card (filled dynamically by FFmpeg)
    track_x = cx + 36 * s
    track_y = cy + 498 * s
    track_w = cw - 72 * s
    track_h = 14 * s
    rounded_rect(ctx, track_x, track_y, track_w, track_h, track_h * 0.5)
    ctx.set_source_rgba(*hex_to_rgba(pal["card_border"], pal["card_border_alpha"] * 0.6))
    ctx.fill()

    draw_text(
        ctx,
        "PROGRESS RENDER",
        track_x,
        track_y + 26 * s,
        track_w * 0.5,
        f"Inter Bold {round(16 * s)}px",
        pal["text_sub"],
    )
    draw_text(
        ctx,
        "✓ Siap Export",
        track_x + track_w * 0.5,
        track_y + 24 * s,
        track_w * 0.5,
        f"Inter Bold {round(18 * s)}px",
        pal["success"],
        align=Pango.Alignment.RIGHT,
    )

    draw_seam_divider(ctx, w_2x, panel_h, pal, s)
    save_supersampled_png(surf, out_path, width, round(852 * scale_1x))


def render_hud_pill(cue: dict, out_path: Path, width: int, scale_1x: float, pal: dict) -> None:
    """Floating Glassmorphic HUD Pill (2x supersampled)."""
    ss = 2.0
    s = scale_1x * ss
    pill_w_1x = round(840 * scale_1x)
    pill_h_1x = round(96 * scale_1x)
    pill_w = round(pill_w_1x * ss)
    pill_h = round(pill_h_1x * ss)

    surf = cairo.ImageSurface(cairo.FORMAT_ARGB32, pill_w, pill_h)
    ctx = cairo.Context(surf)

    rounded_rect(ctx, 2 * s, 2 * s, pill_w - 4 * s, pill_h - 4 * s, (pill_h - 4 * s) / 2.0)
    ctx.set_source_rgba(*hex_to_rgba(pal["hud_bg"], pal["hud_alpha"]))
    ctx.fill_preserve()
    ctx.set_line_width(1.5 * s)
    ctx.set_source_rgba(*hex_to_rgba(pal["hud_border"], pal["hud_border_alpha"]))
    ctx.stroke()

    # Rotated 45deg Diamond Step Badge
    badge_cx = 58 * s
    badge_cy = pill_h / 2.0
    badge_sz = 42 * s
    ctx.save()
    ctx.translate(badge_cx, badge_cy)
    ctx.rotate(math.pi / 4.0)
    rounded_rect(ctx, -badge_sz / 2.0, -badge_sz / 2.0, badge_sz, badge_sz, 8 * s)
    ctx.set_source_rgba(*hex_to_rgba(pal["hud_badge"], 1.0))
    ctx.fill()
    ctx.restore()

    step_num = str(cue.get("stepNumber") or "1")
    draw_text(
        ctx,
        step_num,
        badge_cx - 22 * s,
        badge_cy - 17 * s,
        44 * s,
        f"Inter ExtraBold {round(25 * s)}px",
        "#FFFFFF",
        align=Pango.Alignment.CENTER,
    )

    step_cat = str(cue.get("label") or "LANGKAH 1").upper()
    step_title = str(cue.get("text") or "").strip()

    draw_text(
        ctx,
        step_cat,
        112 * s,
        16 * s,
        pill_w - 144 * s,
        f"Inter Bold {round(16 * s)}px",
        pal["hud_cat"],
    )
    draw_text(
        ctx,
        step_title,
        112 * s,
        41 * s,
        pill_w - 144 * s,
        f"Inter Bold {round(27 * s)}px",
        pal["hud_title"],
    )

    save_supersampled_png(surf, out_path, pill_w_1x, pill_h_1x)


def main() -> int:
    if len(sys.argv) < 2:
        print("Usage: render_overlays.py <manifest.json>", file=sys.stderr)
        return 1
    manifest_path = Path(sys.argv[1])
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    width = int(manifest.get("width", 1080))
    scale_1x = width / 1080.0
    raw_theme = str(manifest.get("theme", "light"))
    theme_name = raw_theme if raw_theme in THEMES else "light"
    pal = THEMES[theme_name]
    out_dir = Path(manifest["outDir"])
    out_dir.mkdir(parents=True, exist_ok=True)

    results = []
    for item in manifest.get("cues", []):
        cid = item["id"]
        ctype = item["type"]
        out_png = out_dir / f"{cid}.png"
        if ctype in ("split-demo-waveform", "split-demo-light", "split-demo-os-card"):
            render_waveform_card(item, out_png, width, scale_1x, pal)
        elif ctype in ("split-demo-progress", "split-demo-dark"):
            render_progress_card(item, out_png, width, scale_1x, pal)
        elif ctype == "hud-pill":
            render_hud_pill(item, out_png, width, scale_1x, pal)
        else:
            continue
        results.append({"id": cid, "type": ctype, "png": str(out_png)})

    print(json.dumps({"ok": True, "theme": theme_name, "rendered": results}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
