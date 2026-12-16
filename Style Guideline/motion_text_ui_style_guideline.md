# STYLE_GUIDELINE.md — Final Production Blueprint (`motion teks rerefence.mp4`)

Dokumen ini merangkum seluruh parameter teknis, arsitektur adegan, kode warna hex hasil sampling piksel, koordinat tata letak, rumus kurva animasi, sistem tipografi kinetik, komponen UI *dark glassmorphism*, serta konfigurasi FFmpeg/CSS/Python yang diekstrak secara eksak dari video referensi **`motion teks rerefence.mp4`** (9:16 Vertical Short-Form Video — *Hybrid Talking-Head + Blur-In Kinetic Typography + Dark Glassmorphic SaaS/UI Motion Graphics + 3D Voxel/Pixel-Art B-Roll*).

---

## 1. Video & Export Specifications

| Parameter | Spesifikasi Video Referensi (`motion teks rerefence.mp4`) | Rekomendasi Master Export (FFmpeg) |
|---|---|---|
| **Resolusi Master** | `1080 × 1920 px` (FHD Vertical) | `-s 1080x1920` |
| **Aspek Rasio** | `9:16` (`0.5625`) | Portrait native |
| **Frame Rate** | `30.000 fps` (Constant Frame Rate / CFR) | `-r 30` |
| **Durasi Total** | `80.033 s` (`2401 frames`) | Rata-rata ritme potong visual `1.5 – 4.0 s` |
| **Video Codec** | VP9 (`vp09`, Profile 0) | `-c:v libx264 -preset fast -crf 18` (untuk kompatibilitas penuh Reels/TikTok/Shorts) |
| **Pixel Format** | `yuv420p` (8-bit, TV range) | `-pix_fmt yuv420p` |
| **Color Space** | `bt470bg` (sumber terkompresi) | `-color_primaries bt709 -color_trc bt709 -colorspace bt709` |
| **Bitrate Video** | `~586 kbps` (kompresi VP9 agresif, ukuran file `5.86 MB`) | `12 – 20 Mbps` (CRF 18 + `-movflags +faststart`) |
| **Audio Stream** | *Tidak terdapat track audio pada file referensi (`nb_streams: 1`)* | `-c:a aac -b:a 192k -ar 48000 -ac 2` (lihat Bagian 8) |

---

## 2. Scene Architecture & Pacing Rules

Gaya editing ini membangun retensi tinggi dengan memadukan **5 mode visual berbeda** secara bergantian dan tidak pernah membiarkan satu tampilan statis bertahan lebih dari ~3–4 detik tanpa perubahan fokus, teks, atau mikro-animasi.

### 2.1 Peta Kronologis Adegan Referensi (`00:00 – 01:20`)

