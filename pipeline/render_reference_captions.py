#!/usr/bin/env python3
"""
Render 2x-supersampled Rounded Glassmorphic Caption Pills for Reference Master Style ONLY.
Produces crisp transparent RGBA PNGs with true border-radius & thin glassmorphism.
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


def render_caption_pill(text: str, out_path: Path, max_width_1x: int, scale_1x: float, theme: str) -> tuple[int, int]:
    ss = 2.0
    s = scale_1x * ss
    pad_x = 18 * s
    pad_y = 7 * s
    shadow_pad = 12 * s
    max_text_w = (max_width_1x * 0.84) * ss

    # Measure text layout first on a dummy surface
    dummy = cairo.ImageSurface(cairo.FORMAT_ARGB32, 10, 10)
    dctx = cairo.Context(dummy)
    layout = PangoCairo.create_layout(dctx)
    layout.set_width(int(max_text_w * Pango.SCALE))
    layout.set_alignment(Pango.Alignment.CENTER)
    layout.set_wrap(Pango.WrapMode.WORD_CHAR)
    fs = round(50 * s)
    layout.set_font_description(Pango.FontDescription(f"Plus Jakarta Sans ExtraBold {fs}px"))
    layout.set_text(text.strip(), -1)
    ink_rect, logical_rect = layout.get_pixel_extents()

    content_x = min(logical_rect.x, ink_rect.x)
    content_right = max(logical_rect.x + logical_rect.width, ink_rect.x + ink_rect.width)
    tw = max(40, content_right - content_x)
    th = max(32, logical_rect.height)
    box_w = tw + 2 * pad_x
    box_h = th + 2 * pad_y
    surf_w = int(math.ceil(box_w + 2 * shadow_pad))
    surf_h = int(math.ceil(box_h + 2 * shadow_pad))

    surf = cairo.ImageSurface(cairo.FORMAT_ARGB32, surf_w, surf_h)
    ctx = cairo.Context(surf)

    bx = shadow_pad
    by = shadow_pad * 0.7
    radius = 14 * s

    # Soft ambient drop shadow
    for i, a in enumerate([0.16, 0.09, 0.04]):
        sp = (3 - i) * 2.5 * s
        rounded_rect(ctx, bx - sp * 0.2, by + sp * 0.5, box_w + sp * 0.4, box_h + sp * 0.4, radius + sp * 0.2)
        ctx.set_source_rgba(0, 0, 0, a)
        ctx.fill()

    # Smooth thin glassmorphic background (more translucent for stronger glass feel)
    bg_hex = "#0B0D18" if theme == "dark" else "#141622"
    rounded_rect(ctx, bx, by, box_w, box_h, radius)
    ctx.set_source_rgba(*hex_to_rgba(bg_hex, 0.52))
    ctx.fill_preserve()

    # Enhanced glass sheen + subtle bottom rim reflection
    sheen = cairo.LinearGradient(bx, by, bx, by + box_h)
    sheen.add_color_stop_rgba(0.0, 1.0, 1.0, 1.0, 0.19)
    sheen.add_color_stop_rgba(0.38, 1.0, 1.0, 1.0, 0.06)
    sheen.add_color_stop_rgba(0.78, 1.0, 1.0, 1.0, 0.01)
    sheen.add_color_stop_rgba(1.0, 1.0, 1.0, 1.0, 0.05)
    ctx.set_source(sheen)
    ctx.fill_preserve()

    # Crisp translucent glass border
    ctx.set_line_width(1.25 * s)
    ctx.set_source_rgba(1.0, 1.0, 1.0, 0.28)
    ctx.stroke()

    # Subtle inner top specular rim
    rounded_rect(ctx, bx + 1.25 * s, by + 1.25 * s, box_w - 2.5 * s, box_h - 2.5 * s, max(4.0, radius - 1.25 * s))
    rim = cairo.LinearGradient(bx, by, bx, by + box_h * 0.45)
    rim.add_color_stop_rgba(0.0, 1.0, 1.0, 1.0, 0.22)
    rim.add_color_stop_rgba(1.0, 1.0, 1.0, 1.0, 0.0)
    ctx.set_line_width(1.0 * s)
    ctx.set_source(rim)
    ctx.stroke()

    # Render crisp white text centered inside pill using the exact same layout width
    layout_draw = PangoCairo.create_layout(ctx)
    layout_draw.set_width(int(max_text_w * Pango.SCALE))
    layout_draw.set_alignment(Pango.Alignment.CENTER)
    layout_draw.set_wrap(Pango.WrapMode.WORD_CHAR)
    layout_draw.set_font_description(Pango.FontDescription(f"Plus Jakarta Sans ExtraBold {fs}px"))
    layout_draw.set_text(text.strip(), -1)

    tx = bx + pad_x - content_x
    ty = by + pad_y - logical_rect.y
    ctx.set_source_rgba(1.0, 1.0, 1.0, 1.0)
    ctx.move_to(tx, ty)
    PangoCairo.show_layout(ctx, layout_draw)

    out_w_1x = max(2, round(surf_w / ss))
    out_h_1x = max(2, round(surf_h / ss))
    buf = bytes(surf.get_data())
    img_2x = Image.frombuffer("RGBA", (surf_w, surf_h), buf, "raw", "BGRA", 0, 1)
    img_1x = img_2x.resize((out_w_1x, out_h_1x), Image.Resampling.LANCZOS)
    img_1x.save(str(out_path), format="PNG", optimize=True)
    return out_w_1x, out_h_1x


def main() -> int:
    if len(sys.argv) < 2:
        print("Usage: render_reference_captions.py <manifest.json>", file=sys.stderr)
        return 1
    manifest_path = Path(sys.argv[1])
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    width = int(manifest.get("width", 1080))
    scale_1x = width / 1080.0
    theme = "dark" if manifest.get("theme") == "dark" else "light"
    out_dir = Path(manifest["outDir"])
    out_dir.mkdir(parents=True, exist_ok=True)

    rendered = []
    for ev in manifest.get("events", []):
        eid = ev["id"]
        txt = str(ev.get("text") or "").strip()
        if not txt:
            continue
        out_png = out_dir / f"{eid}.png"
        pw, ph = render_caption_pill(txt, out_png, width, scale_1x, theme)
        rendered.append({"id": eid, "png": str(out_png), "w": pw, "h": ph})

    print(json.dumps({"ok": True, "rendered": rendered}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
