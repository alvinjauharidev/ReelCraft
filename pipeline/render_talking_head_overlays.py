#!/usr/bin/env python3
"""
Talking Head 50:50 Split-Screen Top Canvas Renderer (1080 x 960 px, 2x Supersampled).
Implements Style Guideline/style_guideline_hermes_cua_video.md independently of Dual Video.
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


def hex_to_rgba(hex_str: str, alpha: float = 1.0) -> tuple[float, float, float, float]:
    s = (hex_str or "#FFFFFF").strip().lstrip("#")
    if len(s) != 6:
        return (1.0, 1.0, 1.0, alpha)
    return (int(s[0:2], 16) / 255.0, int(s[2:4], 16) / 255.0, int(s[4:6], 16) / 255.0, alpha)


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
    layout.set_font_description(Pango.FontDescription(font_desc_str))
    layout.set_text(text, -1)
    ctx.set_source_rgba(*hex_to_rgba(color_hex, alpha))
    ctx.move_to(x, y)
    PangoCairo.show_layout(ctx, layout)
    _, rect = layout.get_pixel_extents()
    return rect.height


def save_2x_png(surf: cairo.ImageSurface, out_path: Path, target_w: int, target_h: int) -> None:
    buf = bytes(surf.get_data())
    img_2x = Image.frombuffer("RGBA", (surf.get_width(), surf.get_height()), buf, "raw", "BGRA", 0, 1)
    img_1x = img_2x.resize((target_w, target_h), Image.Resampling.LANCZOS)
    img_1x.save(str(out_path), format="PNG", optimize=True)


def draw_hermes_top_canvas(ctx: cairo.Context, w: int, h: int, s: float) -> None:
    # Base #080A0F (Deep Obsidian Black)
    ctx.set_source_rgba(*hex_to_rgba("#080A0F", 1.0))
    ctx.rectangle(0, 0, w, h)
    ctx.fill()

    # Top-Left Ambient Glow: #1E3A8A (22% opacity)
    g1 = cairo.RadialGradient(w * 0.14, h * 0.16, 10 * s, w * 0.14, h * 0.16, w * 0.62)
    g1.add_color_stop_rgba(0.0, *hex_to_rgba("#1E3A8A", 0.24))
    g1.add_color_stop_rgba(1.0, *hex_to_rgba("#1E3A8A", 0.0))
    ctx.set_source(g1)
    ctx.rectangle(0, 0, w, h)
    ctx.fill()

    # Bottom-Right Ambient Glow: #D97706 (10% opacity)
    g2 = cairo.RadialGradient(w * 0.86, h * 0.82, 10 * s, w * 0.86, h * 0.82, w * 0.55)
    g2.add_color_stop_rgba(0.0, *hex_to_rgba("#D97706", 0.11))
    g2.add_color_stop_rgba(1.0, *hex_to_rgba("#D97706", 0.0))
    ctx.set_source(g2)
    ctx.rectangle(0, 0, w, h)
    ctx.fill()


def draw_eyebrow_and_headline(ctx: cairo.Context, cue: dict, w: int, s: float) -> float:
    pad_x = 80 * s
    content_w = w - 2 * pad_x

    eyebrow = str(cue.get("eyebrow") or "OPEN SOURCE · HERMES / CUA").upper()
    draw_text(ctx, eyebrow, pad_x, 76 * s, content_w, f"DejaVu Sans Mono Bold {round(22 * s)}px", "#5B8DEF")

    # 2px solid #FFFFFF hairline under eyebrow
    ctx.set_source_rgba(*hex_to_rgba("#FFFFFF", 0.90))
    ctx.rectangle(pad_x, 114 * s, 140 * s, max(2.0, 2.0 * s))
    ctx.fill()

    headline = str(cue.get("headline") or "AI Video Agent").strip()
    fs = round(84 * s) if len(headline) <= 14 else round(68 * s)
    # Tech Blue offset drop shadow (#3B66F5, X:+4, Y:+5, 90% opacity)
    draw_text(ctx, headline, pad_x + 4 * s, 138 * s + 5 * s, content_w, f"Plus Jakarta Sans ExtraBold {fs}px", "#3B66F5", alpha=0.90)
    hh = draw_text(ctx, headline, pad_x + 0, 138 * s, content_w, f"Plus Jakarta Sans ExtraBold {fs}px", "#FFFFFF")
    return 138 * s + hh


def draw_persistent_footer(ctx: cairo.Context, cue: dict, w: int, s: float) -> None:
    pad_x = 80 * s
    content_w = w - 2 * pad_x
    fy = 860 * s

    # Top border: 1px solid rgba(255,255,255,0.15)
    ctx.set_source_rgba(1.0, 1.0, 1.0, 0.15)
    ctx.rectangle(pad_x, fy, content_w, max(1.0, 1.5 * s))
    ctx.fill()

    left_label = str(cue.get("footerLeft") or "DEPLOY AI BOTS").upper()
    step_num = str(cue.get("stepNumber") or "01").zfill(2)
    step_total = str(cue.get("stepTotal") or "04").zfill(2)

    draw_text(ctx, left_label, pad_x, fy + 16 * s, content_w * 0.65, f"DejaVu Sans Mono Medium {round(20 * s)}px", "#E2E8F0")
    draw_text(ctx, f"{step_num} ", pad_x + content_w * 0.65, fy + 16 * s, content_w * 0.20, f"DejaVu Sans Mono Bold {round(20 * s)}px", "#FFFFFF", align=Pango.Alignment.RIGHT)
    draw_text(ctx, f"/ {step_total}", pad_x + content_w * 0.85, fy + 16 * s, content_w * 0.15, f"DejaVu Sans Mono Medium {round(20 * s)}px", "#64748B", align=Pango.Alignment.RIGHT)

    # Subtle 50:50 split-screen bottom border
    ctx.set_source_rgba(1.0, 1.0, 1.0, 0.14)
    ctx.rectangle(0, 958 * s, w, max(2.0, 2.0 * s))
    ctx.fill()


def render_hermes_env(cue: dict, out_path: Path, width: int, scale_1x: float) -> None:
    """Isolated Environment Container + Amber Highlight Badge (1080x960 @ 2x)."""
    ss = 2.0
    s = scale_1x * ss
    w_2x = round(width * ss)
    h_2x = round(960 * s)
    surf = cairo.ImageSurface(cairo.FORMAT_ARGB32, w_2x, h_2x)
    ctx = cairo.Context(surf)

    draw_hermes_top_canvas(ctx, w_2x, h_2x, s)
    head_bottom = draw_eyebrow_and_headline(ctx, cue, w_2x, s)

    pad_x = 80 * s
    content_w = w_2x - 2 * pad_x
    box_y = max(head_bottom + 42 * s, 320 * s)
    box_h = 460 * s

    # Isolated Environment Container (1.5px dashed #E5A93C)
    rounded_rect(ctx, pad_x, box_y, content_w, box_h, 16 * s)
    ctx.set_source_rgba(*hex_to_rgba("#0D1117", 0.92))
    ctx.fill_preserve()
    ctx.set_line_width(2.0 * s)
    ctx.set_dash([12 * s, 8 * s])
    ctx.set_source_rgba(*hex_to_rgba("#E5A93C", 0.85))
    ctx.stroke()
    ctx.set_dash([])

    # Top-left pill tag: SEPARATE COMPUTER ENVIRONMENT
    tag_w, tag_h = 440 * s, 38 * s
    rounded_rect(ctx, pad_x + 24 * s, box_y - tag_h * 0.5, tag_w, tag_h, 6 * s)
    ctx.set_source_rgba(*hex_to_rgba("#080A0F", 1.0))
    ctx.fill_preserve()
    ctx.set_line_width(1.5 * s)
    ctx.set_source_rgba(*hex_to_rgba("#E5A93C", 0.9))
    ctx.stroke()
    draw_text(ctx, "🔒 SEPARATE COMPUTER ENVIRONMENT", pad_x + 36 * s, box_y - tag_h * 0.5 + 8 * s, tag_w - 24 * s, f"DejaVu Sans Mono Bold {round(17 * s)}px", "#E5A93C")

    # Amber Highlight Badge (100% FREE / HERMES)
    badge_txt = str(cue.get("badge") or "").upper()
    bw, bh = 280 * s, 48 * s
    bx, by = pad_x + 36 * s, box_y + 52 * s
    rounded_rect(ctx, bx, by, bw, bh, 4 * s)
    ctx.set_source_rgba(*hex_to_rgba("#E5A93C", 0.12))
    ctx.fill_preserve()
    ctx.set_line_width(1.5 * s)
    ctx.set_source_rgba(*hex_to_rgba("#E5A93C", 1.0))
    ctx.stroke()
    draw_text(ctx, badge_txt, bx, by + 11 * s, bw, f"DejaVu Sans Mono Bold {round(20 * s)}px", "#E5A93C", align=Pango.Alignment.CENTER)

    # Checklist & Negative Callout inside container
    good_txt = str(cue.get("subLabel") or "")
    bad_txt = str(cue.get("negativeText") or "editing manual berjam-jam")
    draw_text(ctx, f"✓  {good_txt}", pad_x + 36 * s, by + 84 * s, content_w - 72 * s, f"Inter SemiBold {round(28 * s)}px", "#22C55E")

    # Negative / Strikethrough Callout (#EF4444)
    ny = by + 168 * s
    nh = 76 * s
    rounded_rect(ctx, pad_x + 36 * s, ny, content_w - 72 * s, nh, 10 * s)
    ctx.set_source_rgba(*hex_to_rgba("#EF4444", 0.08))
    ctx.fill_preserve()
    ctx.set_line_width(1.5 * s)
    ctx.set_source_rgba(*hex_to_rgba("#EF4444", 0.45))
    ctx.stroke()
    draw_text(ctx, f"×   {bad_txt}", pad_x + 60 * s, ny + 22 * s, content_w - 120 * s, f"Inter Medium {round(25 * s)}px", "#FCA5A5")
    # Horizontal red strikethrough line
    ctx.set_source_rgba(*hex_to_rgba("#EF4444", 0.90))
    ctx.set_line_width(2.5 * s)
    ctx.move_to(pad_x + 104 * s, ny + nh * 0.5)
    ctx.line_to(pad_x + content_w - 96 * s, ny + nh * 0.5)
    ctx.stroke()

    draw_persistent_footer(ctx, cue, w_2x, s)
    save_2x_png(surf, out_path, width, round(960 * scale_1x))


def render_hermes_window(cue: dict, out_path: Path, width: int, scale_1x: float) -> None:
    """Mockup Desktop Window (#0D1117, macOS dots, agent: working, terminal) (1080x960 @ 2x)."""
    ss = 2.0
    s = scale_1x * ss
    w_2x = round(width * ss)
    h_2x = round(960 * s)
    surf = cairo.ImageSurface(cairo.FORMAT_ARGB32, w_2x, h_2x)
    ctx = cairo.Context(surf)

    draw_hermes_top_canvas(ctx, w_2x, h_2x, s)
    head_bottom = draw_eyebrow_and_headline(ctx, cue, w_2x, s)

    pad_x = 80 * s
    content_w = w_2x - 2 * pad_x
    wy = max(head_bottom + 42 * s, 320 * s)
    wh = 460 * s

    # Mockup Desktop Window (#0D1117 + 1px rgba(255,255,255,0.14))
    rounded_rect(ctx, pad_x, wy, content_w, wh, 18 * s)
    ctx.set_source_rgba(*hex_to_rgba("#0D1117", 0.96))
    ctx.fill_preserve()
    ctx.set_line_width(1.5 * s)
    ctx.set_source_rgba(1.0, 1.0, 1.0, 0.14)
    ctx.stroke()

    # Header bar + macOS dots
    hdr_h = 58 * s
    ctx.set_source_rgba(1.0, 1.0, 1.0, 0.08)
    ctx.rectangle(pad_x, wy + hdr_h, content_w, max(1.0, 1.0 * s))
    ctx.fill()
    for idx, dcol in enumerate(["#EF4444", "#E5A93C", "#22C55E"]):
        ctx.set_source_rgba(*hex_to_rgba(dcol, 0.92))
        ctx.arc(pad_x + (30 + idx * 22) * s, wy + hdr_h * 0.5, 6 * s, 0, 2 * math.pi)
        ctx.fill()

    app_name = str(cue.get("appName") or "hermes-agent.py")
    draw_text(ctx, app_name, pad_x + 104 * s, wy + 17 * s, content_w * 0.45, f"DejaVu Sans Mono Medium {round(20 * s)}px", "#E2E8F0")
    draw_text(ctx, "● agent: working", pad_x + content_w * 0.55, wy + 17 * s, content_w * 0.41, f"DejaVu Sans Mono Medium {round(18 * s)}px", "#22C55E", align=Pango.Alignment.RIGHT)

    # Terminal / Task Lines
    cmd = str(cue.get("text") or "GET /v1/pipeline/render -> 1080x1920 ✓")
    sub = str(cue.get("subLabel") or "Automated Talking-Head Pipeline")
    draw_text(ctx, f"$ {cmd}", pad_x + 32 * s, wy + 96 * s, content_w - 64 * s, f"DejaVu Sans Mono Medium {round(24 * s)}px", "#FFFFFF")
    draw_text(ctx, f"✓ {sub}", pad_x + 32 * s, wy + 160 * s, content_w - 64 * s, f"Inter SemiBold {round(26 * s)}px", "#22C55E")

    # Tech Blue / Amber status pills
    for idx, (lbl, col) in enumerate([("9:16 VERTICAL", "#4F7DF3"), ("1080×1920", "#E5A93C"), ("30 FPS", "#22C55E")]):
        px = pad_x + (32 + idx * 230) * s
        py = wy + 240 * s
        rounded_rect(ctx, px, py, 208 * s, 44 * s, 6 * s)
        ctx.set_source_rgba(*hex_to_rgba(col, 0.14))
        ctx.fill_preserve()
        ctx.set_line_width(1.5 * s)
        ctx.set_source_rgba(*hex_to_rgba(col, 0.85))
        ctx.stroke()
        draw_text(ctx, lbl, px, py + 10 * s, 208 * s, f"DejaVu Sans Mono Bold {round(18 * s)}px", col, align=Pango.Alignment.CENTER)

    # Progress bar track
    tx, ty, tw, th = pad_x + 32 * s, wy + 340 * s, content_w - 64 * s, 14 * s
    rounded_rect(ctx, tx, ty, tw, th, 7 * s)
    ctx.set_source_rgba(1.0, 1.0, 1.0, 0.10)
    ctx.fill()
    rounded_rect(ctx, tx, ty, tw * 0.82, th, 7 * s)
    ctx.set_source_rgba(*hex_to_rgba("#E5A93C", 1.0))
    ctx.fill()

    draw_persistent_footer(ctx, cue, w_2x, s)
    save_2x_png(surf, out_path, width, round(960 * scale_1x))


def main() -> int:
    if len(sys.argv) < 2:
        print("Usage: render_talking_head_overlays.py <manifest.json>", file=sys.stderr)
        return 1
    manifest_path = Path(sys.argv[1])
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    width = int(manifest.get("width", 1080))
    scale_1x = width / 1080.0
    out_dir = Path(manifest["outDir"])
    out_dir.mkdir(parents=True, exist_ok=True)

    results = []
    for item in manifest.get("cues", []):
        cid = item["id"]
        ctype = item["type"]
        out_png = out_dir / f"{cid}.png"
        if ctype == "th-hermes-env":
            render_hermes_env(item, out_png, width, scale_1x)
        elif ctype == "th-hermes-window":
            render_hermes_window(item, out_png, width, scale_1x)
        else:
            continue
        results.append({"id": cid, "type": ctype, "png": str(out_png)})

    print(json.dumps({"ok": True, "rendered": results}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