| Segmen | Timestamp | Durasi | Mode Visual | Isi & Pergerakan Utama | Transisi Masuk |
|---|---|---|---|---|---|
| **01** | `00:00.00 – 00:02.17` | `2.17 s` | **Talking Head** | Hook pembuka + subtitle 2 tingkat (*"Bagi yang belum tau / apa itu skill?"*) | Cut langsung |
| **02** | `00:02.20 – 00:02.97` | `0.77 s` | **Light Kinetic Text** | Pattern-interrupt latar terang, teks tunggal `"sederhananya..."` | Hard-flash `2 frames` (`0.067 s`) |
| **03** | `00:03.00 – 00:08.90` | `5.90 s` | **3D Pixel/Voxel B-Roll** | Buku terbuka di bawah lampu sorot, halaman melayang → buku menutup + subtitle 2 tingkat | Hard-flash `2 frames` (`0.067 s`) |
| **04** | `00:08.90 – 00:10.80` | `1.90 s` | **Talking Head + UI Overlay** | Carousel vertikal pilihan skill melayang di depan pembicara, kursor mengklik item aktif | Cut / fade cepat (`4 frames`) |
| **05** | `00:10.80 – 00:14.90` | `4.10 s` | **Dark Glass UI** | Jendela preview `SKILL.md` (`00:11–00:12`) → kotak prompt `/flat-2d-mascot-explainer` diketik + klik tombol kirim oranye (`00:13–00:14`) | Cross-scale (`6 frames`) |
| **06** | `00:14.90 – 00:18.90` | `4.00 s` | **3D Pixel/Voxel B-Roll** | Meja kerja dual-monitor gelap + teks kinetik blur-in + ikon Claude muncul pop-in | Cut gelap |
| **07** | `00:18.90 – 00:20.80` | `1.90 s` | **Dark Glass UI** | Ikon proses melayang (lampu ide, skrip, gambar, pencarian) + ikon pixel maskot + teks bawah | Dissolve gelap |
| **08** | `00:20.80 – 00:25.80` | `5.00 s` | **Dark Glass UI** | Kartu 3 langkah vertikal (*Persiapan → Revisi berulang → Hasil pas*) + kartu revisi menumpuk (`×2 → ×8`) → video player selesai | Slide-up + stagger |
| **09** | `00:25.80 – 00:28.73` | `2.93 s` | **Dark Glass UI** | Jendela Finder penuh folder biru → zoom & kursor mengklik 1 folder pusat | Pan & zoom-out |
| **10** | `00:28.73 – 00:30.53` | `1.80 s` | **Light ↔ Dark Morph** | Kartu `SKILL.md` di kanvas terang (`28.80–30.13 s`) lalu bermorfosis ke mode gelap + badge `+ skill` menyala | Theme inversion morph `8–10 frames` (`0.27–0.33 s`) |
| **11** | `00:30.53 – 00:34.80` | `4.27 s` | **3D Pixel/Voxel B-Roll** | Karakter voxel di depan monitor + ikon YouTube & timeline melayang + subtitle bawah | Cut gelap |
| **12** | `00:34.80 – 00:39.90` | `5.10 s` | **Dark Glass UI** | Screen-demo upload `.skill` (zoom in ke dropzone) → kartu pengaturan interaktif (*Warna / Durasi / Rasio*) | Zoom-in smooth |
| **13** | `00:39.90 – 00:43.63` | `3.73 s` | **Talking Head** | Pertanyaan transisi + subtitle 2 tingkat dengan kata kunci bergradien (*"seperti biasa?"*) | Cut langsung |
| **14** | `00:43.67 – 00:50.87` | `7.20 s` | **Light Kinetic Text** | Scroll-picker 5 baris (`"Nggak masalah."` aktif) → rangkaian frasa blur-in kata-demi-kata dengan aksen gradien | Hard-flash `2 frames` (`0.067 s`) |
| **15** | `00:50.90 – 00:53.33` | `2.43 s` | **Dark Glass UI** | Jendela prompt biasa `"Let's noodle"` + pil file `final_v1.mp4`, `final_v2.mp4`, `final_v3.mp4` melayang blur | Flash gelap `2 frames` |
| **16** | `00:53.37 – 00:56.80` | `3.43 s` | **Talking Head + HUD** | Pembicara + overlay stopwatch digital cyan neon berputar cepat (`00:24:45 → 06:02:42`) | Cut langsung |
| **17** | `00:56.80 – 01:02.90` | `6.10 s` | **Dark Glass UI** | Progress bar Token (`29%` biru → `100%` merah menyala) → grid 5 video preview + coretan silang merah (`×`) pada 4 video gagal | Cut / scale |
| **18** | `01:02.90 – 01:12.80` | `9.90 s` | **Dark Glass UI** | Perbandingan prompt panjang vs. slash command singkat + balasan step-by-step → grid 3×3 mockup Reels muncul bertahap | Cross-zoom |
| **19** | `01:12.80 – 01:19.99` | `7.20 s` | **Dark CTA Sequence** | Hero text `"Yang mau dapet Template Skill-nya"` → `"Komen SKILL"` (UI komentar) → kartu DM gagal (`×` merah) → kartu profil `Sector Ngedit` + klik tombol `Link di bio` | Depth-of-field blur-out → pop-in |

### 2.2 Aturan Ritme & Transisi

| Jenis Transisi | Durasi Eksak | Mekanisme Teknis | Kapan Digunakan |
|---|---|---|---|
| **Hard-Flash Cut (Dark ↔ Light)** | `2 frames` (`0.067 s` @ `30 fps`) | Cross-dissolve ultra-cepat 2 frame antara luma `~44` dan `~240` | Saat berpindah antara Talking Head / Dark UI ke Light Kinetic Text untuk efek *pattern interrupt* tajam |
| **Theme Inversion Morph** | `8 – 10 frames` (`0.27 – 0.33 s`) | Interpolasi warna latar terang → gelap bersamaan dengan aktivasi *outer glow* objek utama | Momen transformasi konsep penting (mis. kartu `SKILL.md` di `28.80 s` & `30.13 s`) |
| **Depth-of-Field Blur Transition** | `6 – 8 frames` (`0.20 – 0.27 s`) | Gaussian blur naik `0 px → 24 px` + opacity turun `1 → 0`, lalu adegan baru masuk `24 px → 0 px` | Pergantian antar-kartu UI besar dan sekuens CTA penutup (`01:13 – 01:18`) |
| **Micro-Beat Cadence** | `0.8 – 2.2 s` per aksi | Setiap kalimat memicu minimal 1 perubahan state (centang hijau, klik kursor, angka naik, atau highlight kata) | Seluruh segmen Dark Glass UI |

