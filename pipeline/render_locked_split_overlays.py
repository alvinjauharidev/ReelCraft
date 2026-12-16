#!/usr/bin/env python3
"""
Render 2x-supersampled Dark Tech Split-Screen Top-Panel Overlays (1080x960)
for the Locked Split motion graphic style.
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


def draw_text(
    ctx: cairo.Context,
    text: str,
    x: float,
    y: float,
    max_w: float,
    font_desc: str,
    color_hex: str,
    alpha: float = 1.0,
    align: Pango.Alignment = Pango.Alignment.LEFT,
) -> tuple[int, int]:
    layout = PangoCairo.create_layout(ctx)
    layout.set_width(int(max_w * Pango.SCALE))
    layout.set_alignment(align)
    layout.set_wrap(Pango.WrapMode.WORD_CHAR)
    layout.set_font_description(Pango.FontDescription(font_desc))
    layout.set_text(text, -1)
    _, rect = layout.get_pixel_extents()
    ctx.set_source_rgba(*hex_to_rgba(color_hex, alpha))
    ctx.move_to(x, y)
    PangoCairo.show_layout(ctx, layout)
    return rect.width, rect.height


def draw_base_canvas(ctx: cairo.Context, w: float, h: float, s: float) -> None:
    # Obsidian blue-tinted canvas (#05070D)
    ctx.set_source_rgba(*hex_to_rgba("#05070D", 1.0))
    ctx.rectangle(0, 0, w, h)
    ctx.fill()

    # Subtle technical grid
    ctx.set_line_width(1.0 * s)
    ctx.set_source_rgba(*hex_to_rgba("#303138", 0.12))
    step = 48 * s
    gx = 0.0
    while gx < w:
        ctx.move_to(gx, 0)
        ctx.line_to(gx, h)
        gx += step
    gy = 0.0
    while gy < h:
        ctx.move_to(0, gy)
        ctx.line_to(w, gy)
        gy += step
    ctx.stroke()

    # Cool-to-warm dual ambient glow
    g_tl = cairo.RadialGradient(w * 0.14, h * 0.14, 10 * s, w * 0.14, h * 0.14, w * 0.65)
    g_tl.add_color_stop_rgba(0.0, *hex_to_rgba("#1A2547", 0.85))
    g_tl.add_color_stop_rgba(1.0, *hex_to_rgba("#1A2547", 0.0))
    ctx.set_source(g_tl)
    ctx.rectangle(0, 0, w, h)
    ctx.fill()

    g_br = cairo.RadialGradient(w * 0.88, h * 0.86, 10 * s, w * 0.88, h * 0.86, w * 0.58)
    g_br.add_color_stop_rgba(0.0, *hex_to_rgba("#201A0E", 0.90))
    g_br.add_color_stop_rgba(1.0, *hex_to_rgba("#201A0E", 0.0))
    ctx.set_source(g_br)
    ctx.rectangle(0, 0, w, h)
    ctx.fill()


def draw_header_and_footer(
    ctx: cairo.Context,
    w: float,
    h: float,
    s: float,
    badge: str,
    title: str,
    series_label: str,
    slide_idx: int,
    slide_total: int,
) -> None:
    margin_x = 104 * s
    content_w = w - 2 * margin_x

    # Header / Context Zone (y = 130..230)
    badge_y = 128 * s
    rounded_rect(ctx, margin_x, badge_y, 175 * s, 28 * s, 2 * s)
    ctx.set_source_rgba(*hex_to_rgba("#0B0B10", 0.95))
    ctx.fill_preserve()
    ctx.set_line_width(1.5 * s)
    ctx.set_source_rgba(*hex_to_rgba("#5E7FFE", 0.65))
    ctx.stroke()
    draw_text(ctx, badge.upper(), margin_x + 12 * s, badge_y + 6 * s, 155 * s, f"Inter Bold {round(13 * s)}px", "#E5BC6B")

    draw_text(ctx, title, margin_x, 168 * s, content_w, f"Plus Jakarta Sans ExtraBold {round(34 * s)}px", "#F8FAFC")

    # Cobalt accent underline at y = 222
    ctx.set_line_width(2.0 * s)
    ctx.set_source_rgba(*hex_to_rgba("#5E7FFE", 0.75))
    ctx.move_to(margin_x, 222 * s)
    ctx.line_to(margin_x + content_w, 222 * s)
    ctx.stroke()

    # Persistent Footer Bar (y = 845..915)
    ctx.set_line_width(1.5 * s)
    ctx.set_source_rgba(*hex_to_rgba("#303138", 0.85))
    ctx.move_to(margin_x, 845 * s)
    ctx.line_to(w - margin_x, 845 * s)
    ctx.stroke()

    draw_text(ctx, series_label.upper(), margin_x, 868 * s, 420 * s, f"Inter Medium {round(18 * s)}px", "#94A3B8")
    counter_txt = f"{slide_idx:02d} / {slide_total:02d}"
    draw_text(
        ctx,
        counter_txt,
        w - margin_x - 160 * s,
        866 * s,
        160 * s,
        f"DejaVu Sans Mono Bold {round(20 * s)}px",
        "#E5BC6B",
        align=Pango.Alignment.RIGHT,
    )


def draw_stage_hero_stack(ctx: cairo.Context, s: float, margin_x: float, content_w: float, ch: dict) -> None:
    y0 = 258 * s
    left_w = content_w * 0.43
    gap = 24 * s
    right_x = margin_x + left_w + gap
    right_w = content_w - left_w - gap

    # Left Hero Card (sharp blueprint 2px)
    rounded_rect(ctx, margin_x, y0, left_w, 430 * s, 2 * s)
    ctx.set_source_rgba(*hex_to_rgba("#0B0B10", 0.95))
    ctx.fill_preserve()
    ctx.set_line_width(1.8 * s)
    ctx.set_source_rgba(*hex_to_rgba("#E5BC6B", 0.55))
    ctx.stroke()

    draw_text(ctx, ch.get("metric", ""), margin_x + 28 * s, y0 + 70 * s, left_w - 56 * s, f"Plus Jakarta Sans ExtraBold {round(76 * s)}px", "#E5BC6B")
    draw_text(ctx, ch.get("metricLabel", ""), margin_x + 28 * s, y0 + 185 * s, left_w - 56 * s, f"Inter Bold {round(24 * s)}px", "#F8FAFC")
    draw_text(ctx, ch.get("subLabel", "Automated execution"), margin_x + 28 * s, y0 + 235 * s, left_w - 56 * s, f"Inter Regular {round(18 * s)}px", "#94A3B8")

    # Bottom progress bar inside hero card
    bar_y = y0 + 365 * s
    rounded_rect(ctx, margin_x + 28 * s, bar_y, left_w - 56 * s, 8 * s, 2 * s)
    ctx.set_source_rgba(*hex_to_rgba("#303138", 0.9))
    ctx.fill()
    rounded_rect(ctx, margin_x + 28 * s, bar_y, (left_w - 56 * s) * 0.78, 8 * s, 2 * s)
    ctx.set_source_rgba(*hex_to_rgba("#E5BC6B", 1.0))
    ctx.fill()

    # Right stacked feature rows
    items = ch.get("items") or []
    row_h = 126 * s
    for i, item in enumerate(items[:3]):
        ry = y0 + i * (row_h + 26 * s)
        rounded_rect(ctx, right_x, ry, right_w, row_h, 2 * s)
        ctx.set_source_rgba(*hex_to_rgba("#0B0B10", 0.95))
        ctx.fill_preserve()
        ctx.set_line_width(1.5 * s)
        ctx.set_source_rgba(*hex_to_rgba("#303138", 0.95))
        ctx.stroke()

        # Emerald check badge
        rounded_rect(ctx, right_x + 22 * s, ry + 41 * s, 44 * s, 44 * s, 8 * s)
        ctx.set_source_rgba(*hex_to_rgba("#34A368", 0.18))
        ctx.fill_preserve()
        ctx.set_line_width(1.5 * s)
        ctx.set_source_rgba(*hex_to_rgba("#34A368", 0.8))
        ctx.stroke()
        draw_text(ctx, "✓", right_x + 33 * s, ry + 49 * s, 30 * s, f"Inter Bold {round(24 * s)}px", "#4EB582")
        draw_text(ctx, str(item), right_x + 84 * s, ry + 44 * s, right_w - 108 * s, f"Inter SemiBold {round(22 * s)}px", "#F8FAFC")


def draw_stage_dual_monitor(ctx: cairo.Context, s: float, margin_x: float, content_w: float, ch: dict) -> None:
    y0 = 265 * s
    gap = 28 * s
    mon_w = (content_w - gap) / 2.0
    mon_h = 440 * s

    # Left Monitor (legacy / rejected)
    rounded_rect(ctx, margin_x, y0, mon_w, mon_h, 12 * s)
    ctx.set_source_rgba(*hex_to_rgba("#0B0B10", 0.95))
    ctx.fill_preserve()
    ctx.set_line_width(1.5 * s)
    ctx.set_source_rgba(*hex_to_rgba("#303138", 0.95))
    ctx.stroke()

    # Window dots
    for d, col in enumerate(["#EE6A50", "#E5BC6B", "#34A368"]):
        ctx.arc(margin_x + (24 + d * 18) * s, y0 + 24 * s, 5 * s, 0, 2 * math.pi)
        ctx.set_source_rgba(*hex_to_rgba(col, 0.85))
        ctx.fill()

    draw_text(ctx, ch.get("leftTitle", "MANUAL EDIT"), margin_x + 24 * s, y0 + 62 * s, mon_w - 48 * s, f"Inter Bold {round(20 * s)}px", "#94A3B8")
    # Elimination bar with coral strikethrough
    eb_y = y0 + 150 * s
    rounded_rect(ctx, margin_x + 24 * s, eb_y, mon_w - 48 * s, 64 * s, 2 * s)
    ctx.set_source_rgba(*hex_to_rgba("#EE6A50", 0.12))
    ctx.fill_preserve()
    ctx.set_line_width(1.5 * s)
    ctx.set_source_rgba(*hex_to_rgba("#EE6A50", 0.5))
    ctx.stroke()
    draw_text(ctx, f"×  {ch.get('leftSub', 'Slow workflow')}", margin_x + 38 * s, eb_y + 18 * s, mon_w - 76 * s, f"Inter Medium {round(20 * s)}px", "#EE6A50")
    ctx.set_line_width(2.5 * s)
    ctx.set_source_rgba(*hex_to_rgba("#EE6A50", 0.95))
    ctx.move_to(margin_x + 34 * s, eb_y + 32 * s)
    ctx.line_to(margin_x + mon_w - 34 * s, eb_y + 32 * s)
    ctx.stroke()

    # Right Monitor (AI / Dashed amber isolation frame)
    rx = margin_x + mon_w + gap
    ctx.save()
    ctx.set_dash([10 * s, 7 * s])
    rounded_rect(ctx, rx - 8 * s, y0 - 8 * s, mon_w + 16 * s, mon_h + 16 * s, 4 * s)
    ctx.set_line_width(2.0 * s)
    ctx.set_source_rgba(*hex_to_rgba("#BF8C48", 0.9))
    ctx.stroke()
    ctx.restore()

    rounded_rect(ctx, rx, y0, mon_w, mon_h, 12 * s)
    ctx.set_source_rgba(*hex_to_rgba("#0B0B10", 0.98))
    ctx.fill_preserve()
    ctx.set_line_width(1.5 * s)
    ctx.set_source_rgba(*hex_to_rgba("#5E7FFE", 0.65))
    ctx.stroke()

    for d, col in enumerate(["#EE6A50", "#E5BC6B", "#34A368"]):
        ctx.arc(rx + (24 + d * 18) * s, y0 + 24 * s, 5 * s, 0, 2 * math.pi)
        ctx.set_source_rgba(*hex_to_rgba(col, 0.95))
        ctx.fill()

    draw_text(ctx, ch.get("rightTitle", "AI ENGINE"), rx + 24 * s, y0 + 62 * s, mon_w - 48 * s, f"Inter Bold {round(20 * s)}px", "#E5BC6B")
    draw_text(ctx, ch.get("metric", "10×"), rx + 24 * s, y0 + 135 * s, mon_w - 48 * s, f"Plus Jakarta Sans ExtraBold {round(64 * s)}px", "#F8FAFC")
    draw_text(ctx, f"✓  {ch.get('rightSub', 'Locked Precision')}", rx + 24 * s, y0 + 245 * s, mon_w - 48 * s, f"Inter SemiBold {round(20 * s)}px", "#4EB582")

    # Mini progress bar
    rounded_rect(ctx, rx + 24 * s, y0 + 360 * s, mon_w - 48 * s, 8 * s, 2 * s)
    ctx.set_source_rgba(*hex_to_rgba("#303138", 0.9))
    ctx.fill()
    rounded_rect(ctx, rx + 24 * s, y0 + 360 * s, (mon_w - 48 * s) * 0.92, 8 * s, 2 * s)
    ctx.set_source_rgba(*hex_to_rgba("#E5BC6B", 1.0))
    ctx.fill()


def draw_stage_step_strip(ctx: cairo.Context, s: float, margin_x: float, content_w: float, ch: dict) -> None:
    y0 = 258 * s
    win_h = 310 * s
    rounded_rect(ctx, margin_x, y0, content_w, win_h, 12 * s)
    ctx.set_source_rgba(*hex_to_rgba("#0B0B10", 0.96))
    ctx.fill_preserve()
    ctx.set_line_width(1.8 * s)
    ctx.set_source_rgba(*hex_to_rgba("#303138", 0.95))
    ctx.stroke()

    # Window bar + live amber indicator
    for d, col in enumerate(["#EE6A50", "#E5BC6B", "#34A368"]):
        ctx.arc(margin_x + (26 + d * 18) * s, y0 + 24 * s, 5 * s, 0, 2 * math.pi)
        ctx.set_source_rgba(*hex_to_rgba(col, 0.9))
        ctx.fill()
    ctx.arc(margin_x + content_w - 28 * s, y0 + 24 * s, 6 * s, 0, 2 * math.pi)
    ctx.set_source_rgba(*hex_to_rgba("#4EB582", 1.0))
    ctx.fill()

    draw_text(ctx, ch.get("terminal", "> pipeline --mode=locked-split --status=active ✓"), margin_x + 32 * s, y0 + 78 * s, content_w - 64 * s, f"DejaVu Sans Mono Bold {round(23 * s)}px", "#E5BC6B")
    draw_text(ctx, ch.get("subLabel", "Real-time execution synchronized to speech"), margin_x + 32 * s, y0 + 150 * s, content_w - 64 * s, f"Inter Regular {round(20 * s)}px", "#94A3B8")

    # Progress bar inside window
    rounded_rect(ctx, margin_x + 32 * s, y0 + 245 * s, content_w - 64 * s, 8 * s, 2 * s)
    ctx.set_source_rgba(*hex_to_rgba("#303138", 0.95))
    ctx.fill()
    rounded_rect(ctx, margin_x + 32 * s, y0 + 245 * s, (content_w - 64 * s) * 0.85, 8 * s, 2 * s)
    ctx.set_source_rgba(*hex_to_rgba("#5E7FFE", 1.0))
    ctx.fill()

    # 3 sharp step strip cards below
    steps = ch.get("items") or []
    gap = 18 * s
    step_w = (content_w - 2 * gap) / 3.0
    sy = y0 + win_h + 24 * s
    for i, st in enumerate(steps[:3]):
        sx = margin_x + i * (step_w + gap)
        is_active = i == 1
        rounded_rect(ctx, sx, sy, step_w, 120 * s, 2 * s)
        ctx.set_source_rgba(*hex_to_rgba("#0B0B10", 0.95))
        ctx.fill_preserve()
        ctx.set_line_width(1.8 * s)
        ctx.set_source_rgba(*hex_to_rgba("#5E7FFE" if is_active else "#303138", 0.95))
        ctx.stroke()
        draw_text(ctx, str(st), sx + 20 * s, sy + 42 * s, step_w - 40 * s, f"Inter Bold {round(21 * s)}px", "#F8FAFC" if is_active else "#94A3B8", align=Pango.Alignment.CENTER)


def render_slide(ch: dict, slide_idx: int, slide_total: int, out_path: Path, width: int = 1080, height: int = 960) -> tuple[int, int]:
    ss = 2.0
    s = (width / 1080.0) * ss
    sw = round(width * ss)
    sh = round(height * ss)

    surf = cairo.ImageSurface(cairo.FORMAT_ARGB32, sw, sh)
    ctx = cairo.Context(surf)

    draw_base_canvas(ctx, sw, sh, s)
    draw_header_and_footer(
        ctx,
        sw,
        sh,
        s,
        badge=str(ch.get("badge", f"CHAPTER {slide_idx:02d}")),
        title=str(ch.get("title", "System Blueprint")),
        series_label=str(ch.get("series", "REELCRAFT · DARK TECH")),
        slide_idx=slide_idx,
        slide_total=slide_total,
    )

    margin_x = 104 * s
    content_w = sw - 2 * margin_x
    layout = str(ch.get("layout", "hero-stack"))
    if layout == "dual-monitor":
        draw_stage_dual_monitor(ctx, s, margin_x, content_w, ch)
    elif layout == "step-strip":
        draw_stage_step_strip(ctx, s, margin_x, content_w, ch)
    else:
        draw_stage_hero_stack(ctx, s, margin_x, content_w, ch)

    buf = bytes(surf.get_data())
    img_2x = Image.frombuffer("RGBA", (sw, sh), buf, "raw", "BGRA", 0, 1)
    img_1x = img_2x.resize((width, height), Image.Resampling.LANCZOS)
    img_1x.save(str(out_path), format="PNG", optimize=True)
    return width, height


def main() -> int:
    if len(sys.argv) < 2:
        print("Usage: render_locked_split_overlays.py <manifest.json>", file=sys.stderr)
        return 1
    manifest_path = Path(sys.argv[1])
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    width = int(manifest.get("width", 1080))
    height = int(manifest.get("height", 960))
    out_dir = Path(manifest["outDir"])
    out_dir.mkdir(parents=True, exist_ok=True)
    chapters = manifest.get("chapters", [])
    total = max(1, len(chapters))

    rendered = []
    for idx, ch in enumerate(chapters, start=1):
        out_png = out_dir / f"locked-ch-{idx}.png"
        pw, ph = render_slide(ch, idx, total, out_png, width=width, height=height)
        rendered.append({"id": ch.get("id", f"ch-{idx}"), "png": str(out_png), "w": pw, "h": ph})

    print(json.dumps({"ok": True, "rendered": rendered}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
