# STYLE_GUIDELINE.md — Final Production Blueprint (`output_edited_v3.mp4`)

Dokumen ini merangkum seluruh parameter teknis, rumus kurva animasi, koordinat tata letak, kode warna hex, dan konfigurasi FFmpeg/Python yang diekstrak secara eksak dari hasil edit final **`output_edited_v3.mp4`** (9:16 Vertical Short-Form Video — *Minimalist Apple / Clean OS Split-Demo* + *Teal & Orange Creator Look*).

## 1. Video & Export Specifications

| Parameter | Spesifikasi Final (`output_edited_v3.mp4`) | Perintah / Flag FFmpeg |
|---|---|---|
| **Resolusi Master** | `1080 × 1920 px` (FHD Vertical) | `-s 1080x1920` |
| **Aspek Rasio** | `9:16` (`0.5625`) | Portrait native |
| **Frame Rate** | `30.000 fps` (Constant Frame Rate / CFR) | `-r 30` |
| **Durasi Final** | `19.10 s` (`573 frames`) | Dipangkas dari `21.66 s` mentah |
| **Video Codec** | H.264 / AVC (`libx264`) | `-c:v libx264 -preset fast -crf 18` |
| **Pixel Format** | `yuv420p` (8-bit, kompatibilitas penuh mobile/web) | `-pix_fmt yuv420p` |
| **Color Space** | ITU-R BT.709 (Rec.709) | `-color_primaries bt709 -color_trc bt709 -colorspace bt709` |
| **Video Bitrate (Aktual)** | `~20.8 Mbps` (CRF 18) | `-movflags +faststart` |
| **Audio Codec & Format** | AAC-LC, `192 kbps`, `48000 Hz`, Stereo (2 ch) | `-c:a aac -b:a 192k -ar 48000` |

## 2. Pacing & Silence Removal Rules

Pemotongan jeda (*jump cuts*) menjaga ritme bicara tetap padat (~2,3 kata/detik) tanpa memotong ujung suku kata atau menimbulkan bunyi klik pada sambungan.

| Parameter | Nilai Eksak | Keterangan Teknis |
|---|---|---|
| **Jendela Analisis Audio** | `50 ms` RMS sliding window | Diekstrak dari PCM 16-bit `48 kHz` mono-mix |
| **Noise Floor Ruangan** | `-30 dB` s.d. `-33 dB` | Median level bicara aktif: `-26.5 dB` |
| **Silence Threshold** | `-32.0 dB` (batas jeda hening utama) | Jeda napas/hening di bawah ambang batas dipangkas |
| **Durasi Jeda Minimum Dipotong** | `>= 0.25 s` | Menghilangkan jeda mati di awal (`0.00–0.18 s`), antar-kalimat (`0.22–0.65 s`), dan ekor (`> 21.15 s`) |
| **Buffer Padding Awal/Akhir** | `100 – 150 ms` alami pada ujung kata | Menjaga konsonan akhir & tarikan napas singkat tetap natural |
| **Audio Seam Crossfade** | `20 ms` (`960 samples` @ `48 kHz`) | Linear fade-out/fade-in pada setiap titik sambungan klip agar bebas *audio pop/click* |

## 3. Camera Framing & Ultra-Smooth Zoom Specs

Seluruh transisi zoom menggunakan kurva interpolasi halus (*buttery smooth*) tanpa hentakan mendadak dan bebas getaran piksel (*zero jitter*).

### 3.1 Anchor & Framing Coordinates (`1080 × 1920`)

| Mode Tampilan | Face Anchor Sumber `(FACE_CX, FACE_CY)` | Target Pusat Wajah di Kanvas `(target_cx, target_cy)` | Skala Efektif |
|---|---|---|---|
| **Full-Screen Talking Head** (`split_p = 0`) | `(553.0, 820.0)` px (median deteksi Haar Cascade) | `(540.0, 844.8)` px (`50% W`, `44% H`) | `1.00x` s.d. `1.24x` |
| **Split-Demo Mode** (`split_p = 1`) | `(553.0, 820.0)` px | `(540.0, 1265.0)` px (`50% W`, `65.89% H`) | `zoom * (1.0 - 0.10 * split_p)` |