---

## 3. Camera Framing & Talking-Head Visual Specs

Segmen *talking head* berfungsi sebagai jangkar personalitas yang tenang dan terfokus, dengan framing stabil dan pencahayaan *low-key* agar menyatu mulus dengan adegan UI gelap.

### 3.1 Anchor & Framing Coordinates (`1080 × 1920`)

| Parameter Framing | Nilai Terukur Eksak | Keterangan Teknis |
|---|---|---|
| **Pusat Wajah `(FACE_CX, FACE_CY)`** | `(525.0 – 540.0, 815.0 – 834.0) px` | `~50.0% W`, `42.5% – 43.5% H` (sedikit di atas garis tengah vertikal) |
| **Ukuran Bounding Box Wajah** | `383 – 406 px` (`~36.6%` lebar kanvas) | Medium close-up konsisten di seluruh segmen (`00:00`, `00:40`, `00:53`) |
| **Posisi Mikrofon** | Tengah-bawah (`X ≈ 540 px`, `Y ≈ 1040 – 1520 px`) | Mikrofon dinamis dengan boom arm diagonal dari kiri-bawah |
| **Zona Subtitle Talking Head** | `Y = 1100 – 1365 px` (`57.3% – 71.1% H`) | Melayang tepat di area mikrofon/dada, bersih dari wajah |
| **Zona HUD / Overlay Tengah** | `Y = 600 – 1380 px` (Carousel) / `Y = 1260 – 1480 px` (Timer) | Overlay transparan gelap tetap mempertahankan siluet pembicara di belakang |

### 3.2 Palet & Pencahayaan Studio Talking Head

| Elemen | Kode Hex Terukur | Karakter Visual |
|---|---|---|
| **Dinding Latar (Charcoal Slate)** | `#3B4144` | Matte abu-abu gelap agak kebiruan/teal, kontras lembut terhadap kulit |
| **Tirai / Shadow Gelap** | `#110913` | Jatuh ke gelap pekat di sisi kiri untuk kedalaman |
| **Hoodie / Pakaian Pembicara** | `#0B070B` | Hitam pekat agar teks putih dan HUD overlay di dada selalu terbaca 100% |
| **Key Light Wajah** | Soft front-top key light (~`4800K–5200K`) | Natural, tidak *overexposed*, mempertahankan detail bayangan lembut |

### 3.3 Rumus Anti-Jitter & Subtle Breathing Zoom (Opsional Reproduksi)

Jika ingin menambahkan *micro-zoom* halus saat penekanan kalimat tanpa getaran piksel:

```python
import math, cv2, numpy as np

def ease_in_out_sine(t: float) -> float:
    t = max(0.0, min(1.0, t))
    return 0.5 * (1.0 - math.cos(math.pi * t))

def apply_subpixel_zoom(frame, zoom: float, face_cx=532.0, face_cy=822.0, target_cx=540.0, target_cy=825.0):
    M = np.array([
        [zoom, 0.0, target_cx - zoom * face_cx],
        [0.0, zoom, target_cy - zoom * face_cy],
    ], dtype=np.float64)
    return cv2.warpAffine(frame, M, (1080, 1920), flags=cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REPLICATE)
```

---

## 4. Dual-Canvas Background & Ambient Glow Architecture

Ciri khas paling ikonik dari video ini adalah **sistem kanvas ganda (*Dark Obsidian* + *Light Pastel Mesh*)** dengan bola cahaya radial (*ambient glow orbs*) yang sangat lembut dan konsisten di sudut berlawanan.

### 4.1 Dark Ambient Canvas (Mode Utama UI & CTA)

| Layer | Warna Hex Eksak | Posisi Pusat `(X, Y)` | Radius & Opasitas |
|---|---|---|---|
| **Base Canvas** | `#010003` (Pure Obsidian Black) | Full `1080 × 1920 px` | `100%` solid |
| **Ambient Orb #1 (Top-Right Violet)** | `#2B1C4D` → transparan `#010003` | `(880, 220) px` (`81% W`, `11.5% H`) | Radius `~580 px`, soft radial falloff |
| **Ambient Orb #2 (Bottom-Left Cyan)** | `#0A3047` → transparan `#010003` | `(160, 1680) px` (`15% W`, `87.5% H`) | Radius `~560 px`, soft radial falloff |

