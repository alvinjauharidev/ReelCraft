# Style Guideline: Tech Explainer Split-Screen (Hermes / CUA)

Dokumen ini merupakan panduan teknis untuk mereplikasi secara presisi gaya visual, tipografi, warna, dan tata letak (layout) dari video explainer vertikal ini.

---

## 1. Canvas & Layout Architecture

* **Aspect Ratio:** `9:16` (1080 × 1920 px)
* **Grid System:** Split-Screen Horizontal **50:50**
  * **Top Canvas (0 – 960 px):** Area Motion Graphics & UI Showcase (Dark Mode).
  * **Bottom Canvas (960 – 1920 px):** Area Talking Head (Video pembicara).
* **Safe Margins (Top Canvas):**
  * Horizontal Padding: `80px` (kiri & kanan).
  * Content Area Width: `920px`.
  * Persistent Footer Position: `Y = 860px – 910px`.

---

## 2. Color Palette & Lighting

### Background & Ambient Glow (Top Canvas)
* **Base Background:** `#080A0F` (Deep Obsidian Black)
* **Top-Left Ambient Glow:** Radial gradient `#1E3A8A` (opacity `20%–25%`), blur besar.
* **Bottom-Right Ambient Glow:** Radial gradient `#D97706` (opacity `8%–12%`), blur besar.

### Core Colors
| Role | Hex Code | Usage |
| :--- | :--- | :--- |
| **Primary Text** | `#FFFFFF` | Headline utama, teks aktif, angka counter aktif |
| **Secondary Text** | `#94A3B8` | Teks deskripsi, label minor, counter total (`/ 10`) |
| **Tech Blue (Accent 1)** | `#4F7DF3` | Eyebrow header, drop-shadow headline, tombol aktif |
| **Amber Gold (Accent 2)** | `#E5A93C` | Highlight AI/Hermes, badge `100% FREE`, progress bar, border dashed |
| **Alert Red (Accent 3)** | `#EF4444` | Ikon `×`, garis coret (strikethrough) animasi, border error |
| **Success Green** | `#22C55E` | Ikon centang (`✓`) pada benchmark & website test |
| **Card Surface** | `#0D1117` | Background window, card, dan container UI |
| **Subtle Border** | `rgba(255, 255, 255, 0.14)` | Garis tepi card (`1px solid`) dan divider |

---

## 3. Typography System

### A. Hero / Display Headline
*Contoh: `CUA`, `the really cool part`, `virtual machines`, `Comment HERMES`*
* **Font Family:** `Inter` / `Plus Jakarta Sans` / `SF Pro Display`
* **Weight:** `ExtraBold` (800) atau `Black` (900)
* **Size:** `72px – 110px` (menyesuaikan panjang kata)
* **Line Height:** `1.05`
* **Letter Spacing:** `-0.03em` (tight)
* **Signature Text Effect (WAJIB):**
  * **Fill:** `#FFFFFF`
  * **Drop Shadow / Offset:** Solid/soft offset warna Tech Blue `#3B66F5` (`X: +4px`, `Y: +5px`, `Blur: 2px – 6px`, `Opacity: 90%`).

### B. Section Eyebrow / Category Header
*Contoh: `OPEN SOURCE ON GITHUB`, `MEANWHILE, ON HERMES' COMPUTER`, `MY FREE GUIDE`*
* **Font Family:** `JetBrains Mono` / `IBM Plex Mono` (atau Sans SemiBold)
* **Weight:** `SemiBold` (600)
* **Size:** `22px – 26px`
* **Case:** `ALL CAPS`
* **Letter Spacing:** `+0.14em` (wide)
* **Color:** `#5B8DEF`
* **Ornament:** Sering diikuti garis horizontal tipis (`2px solid #FFFFFF`) tepat di bawahnya.

### C. UI, Terminal & HUD Text
*Contoh: `BOOTING HERMES-PC`, `DEPLOY AI BOTS`, `01 / 10`, `GET /v1/emails`*
* **Font Family:** `JetBrains Mono` / `Geist Mono` / `Fira Code`
* **Weight:** `Regular` (400) – `Medium` (500)
* **Size:** `18px – 22px`
* **Letter Spacing:** `+0.08em` (untuk label uppercase) / `0em` (untuk kode/list)

### D. Subtitles / Captions
* **Font Family:** `Inter` / `SF Pro Text` / `Helvetica Neue`
* **Weight:** `Medium` (500)
* **Size:** `40px – 44px`
* **Color:** `#FFFFFF`
* **Background Box:** `rgba(0, 0, 0, 0.75)`
* **Padding:** `8px 18px`
* **Border Radius:** `8px`
* **Position:** Center-aligned, diletakkan tepat di garis batas split-screen (`Y ≈ 960px`).

---

## 4. Persistent HUD (Footer Top Canvas)

Elemen ini selalu muncul dari detik `00:03` hingga akhir sebagai penanda bab:
* **Top Border:** `1px solid rgba(255, 255, 255, 0.15)` (lebar `920px`).
* **Left Element:** `DEPLOY AI BOTS` (`JetBrains Mono`, `20px`, `#E2E8F0`, tracking `+0.15em`).
* **Right Element:** `01 / 10` (`JetBrains Mono`, `20px`, angka aktif `#FFFFFF`, tanda `/ 10` warna `#64748B`).

---

## 5. UI Components & Visual Elements

### 1. Amber Highlight Badge / CTA Box
*Contoh: `100% FREE`, `HERMES' COMPUTER`, `↓ AND I'LL SEND IT FREE`*
* **Fill:** `rgba(229, 169, 60, 0.10)`
* **Border:** `1.5px solid #E5A93C`
* **Border Radius:** `2px – 4px` (tajam/minimalis)
* **Text:** `#FFFFFF` atau `#E5A93C` (Bold/Mono, All Caps).

### 2. Isolated Environment Container
* **Border:** `1.5px dashed #E5A93C`
* **Header Tag:** Pill kecil di atas garis border kiri dengan ikon gembok dan teks `SEPARATE COMPUTER ENVIRONMENT`.

### 3. Negative / Strikethrough Callout
*Contoh: `× taking over your mouse`, `× experimenting directly on your main computer`*
* **Fill:** `rgba(239, 68, 68, 0.05)`
* **Border:** `1px solid rgba(239, 68, 68, 0.45)`
* **Icon:** `×` warna `#EF4444` di sisi kiri.
* **Animation:** Garis horizontal merah (`2px solid #EF4444`) menyapu dari kiri ke kanan mencoret teks.

### 4. Mockup Desktop Window
* **Header Bar:** 3 traffic-light dots (`#EF4444`, `#E5A93C`, `#22C55E`) di kiri, nama file/app (`leads.xlsx`) di tengah/kiri, status (`agent: working`) di kanan.
* **Dock:** Floating pill bar di bawah window berisi ikon aplikasi dengan `border-radius: 10px`.

---

## 6. Motion & Animation Guidelines

* **Easing:** Fast-out, smooth-deceleration (`cubic-bezier(0.16, 1, 0.3, 1)`).
* **Text Reveal:** Slide-up pendek (`15px – 20px`) + Fade-in (`0.25s – 0.35s`).
* **UI Interactions:** Simulasi kursor bergerak dengan label tag kuning (`HERMES`) di bawah panah kursor, disertai efek klik (ripple/scale) dan typing effect pada input field.
* **Scene Transition:** Cut cepat atau smooth scale/fade antar modul di Top Canvas tanpa mengganggu klip Talking Head di bawah.