### 3.2 Rentang Skala & Durasi Transisi

| Jenis Gerakan | Rentang Skala | Durasi Transisi | Fungsi |
|---|---|---|---|
| **Default / Wide** | `100% – 103%` (`1.00x – 1.03x`) | — | Pembuka hook & jeda bernapas |
| **Subtle Breathing Drift** | `+4% – +6%` (`1.03x → 1.07x`) | `2.35 s – 3.70 s` | Menjaga kamera terasa hidup di dalam segmen panjang |
| **Smooth Push-In / Pull-Out** | `102% ↔ 115%` / `102% → 119%` | `0.50 s – 0.55 s` (`15–17 frames`) | Penekanan kalimat & transisi keluar-masuk Split Demo |
| **Closing Push (Outro)** | `119% → 124%` (`1.19x – 1.24x`) | `2.85 s` | Penutup yang fokus ke wajah pembicara |

### 3.3 Rumus Kurva Interpolasi & Metode Anti-Jitter

- **Kurva Zoom (Sinusoidal Ease-In-Out):**
  ```python
  def ease_in_out_sine(t: float) -> float:
      t = max(0.0, min(1.0, t))
      return 0.5 * (1.0 - math.cos(math.pi * t))
  ```
- **Kurva Transisi Panel Split-Demo (Cubic Ease-In-Out, `0.42 s`):**
  ```python
  def ease_in_out_cubic(t: float) -> float:
      t = max(0.0, min(1.0, t))
      return 4.0 * t**3 if t < 0.5 else 1.0 - ((-2.0 * t + 2.0)**3) / 2.0
  ```
- **Metode Anti-Jitter (Sub-Pixel Affine Warp):**
  Menghindari *integer rounding* pada `crop[y1:y2, x1:x2]` dengan memakai matriks transformasi `float64` sub-pixel melalui `cv2.warpAffine` dan filter resampling `INTER_LANCZOS4`:
  ```python
  M = np.array([
      [effective_zoom, 0.0, target_cx - effective_zoom * FACE_CX],
      [0.0, effective_zoom, target_cy - effective_zoom * FACE_CY],
  ], dtype=np.float64)
  frame = cv2.warpAffine(frame, M, (1080, 1920), flags=cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REPLICATE)
  ```

## 4. Minimalist Split-Demo B-Roll Architecture

Menggabungkan tata letak *Split Demo* dengan estetika minimalis bergaya *Apple / Clean OS*: maksimal **1 elemen fokus utama** per segmen, ruang kosong (*negative space*) dominan, tanpa tumpukan kartu atau badge warna-warni.

### 4.1 Proporsi Layar & Garis Pemisah

| Zona Layar | Koordinat Vertikal | Dimensi & Proporsi | Keterangan |
|---|---|---|---|
| **Panel B-Roll (Atas)** | `Y = 0` s.d. `840 px` | `1080 × 840 px` (`43.75%` tinggi) | Muncul hanya pada momen penjelasan kunci (`1.25–4.65 s` & `7.20–11.40 s`) |
| **Seam Divider (Pemisah)** | `Y = 840 px` | `2 px` garis `#EBEBEB` + `8 px` *drop shadow* lembut (`alpha 0.30 → 0.00`) | Transisi geser vertikal dari atas memakai `ease_in_out_cubic` (`0.42 s`) |
| **Panel Pembicara (Bawah)** | `Y = 840` s.d. `1920 px` | `1080 × 1080 px` (`56.25%` tinggi) | Wajah pembicara di `Y = 940..1490 px`, area subtitle bersih di `Y = 1525..1700 px` |

### 4.2 Palet Warna & Aturan Desain Panel B-Roll