```css
.canvas-dark {
  width: 1080px;
  height: 1920px;
  background-color: #010003;
  background-image:
    radial-gradient(circle 580px at 82% 12%, rgba(88, 52, 168, 0.42) 0%, rgba(43, 28, 77, 0.18) 45%, transparent 75%),
    radial-gradient(circle 560px at 14% 88%, rgba(16, 108, 152, 0.38) 0%, rgba(10, 48, 71, 0.15) 45%, transparent 75%);
}
```

### 4.2 Light Kinetic Canvas (Mode Pattern-Interrupt)

| Layer | Warna Hex Eksak | Posisi Pusat `(X, Y)` | Fungsi |
|---|---|---|---|
| **Base Canvas** | `#F8FAFF` / `#F4F6FD` | Full `1080 × 1920 px` | Latar putih bersih modern (bukan putih kuning hangat) |
| **Pastel Orb #1 (Top-Left Sky)** | `#E6EDFE` | `(220, 450) px` (`20% W`, `23% H`) | Memberi dimensi dingin halus di sisi kiri |
| **Pastel Orb #2 (Top-Right Lavender)** | `#F0EAFD` | `(880, 560) px` (`81% W`, `29% H`) | Keseimbangan warna ungu lembut yang selaras dengan mode gelap |
| **Pastel Orb #3 (Bottom-Right Ice)** | `#F1F6FE` | `(840, 1620) px` (`78% W`, `84% H`) | Menjaga kanvas terasa organik dan tidak datar |

```css
.canvas-light {
  width: 1080px;
  height: 1920px;
  background-color: #F8FAFF;
  background-image:
    radial-gradient(circle 520px at 20% 24%, #E6EDFE 0%, transparent 70%),
    radial-gradient(circle 540px at 84% 30%, #F0EAFD 0%, transparent 70%),
    radial-gradient(circle 500px at 80% 85%, #F1F6FE 0%, transparent 70%);
}
```

---

## 5. Dark Glassmorphic UI & Motion Graphics Component System

Seluruh elemen *motion graphics* bergaya antarmuka SaaS/macOS gelap modern dengan tepi membulat besar, garis border halus (*hairline*), dan fokus visual yang sangat bersih.

### 5.1 Geometri & Styling Kartu Standar

| Parameter Komponen | Spesifikasi Eksak | Catatan Implementasi |
|---|---|---|
| **Lebar Kartu Full-Width** | `960 px` (`margin-x: 60 px` / `5.5% W`) | Dipakai pada Steps Card, Prompt Box, Token Bar, Settings Picker |
| **Lebar Kartu Fokus Tengah (CTA / Modal)** | `879 px` (`margin-x: 100 px`) | Dipakai pada CTA Card `Sector Ngedit` (`879 × 999 px`, `Y = 500..1499`) & Comment Card |
| **Surface Fill (Opaque Dark)** | `#131215` / `#16161E` | Untuk panel utama, modal, dan kotak input prompt |
| **Surface Fill (Frosted Glass Tint)** | `rgba(28, 24, 42, 0.72)` (`#211B30` di atas orb ungu) | Gunakan `backdrop-filter: blur(20px)` agar orb ambient menembus halus |
| **Border Kartu** | `1.5 – 2 px solid rgba(255, 255, 255, 0.12)` | Memberi definisi tepi tajam di atas kanvas hitam pekat |
| **Border Radius** | `24 – 32 px` (kartu besar), `14 – 18 px` (sub-kartu/pil), `999 px` (tombol CTA) | Hindari sudut tajam `0–4 px` kecuali elemen jendela kode internal |
| **Window Controls (macOS Dots)** | 3 lingkaran `12 px`, jarak `8 px`: `#FF5F56`, `#FFBD2E`, `#27C93F` | Dipakai pada jendela Preview, Finder, dan Video Player |

### 5.2 Master Color Palette & Semantic Accents (Exact Sampled Hex)

