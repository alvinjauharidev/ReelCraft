# Motion Graphic Default Playbook (`motion_graphics/default`)

Mengacu pada `Style Guideline/clean_talkinghead_style_guideline.md` & `Style Guideline/clean+variation_talkinghead_style_guideline.md.md` (tanpa Color Grading & tanpa Dual-Line Typography), serta mendukung **Motion Graphic Theme** (`Light Mode` / `Dark Mode`).

## 1. Estetika Clean Minimalist & Warna Original
- **100% Warna Original Video**: DILARANG menerapkan color grading (S-Curve, Teal & Orange split-tone, vignette gelap, atau film grain) agar warna kulit dan pencahayaan asli video tetap natural dan proses render cepat.
- **Ringkasan Visual Bersih (2–4 Kata)**: Panel Split-Demo menampilkan metrik/angka besar (`"100%"`, `"Rp 0"`, `"30 FPS"`) dengan sub-label 2–4 kata (`"Diedit Full oleh AI"`), atau perintah terminal bersih (`"> ai_video_edit --auto ✓"`).
- **Kanvas Eksak & Tanpa Black Bars**: Kanvas portrait **WAJIB** `1080×1920` (`9:16`, `30fps`, `setsar=1`) dengan deteksi rotasi `ffprobe` (`stream_side_data=rotation` + `stream_tags=rotate`).

## 2. Arsitektur Split-Demo & Safe-Zone (`1080 × 1920`)
- **Panel B-Roll Atas (`Y = 0` s.d. `840 px`, `43.75%`)**:
  - `Light Mode` (`split-demo-light`): `#F5F9FC → #E6EEF8` / `#F7F6F2` Warm Off-White, hairline rule `Y=145px` (`#E0DED7`), `Inter ExtraBold` highlight `#0F172A`, sub-label `#475569`, aksen `#2563EB`.
  - `Dark Mode` (`split-demo-dark`): `#0B0E14` / `#101218` Matte Dark Slate, terminal `#131722` (`DejaVu Sans Mono`), progress bar `#FC9301` / `#2BAA55` terklip di dalam panel atas, aksen `#38BDF8`.
  - **Seam Divider**: Garis `2 px #EBEBEB` + `8 px` soft drop shadow, transisi vertikal `ease_in_out_cubic` (`0.42s`).
- **Panel Pembicara Bawah (`Y = 840` s.d. `1920 px`, `56.25%`)**:
  - Wajah hingga bahu berada utuh di panel bawah (`Y = 940..1490 px`).

## 3. Ultra-Smooth Camera Framing & Dynamic Zoom
- **Face Anchor Repositioning**:
  - Full-Screen (`split_p = 0`): `target_cy = 0.44 * H` (`844.8 px`).
  - Split-Demo (`split_p = 1`): `target_cy = 0.71 * H` (`1363.2 px`), skala efektif `effective_zoom = current_zoom * (1.0 - 0.12 * split_p)`.
- **Dynamic Zoom (`ease_in_out_sine`)**:
  - *Subtle Breathing Drift* kontinu `1.02x → 1.07x` di segmen bicara normal.
  - *Smooth Push-In / Pull-Out* `1.02x → 1.15x` (`0.50s`) pada penekanan & transisi Split-Demo, maks `1.24x`.