| Elemen | Varian Terang (Split Demo #1) | Varian Gelap (Split Demo #2) | Spesifikasi |
|---|---|---|---|
| **Latar Belakang** | `#F7F6F2` (Warm Off-White) | `#101218` (Matte Dark Slate) | Polos tanpa tekstur/grid ramai |
| **Header & Hairline Rule** | `#E0DED7` (`2 px`), teks `#8A8E98` | `#262A36` (`2 px`), teks `#828A9C` | Garis di `Y = 145 px`, margin kiri/kanan `120 px` (`11.1%`) |
| **Elemen Fokus Utama** | Ikon vektor garis tipis (`6 px` `#181A20`, coretan `#D96538`) → angka `Rp 0` (`Inter ExtraBold 152 px` `#12141A`) | 1 baris terminal `> auto_caption --local ✓` (`DejaVuSansMono 34 px` `#F4F6FA`) dalam kontainer `#161922`, border `2 px` `#343A4A` (`radius 22 px`) | Maksimal **1 fokus visual** per momen |
| **Aksen & Sub-Label** | Sub-label `#525866` / `#6B7280` (`30 px`) | Garis progress tipis `3 px` `#FC9301`, sub-label `#788092` (`26 px`) | Tanpa warna neon/badge berlebih |
| **Animasi Elemen** | `ease_out_cubic` (`0.42–0.45 s`), fade-in `0 → 1` + *micro-slide* vertikal `+16 px → 0 px` | `ease_out_cubic` (`0.45 s`), fade-in `0 → 1` + *micro-slide* `+14 px → 0 px`, efek ketik `20 char/s` | Tenang, tanpa pantulan (*zero overshoot*) |

## 5. Subtitle & Kinetic Typography (Konsisten di Semua Segmen)

Gaya, animasi, dan penempatan subtitle 100% seragam antara mode *full-screen* dan *split-screen* — tanpa kotak *background*, tanpa *pill*, dan tanpa *outline* hitam tebal.

| Parameter | Nilai Eksak |
|---|---|
| **Font Baris Sekunder** | `Inter-Medium.otf` (Weight `500`), ukuran `46 px`, warna `#FFFFFF` (`opacity 93%` / `alpha 238`) |
| **Font Kata Kunci (Primary)** | `Inter-ExtraBold.otf` (Weight `800`), ukuran `82 px`, warna `#FFFFFF` (`opacity 100%` / `alpha 255`) |
| **Jarak Antar-Baris** | `16 px` di bawah tinggi bounding-box baris sekunder, rata tengah horizontal (`X = 540 px`) |
| **Drop Shadow** | Warna `#000000`, `opacity 80%` (`alpha 205`), offset `(0, +6 px)` baris sekunder & `(0, +8 px)` kata kunci, Gaussian Blur `radius = 14 px` |
| **Posisi Vertikal (Terkunci di Bawah)** | Full-screen: `base_y = 1420 px` (`73.96% H`); Split-Demo: `base_y = 1525 px` (`79.43% H`) — diinterpolasi mulus mengikuti `split_p` |
| **Animasi Kemunculan (V1 Final)** | Kurva `power4.out` (`1 - (1 - t)^4`) selama `0.27 s` (`8 frames @ 30fps`): geser vertikal `+40 px → 0 px` + opacity linear `min(1.0, t * 2.4)` |
| **Ghost Watermark (Opsional Full-Screen)** | `Inter-Black.otf` (`165 px`), `#FFFFFF` (`opacity 7.8%` / `alpha 20`), hanya aktif saat `split_p < 0.2` |
| **Elemen Outro Pill** | Dihapus sepenuhnya (penutup bersih hanya menampilkan subtitle akhir) |

## 6. Color Grading & Visual Tone

Profil visual mengacu pada *Teal & Orange Corporate Creator Look* dengan kontras tinggi, vignette lembut, dan tekstur *35mm film grain* tipis.

| Tahap Grading | Parameter Eksak (Python/NumPy) | Padanan Filter FFmpeg |
|---|---|---|
| **S-Curve Contrast & Brightness** | `s(x) = clip((x + 0.060 * sin(2πx - π) - 0.5) * 1.09 + 0.5 - 0.012, 0, 1)` | `eq=contrast=1.09:brightness=-0.012:saturation=1.07:gamma=1.0` |
| **Shadow Split-Tone (Obsidian Navy)** | `luma < 0.42`, bobot `sh = ((0.42 - luma)/0.42)^1.4` → `R -0.030, G -0.012, B +0.042` (arah `#020719`) | `colorbalance=rs=-0.030:gs=-0.012:bs=0.042` |
| **Highlight Split-Tone (Warm Amber)** | `luma > 0.35`, bobot `hi = ((luma - 0.35)/0.65)^1.1` → `R +0.045, G +0.015, B -0.032` (arah `#FC9301`) | `colorbalance=rh=0.045:gh=0.015:bh=-0.032` |
| **Saturation** | `1.07x` terhadap luminansi Rec.709 (`0.299R + 0.587G + 0.114B`) | Termasuk pada filter `eq` di atas |
| **Radial Vignette + Bottom Gradient** | Radial falloff `r = 0.65 → 1.40` (maks `36%` gelap) + gradien bawah sinusoidal `Y = 1300..1820 px` (maks `28%` gelap agar subtitle putih selalu kontras), total dibatasi maks `55%` | `vignette=PI/4` + overlay gradien bawah |
| **35mm Film Grain** | Gaussian noise monokrom `σ = 0.014` (`~5%` tekstur), dirender di `540×960` lalu di-upscale linear ke `1080×1920` | `noise=alls=4:allf=t+u` |
| **Light Leak Transition Seam** | Di `t = 11.22 s`, durasi `0.34 s` (`10 frames`), *screen blend* radial flare `#FC9301 → #FF7700 → #FFF0DD`, intensitas puncak `85%` (`sin(πt)^1.35`) | Blend mode `screen` |

## 7. Audio Mixing & SFX Rules

### 7.1 Rantai Pemrosesan Vokal (*Voice Mastering*)

| Tahap DSP | Parameter Eksak | Tujuan |
|---|---|---|
| **High-Pass Filter (HPF)** | 2nd-order Butterworth `80 Hz` | Menghilangkan *rumble* frekuensi rendah & getaran ruangan |
| **Speech Presence EQ** | Band-pass `2200 – 4800 Hz`, boost `+22%` linear (`~+1.7 dB`) | Memperjelas artikulasi konsonan vokal |
| **Dynamics Compression** | Soft-knee, threshold `0.22` (`-13.1 dBFS`), rasio `3.2:1`, smoothing `10 ms` | Menjaga dinamika suara tetap rapat (`LRA ~3–4 LU`) |
| **Loudness Normalization** | Target `-16.0 LUFS` (hasil terukur: **`-16.6 LUFS`** K-weighted) | Standar loudness platform Reels/TikTok/Shorts |
| **True-Peak Limiter** | Soft-clip `tanh` pada batas **`-1.2 dBTP`** (`0.871` linear) | Mencegah distorsi *inter-sample clipping* saat konversi AAC |

### 7.2 Penempatan SFX & Aturan BGM Auto-Ducking

| Tipe Audio | Spesifikasi & Penempatan Eksak | Level Relatif |
|---|---|---|
| **Whoosh Transisi (`0.38 s`)** | Low-pass noise `1800 Hz` + sub-sine drop `135 Hz → 42 Hz`; dipasang `-0.05 s` sebelum Split Demo #1 (`1.20 s`), Split Demo #2 (`7.15 s`), dan Light Leak (`11.18 s`) | Gain `0.40 – 0.52` (~`-12 dB` di bawah puncak vokal) |
| **UI Pop (`0.12 s`)** | Pitch-sweep sine `420 Hz` naik cepat; dipasang pada pergantian angka fokus **`Rp 0`** (`3.25 s`) | Gain `0.35` (~`-14 dB` di bawah puncak vokal) |
| **BGM Auto-Ducking (Opsional)** | Jika BGM ditambahkan: gunakan *sidechain compression* dari track vokal (`ratio 6:1`, `attack 40 ms`, `release 250 ms`) untuk menurunkan BGM sebesar **`-14 dB` s.d. `-18 dB`** saat pembicara berbicara | Target bed BGM aktif: `-30` s.d. `-34 LUFS` |