| Peran Warna | Kode Hex Eksak | Penggunaan Spesifik di Video |
|---|---|---|
| **Signature Gradient (Start — Violet)** | `#875DF6` / `#7E68F4` | Teks aksen gradien, tombol CTA kiri, badge `+ skill`, border aktif |
| **Signature Gradient (Mid — Periwinkle)** | `#6883F6` / `#4DA4F2` | Titik tengah gradien teks (`"Nggak masalah."`, `"pengalaman"`, `"di Claude."`) |
| **Signature Gradient (End — Electric Cyan)** | `#2BC8EE` / `#20D2EC` | Ujung kanan tombol CTA `Link di bio`, ring profil, highlight rasio |
| **Claude Terracotta Orange** | `#E37F4C` | Tombol kirim (`↑`) prompt box & latar ikon Claude |
| **Slash-Command Pill Fill** | `#28283F` | Latar pil `/flat-2d-mascot-explainer` dengan teks `#8A94FF` |
| **Success / Step Complete Green** | `#0EB580` (fill) / `#174626` (glow ring) | Ikon centang langkah selesai (`00:21–00:25`) & badge `Hasil pas` |
| **Error / Overload Red** | `#EC4240` (fill) / `#390907` (card tint) | Token `100%` overload (`00:58`), coretan silang `×` (`01:02`), DM gagal (`01:17`) |
| **Digital LED Cyan** | `#7AF3F9` di atas `#0C0E16` | Stopwatch digital overlay di atas talking head (`00:54–00:56`) |
| **Studio Swatch Palette (10 Warna)** | Baris 1: `#8A5AF6`, `#20D2EC`, `#F29C0A`, `#EC4240`, `#0EB580` / Baris 2: `#3980F6`, `#EA4699`, `#F4F3F6`, `#0F1727`, `#F87013` | Palet warna resmi yang tampil pada UI Picker (`00:38.8`) |

### 5.3 Katalog Komponen UI & Koreografi Mikro-Animasi

| Komponen | Timestamp Referensi | Spesifikasi Tata Letak & Animasi |
|---|---|---|
| **Floating Skill Carousel** | `00:09 – 00:10` | Daftar vertikal 5–6 kartu semi-transparan; kartu tengah diperbesar `1.08x` dengan border terang; item atas/bawah memudar (`opacity 0.25–0.55`). Kursor bergerak ke tombol `+` kanan lalu klik (`scale 0.85 → 1.0`). |
| **Slash-Command Prompt Box** | `00:13 – 00:14`, `01:05 – 01:10` | Kotak `#16161E` (`960 × 280 px`), pil slash command muncul pop-in terlebih dahulu, disusul efek ketik (*typewriter*) `28 – 35 char/s` dengan kursor garis berkedip, diakhiri klik kursor pada tombol kirim `#E37F4C`. |
| **3-Step Progress Tracker + Stack Cards** | `00:21 – 00:25` | Kartu atas berisi 3 langkah vertikal terhubung garis vertikal `3 px` yang terisi hijau `#0EB580` dari atas ke bawah. Panel bawah menampilkan kartu `Revisi v2 → v8` menumpuk dengan *depth offset* (`+8 px Y`, `scale -0.03` per kartu belakang) + counter badge `×2 → ×8` bergradien ungu-cyan. |
| **Token Overload Bar** | `00:57 – 00:58` | Progress bar horizontal (`height: 28 px`, `radius: 999 px`). Fase aman (`0–75%`): fill biru `#3980F6`. Fase kritis (`100%`): seluruh kartu berubah tint `#390907`, border & fill menyala `#EC4240` dengan *outer red glow* (`box-shadow: 0 0 40px rgba(236,66,64,0.45)`). |
| **Multi-Video Grid + Red Cross-Out** | `00:59 – 01:02` | 1 video utama lebar di atas (`960 × 480 px`) + grid `2×2` video kecil di bawahnya muncul bertahap (`stagger 0.15 s`). Garis diagonal merah `#EC4240` (`stroke 8 px` + red glow) menggambar tanda `×` menyilang ke-4 video bawah (`stroke-dashoffset` `0.25 s`). |
| **3×3 Reels Stagger Grid** | `01:11 – 01:12` | 9 kartu rasio vertikal mini (`240 × 390 px`, `gap 28 px`) muncul baris-demi-baris dengan blur-in + scale `0.90 → 1.00`, stagger `0.08 s` per kartu. |
| **CTA Profile Card (`Link di bio`)** | `01:18 – 01:19` | Kartu `#131215` (`879 × 999 px`), avatar lingkaran dengan ring gradien `#875DF6 → #2BC8EE` + glow, judul putih bold, dan tombol pil `571 × 141 px` bergradien horizontal `linear-gradient(90deg, #875DF6 0%, #2BC8EE 100%)` diklik kursor putih. |

