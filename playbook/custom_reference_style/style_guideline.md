# Reference Master Style — Tech-Edu Motion + Rounded Pill Captions Playbook

> **Source**: Reverse-engineered 1:1 from `video-reference-style/RERERENCE-MOTION + TEXT.mp4` (`1080×1920`, `30.0 fps`, `59.13s`, `12 shots`) using `rea-video` + OpenCV optical-flow, YuNet/Haar face-anchor, and K-Means color probes.

---

## 1. Canvas, Format & Zero Black Bars
- **Resolution**: `1080 × 1920` (`9:16` portrait), `30 fps`, `setsar=1`.
- **Rotation Guard**: Always probe `stream_side_data=rotation` + `stream_tags=rotate` via `ffprobe` and normalize to upright portrait with **zero black bars** (`border=0`, cover-crop if aspect differs).
- **Color Fidelity**: Preserve 100% natural skin tones and original camera exposure on talking-head segments (no heavy S-curve or teal-orange LUTs).

---

## 2. Motion & Camera Framing (Measured)
- **Talking-Head Face Anchor**:
  - Horizontal center: `cx = 46.5%–50.0%` (`0.50 * W`).
  - Vertical center: `cy = 43.0%` (`0.43 * H`, `~825 px` on `1920 px`), framing upper-body / waist-up so `Y = 0%–28%` remains clean negative space for floating badges/cards.
  - Median face size: `w ≈ 27.8%`, `h ≈ 15.6%`.
- **Camera Motion Curves**:
  - **Subtle Breathing Drift**: Continuous `1.02x → 1.07x` (`ease_in_out_sine`) during normal speech (`median flow = 1.47 px/frame`).
  - **Emphasis Push-In / Pull-Out**: Smooth `1.02x → 1.15x` (`ease_in_out_sine`, `0.35s–0.50s`, max `1.22x`) on key hook phrases and before/after UI slide takeovers.
- **Scene Transitions**:
  - Horizontal Slide (`0.20s–0.40s`, `cubic-bezier(0.22, 1, 0.36, 1)`).
  - Whip-Pan (`0.20s–0.30s`) into code-rendered UI/roadmap slides.
  - Clean Wipe (`0.85s–0.90s`) or crisp beat-synced hard cuts (`p90 flow = 7.63 px/frame`).

---

## 3. Text & Typography
### A. Spoken Captions (Rounded Dark Pill Box)
- **Font**: `Plus Jakarta Sans` ExtraBold (fallback `Inter` Bold).
- **Size**: `54–60 px` on `1080 × 1920` (`letter-spacing: -0.5 px`), **Pure White `#FFFFFF`**.
- **Container Pill**: Rounded dark pill box (`#14151E` at `88%` opacity in Light Mode; `#080A14` at `90%` opacity in Dark Mode), `border-radius: 14 px`, soft drop shadow (`rgba(0, 0, 0, 0.45)`), tight horizontal padding.
- **Line & Safe-Zone**: `1–2` short lines (`3–5` words max per cue), anchored at **`Y = 66%–74%`** (chest/torso zone — never overlapping mouth/chin).
- **Entrance Animation**: Snappy spring-pop (`scale 0.88 → 1.03 → 1.0` over `160 ms`, `fade 80 ms`).

### B. Top-Zone Floating Badges & Pills (`Y = 12%–26%`)
- **Typography**: Uppercase `Plus Jakarta Sans` ExtraBold (`40–48 px`), tight tracking.
- **Variants**:
  - **Acid Lime Pop Pill**: Background `#9CEE23`, text `#0F1123`, `border-radius: 999 px`.
  - **Electric Indigo Pill**: Background `#615ADC` (or soft `#A5A6F6`), text `#FFFFFF`, `border-radius: 999 px`.
  - **Floating Icon / Metric Cards**: Background `#FFFFFF` (Light) / `#181D3D` (Dark), `border-radius: 20 px`, subtle elevation shadow.

### C. Slide Headlines
- **Typography**: Uppercase `Plus Jakarta Sans` ExtraBold (`58–66 px`), `#18153F` (Light) / `#F4F5FC` (Dark), centered at `Y = 8%–14%`.

---

## 4. Smooth Animation & Timing
- **Visual Beat Cadence**: `1.5s–2.5s` per visual cue / badge / card reveal; `~5.0s` average shot length with `1.5s–2.0s` rapid B-roll or UI cutaways.
- **Easing**:
  - `cubic-bezier(0.22, 1, 0.36, 1)` for UI card pop-ins, badge bounces, and slide transitions.
  - `ease_in_out_sine` (`0.5 * (1 - cos(pi * t))`) for camera zoom & breathing.
- **Stagger**: `0.35s–0.55s` sequential stagger between numbered list/roadmap items (`01 → 02 → 03`).

---

## 5. Color & Palette (Light & Dark Themes)
| Token | Light Mode (Reference 1:1) | Dark Mode (Cobalt-Midnight) |
|---|---|---|
| `canvas_bg` | `#F4F3FC` (Cool Lavender-Mist) | `#0A1133` (Deep Cobalt-Midnight) |
| `surface_card` | `#FFFFFF` | `#181D3D` |
| `card_border` | `#EAEBFD` | `#314890` |
| `text_primary` | `#18153F` (Deep Midnight Indigo) | `#F4F5FC` (Off-White) |
| `text_secondary` | `#64748B` | `#94A3B8` |
| `accent_primary` | `#615ADC` (Electric Indigo) | `#615ADC` (Electric Indigo) |
| `highlight_pop` | `#9CEE23` (Acid Lime, ink `#0F1123`) | `#9CEE23` (Acid Lime, ink `#0F1123`) |
| `alert_accent` | `#EF4444` (Coral Red) | `#EF4444` (Coral Red) |
| `caption_pill_bg` | `#14151E` (`alpha 0.88`) | `#080A14` (`alpha 0.90`) |
| `caption_text` | `#FFFFFF` | `#FFFFFF` |

---

## 6. Layout & Composition
1. **Zone 1 — Top Negative Space (`Y = 0%–30%`)**: Reserved for floating Acid Lime / Indigo HUD pills (`Y = 12%–26%`), icon badges, and mini-metric cards.
2. **Zone 2 — Subject / Speaker (`Y = 28%–66%`)**: Face centered at `Y = 43%`, shoulders and hand gestures unobstructed.
3. **Zone 3 — Spoken Caption Pill (`Y = 66%–74%`)**: Rounded dark-pill captions centered horizontally, `1–2` short lines.
4. **Zone 4 — UI / Card Takeover Panels**: Clean `#F4F3FC` (Light) or `#0A1133` (Dark) top split or full-card overlay with uppercase headline + stacked rounded cards (`#FFFFFF` / `#181D3D`) + `#615ADC` / `#9CEE23` active state highlights.