### 5.4 Rumus Kurva Animasi & Koreografi Kursor

```python
import math

# 1. Entrance Kartu UI & Teks (Snappy Deceleration — zero jitter)
# Padanan CSS: cubic-bezier(0.16, 1, 0.3, 1)
def ease_out_expo(t: float) -> float:
    t = max(0.0, min(1.0, t))
    return 1.0 if t == 1.0 else 1.0 - math.pow(2.0, -10.0 * t)

# 2. Pergerakan Kursor & Zoom Jendela (Smooth S-Curve)
# Padanan CSS: cubic-bezier(0.65, 0, 0.35, 1)
def ease_in_out_cubic(t: float) -> float:
    t = max(0.0, min(1.0, t))
    return 4.0 * t**3 if t < 0.5 else 1.0 - math.pow(-2.0 * t + 2.0, 3) / 2.0

# 3. Pop-In Badge / Ikon / Tombol (Subtle Elastic Overshoot ~4%)
# Padanan CSS: cubic-bezier(0.34, 1.45, 0.64, 1)
def ease_out_back(t: float, c1: float = 1.4) -> float:
    t = max(0.0, min(1.0, t))
    c3 = c1 + 1.0
    return 1.0 + c3 * math.pow(t - 1.0, 3) + c1 * math.pow(t - 1.0, 2)
```

| Aksi Mikro | Durasi Standar | Kurva | Detail Transformasi |
|---|---|---|---|
| **Card Entrance** | `0.35 – 0.45 s` (`11–14 frames`) | `ease_out_expo` | `translateY(+36px → 0px)`, `scale(0.94 → 1.0)`, `opacity(0 → 1)` |
| **Cursor Travel** | `0.40 – 0.55 s` (`12–17 frames`) | `ease_in_out_cubic` | Jalur sedikit melengkung (quadratic bezier), ikon tangan pointer putih `#FFFFFF` + border hitam `2 px` |
| **Cursor Click Press** | `0.20 s` (`6 frames`) | `3f down + 3f up` | `scale(1.0 → 0.84 → 1.0)` + tombol target ikut memantul `scale(1.0 → 0.96 → 1.0)` |

---

## 6. Kinetic Typography & Subtitle System (3 Context Modes)

Video ini menggunakan satu keluarga font sans-serif geometris/grotesk bersih (**Inter** atau **Plus Jakarta Sans / SF Pro Display**), dengan **3 mode penempatan & animasi** yang disesuaikan dengan jenis adegan.

### 6.1 Mode A — Subtitle 2-Tingkat (Talking Head & 3D Pixel-Art)

| Parameter | Baris Sekunder (Setup) | Baris Utama (Keyword / Punchline) |
|---|---|---|
| **Font & Weight** | `Inter Medium` (`500`) | `Inter ExtraBold` (`800`) |
| **Ukuran Font** | `46 – 52 px` | `78 – 88 px` (atau ALL-CAPS `BUKU PANDUAN` ~`84 px`) |
| **Warna** | `#FFFFFF` (`opacity 92%`) | `#FFFFFF` (`100%`) atau gradien kata kunci `linear-gradient(90deg, #7E68F4, #20D2EC)` |
| **Drop Shadow** | `0 4px 16px rgba(0,0,0,0.75)` | `0 6px 22px rgba(0,0,0,0.85)` — tanpa stroke/outline hitam tebal |
| **Posisi Vertikal** | Talking Head: `Y = 1120 px`; Pixel-Art Atas: `Y = 315 px`; Pixel-Art Bawah: `Y = 1320 px` | `12 – 18 px` di bawah baris sekunder, rata tengah (`X = 540 px`) atau rata kiri pada gaya editorial (`X = 110 px`) |
| **Animasi Masuk** | Word-by-word blur-in `0.18 – 0.23 s` (`5–7 frames`): `blur(12px → 0px)` + `opacity(0 → 1)` | Kata kunci masuk dengan `blur(16px → 0px)` + `scale(0.95 → 1.0)` |

### 6.2 Mode B — Full-Screen Light Kinetic Typography (`00:02`, `00:44 – 00:50`)

| Parameter | Nilai Eksak |
|---|---|
| **Font & Weight** | `Inter SemiBold` (`600`) untuk kalimat normal; `Inter Bold` (`700`) untuk kata kunci aksen |
| **Ukuran Font** | `72 – 80 px` (tinggi bounding-box terukur `76 – 84 px`) |
| **Warna Teks Normal** | `#0F101A` (Deep Ink Black — bukan `#000000` murni agar terasa lembut) |
| **Warna Kata Kunci Aksen** | Gradien horizontal `#7E68F4` → `#6883F6` → `#4DA4F2` (terukur pada `"Nggak masalah."` & `"pengalaman"`) |
| **Posisi** | Tepat di tengah kanvas (`X = 540 px`, `Y = 960 px` / `50% H`), maksimal 2–4 kata per layar |
| **Animasi Blur-In Word Reveal** | Tiap kata baru masuk dalam **`6 – 8 frames` (`0.20 – 0.27 s`)** dari `filter: blur(16px); opacity: 0; transform: translateY(10px)` menuju `blur(0px); opacity: 1; translateY(0)` |
| **Variasi Scroll-Picker (`00:44`)** | 5 baris ditumpuk vertikal (`gap 22 px`), hanya baris tengah (`Y = 960 px`) yang tajam & bergradien `#7B6CF5 → #4DA4F2`; baris `±1` memakai `#B8BAC8` (`opacity 0.55`), baris `±2` memakai `#D4D6E2` (`opacity 0.28`) |

### 6.3 Mode C — Dark Hero Statement & CTA Typography (`00:15 – 00:18`, `01:13 – 01:15`)

- Menggunakan `Inter Bold/ExtraBold` (`76 – 88 px`) berwarna `#FFFFFF` di atas kanvas gelap `#010003`.
- Kata kunci (*"pengalaman pribadi."*, *"di Claude."*, *"Template Skill-nya"*, *"SKILL"*) diberi gradien `#7E68F4 → #4DA4F2 → #2BC8EE` dengan *soft text-glow* tipis (`0 0 28px rgba(126, 104, 244, 0.35)`).
- Animasi keluar memakai *depth-of-field blur-out* (`blur(0px → 20px)` + `opacity 1 → 0` selama `6 frames`).

---

## 7. 3D Pixel / Voxel Art B-Roll Aesthetic Rules

Elemen pembeda unik pada video ini adalah penyisipan **B-Roll 3D Voxel / Pixel-Art bernuansa gelap dramatis** (`00:03–00:08`, `00:15–00:18`, `00:31–00:34`) sebagai metafora visual konsep abstrak (*buku panduan*, *coding di depan monitor*, *kreator konten*).

| Parameter Visual | Spesifikasi Eksak |
|---|---|
| **Gaya Render** | 3D Voxel / Isometric-Perspective Pixel Art dengan tepi blok tajam (tanpa anti-aliasing halus pada tekstur piksel) |
| **Latar Belakang** | Ruang gelap pekat `#0A0812` dengan siluet rak buku/ruangan sangat redup agar subjek pusat langsung menonjol |
| **Pencahayaan Dramatis** | Lampu gantung tunggal memancarkan kerucut cahaya volumetrik (*spotlight cone*) hangat ke tengah frame |
| **Palet Hangat Subjek** | Halaman buku `#FEF0D0`, meja kayu tersorot `#702C0D`, siluet gelap `#0A0812` |
| **Partikel Atmosfer** | 25–40 titik piksel putih-krem (`2×2` hingga `4×4 px`) melayang perlahan ke atas di dalam kerucut cahaya |
| **Integrasi Teks** | Teks diletakkan di area gelap bersih di atas spotlight (`Y = 310–480 px`) atau di bawah meja (`Y = 1320–1480 px`) sehingga tidak pernah menabrak objek utama |

---

## 8. Audio Mixing, SFX & Voice Mastering Blueprint *(Rekomendasi Produksi)*

> **Catatan Teknis:** File referensi `motion teks rerefence.mp4` yang diunggah tidak memiliki stream audio (`nb_streams: 1`, video-only). Parameter di bawah ini adalah standar produksi audio & SFX pendamping yang dirancang khusus untuk mencocokkan gaya visual *Dark Glassmorphic UI + Blur-In Kinetic Text* secara presisi.

### 8.1 Rantai Pemrosesan Vokal (*Voice Mastering*)

| Tahap DSP | Parameter Target | Tujuan |
|---|---|---|
| **High-Pass Filter (HPF)** | `80 Hz` (12 dB/oct) | Membersihkan *rumble* mikrofon & getaran meja |
| **Presence & Air EQ** | `+2.0 dB` @ `3.0 – 4.5 kHz` (bell lebar), `+1.5 dB` shelf @ `10 kHz` | Vokal jernih, renyah, dan intim seperti podcast studio |
| **Compression** | Threshold `-14 dBFS`, ratio `3:1`, attack `10 ms`, release `80 ms` | Menjaga volume bicara konsisten di seluruh segmen |
| **Loudness & True-Peak** | Target **`-16.0 LUFS`**, ceiling **`-1.2 dBTP`** | Standar loudness optimal Instagram Reels, TikTok, dan YouTube Shorts |
| **Silence Removal & Seam** | Pangkas jeda `>= 0.25 s`, sisakan padding `100–120 ms` + crossfade `20 ms` | Menjaga tempo bicara padat seirama dengan animasi UI |

### 8.2 Pemetaan Mikro-SFX Berbasis Event Visual

| Event Visual | Jenis SFX | Timing Sinkronisasi | Level Relatif |
|---|---|---|---|
| **Hard-Flash Dark ↔ Light** | *Crisp air whoosh* pendek (`0.18–0.25 s`) | `-0.04 s` sebelum frame transisi | `-12 dB` di bawah vokal |
| **Cursor Click (`+`, `↑`, `Link di bio`)** | *Soft tactile mouse click* (frekuensi tinggi bersih) | Tepat di frame puncak tekan (`frame 3/6`) | `-10 dB` |
| **Typewriter Prompt Box** | *Mechanical keycap clicks* lembut (ritme organik) | Per 2–3 karakter muncul | `-18 dB` |
| **Checkmark / Pop-In Badge (`+ skill`, `×8`)** | *Glass UI pop / soft marimba chime* (`0.12 s`) | Tepat di frame kemunculan | `-13 dB` |
| **Token `100%` Overload / DM Gagal (`×`)** | *Low-frequency muted error thud / buzz* (`0.22 s`) | Tepat saat warna merah menyala | `-11 dB` |
| **BGM (Opsional)** | Ambient tech / minimalist lofi synth tanpa vokal | Sidechain ducking `-15 dB` s.d. `-18 dB` saat bicara | `-30` s.d. `-34 LUFS` aktif |

---

## 9. Quick-Start Implementation Template (CSS Variables & FFmpeg Master)

### 9.1 Design Tokens (`:root` untuk Remotion / HTML-to-MP4 / Web Motion)

```css
:root {
  /* Canvas */
  --bg-dark: #010003;
  --orb-dark-purple: #2B1C4D;
  --orb-dark-cyan: #0A3047;
  --bg-light: #F8FAFF;
  --orb-light-blue: #E6EDFE;
  --orb-light-lavender: #F0EAFD;

  /* Surfaces & Borders */
  --surface-card: #131215;
  --surface-prompt: #16161E;
  --surface-glass: rgba(28, 24, 42, 0.72);
  --border-subtle: rgba(255, 255, 255, 0.12);
  --radius-card: 28px;
  --radius-pill: 999px;

  /* Typography */
  --font-sans: 'Inter', 'Plus Jakarta Sans', -apple-system, sans-serif;
  --text-light-primary: #FFFFFF;
  --text-dark-primary: #0F101A;
  --text-muted: #8E92A4;

  /* Signature Gradients & Semantic Accents */
  --gradient-brand: linear-gradient(90deg, #875DF6 0%, #4DA4F2 55%, #2BC8EE 100%);
  --accent-claude: #E37F4C;
  --accent-pill-bg: #28283F;
  --accent-success: #0EB580;
  --accent-error: #EC4240;
  --accent-error-bg: #390907;
  --accent-led-cyan: #7AF3F9;

  /* Easing */
  --ease-ui-enter: cubic-bezier(0.16, 1, 0.3, 1);
  --ease-cursor: cubic-bezier(0.65, 0, 0.35, 1);
  --ease-pop: cubic-bezier(0.34, 1.45, 0.64, 1);
}
```

### 9.2 Perintah Master Export FFmpeg

```bash
ffmpeg -y -i raw_render.mp4 -i master_audio.wav \
  -map 0:v:0 -map 1:a:0 \
  -vf "scale=1080:1920:flags=lanczos,fps=30,format=yuv420p" \
  -c:v libx264 -preset fast -crf 18 \
  -color_primaries bt709 -color_trc bt709 -colorspace bt709 \
  -c:a aac -b:a 192k -ar 48000 -ac 2 \
  -movflags +faststart \
  output_final_master.mp4
```
