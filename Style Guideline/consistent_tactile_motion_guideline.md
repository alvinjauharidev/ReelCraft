# Consistent Tactile Motion Graphic Style Guideline (Antigravity Ready)

> **Fokus & Ruang Lingkup:** Guideline ini mengatur **sistem motion graphic, fisika animasi, material visual, background prosedural, dan katalog interaksi** agar seluruh visual yang digenerate oleh Antigravity terasa hidup, taktil, dan interaktif (bukan gambar statis atau slide biasa).
> - **Berlaku konsisten di kedua mode layout:** `Locked Split` (`1080 × 960 px` panel atas) maupun `Smooth Split / Full-Screen` (`1080 × 1920 px`). Mode layout hanya mengatur *viewport container*, sedangkan gaya motion, material, dan fisika **100% identik**.
> - **Di luar ruang lingkup:** Aturan teks/tipografi, subtitle, dan editing talking-head tidak diatur di dokumen ini.

---

## 1. Filosofi Utama: "Physical Causality, Zero Static Frames"

Penyebab utama motion graphic terasa seperti gambar statis adalah pendekatan *slide-deck* (elemen datar muncul pakai `opacity: 0 → 1`). Dalam gaya ini, setiap konsep abstrak **wajib diterjemahkan menjadi aksi fisik, mekanis, atau elektrikal** dengan hukum sebab-akibat (*cause-and-effect*):

1. **Aksi (Trigger):** Kabel menancap, saklar ditekan, kartu masuk slot, laser menyapu baris kode, atau kursor mengklik folder.
2. **Dampak (Impact FX):** Percikan listrik (*spark*), kilatan cahaya (*flare*), gelombang getar ringan (*micro-recoil*), atau *glow bloom*.
3. **Perubahan State (State Shift):** Komponen berubah dari **Unpowered / Dormant** (redup, kontras rendah, matte gelap) menjadi **Powered / Active** (terang, surface menyala, indikator LED aktif, koneksi tersambung).

**Aturan Keras:** Tidak boleh ada satu pun frame selama lebih dari `0.5 detik` tanpa pergerakan aktif (baik gerakan hero rig, simulasi data, maupun partikel/sirkuit latar belakang).

---

## 2. Arsitektur 3-Layer Wajib di Setiap Scene

Setiap scene yang digenerate Antigravity (baik via Remotion, React/SVG, HTML5 Canvas, maupun WebGL/CSS) **wajib** memiliki 3 layer terpisah agar kedalaman visual konsisten di `Locked Split` maupun `Smooth Split`:

| Layer | Nama | Fungsi & Perilaku Motion |
| :--- | :--- | :--- |
| **Layer 1** | **Living Atmospheric Backdrop** | Latar belakang prosedural yang selalu bergerak pelan: jalur sirkuit PCB dengan pulsa cahaya berjalan, partikel debu/bintang halus (*bokeh drift*), grid blueprint dengan vignette radial, atau matrix/kode samar di latar belakang. **Dilarang memakai warna solid datar tanpa tekstur atau gerak.** |
| **Layer 2** | **Tactile Hero Rig (Hardware + UI Hybrid)** | Objek utama yang dirakit dari elemen vektor/DOM multi-bagian dengan kualitas material fisik: kabel rajut (*braided cable*), colokan 2-pin, rangka hardware ber-sekrup, saklar *rocker*, jendela OS dengan *depth shadow*, kartu slot, atau *analog gauge*. |
| **Layer 3** | **Kinetic Feedback & Micro-FX** | Efek reaksi yang dipicu interaksi Layer 2: percikan api/listrik (*radial sparks*), garis *laser scan* bercahaya, *electric arc* (petir kecil), *glow aura*, garis konektor *bezier draw-on*, dan *micro camera drift* (`1–2%` zoom atau `4–8 px` parallax). |

---

## 3. Adaptasi Konsisten: Locked Split vs. Smooth Split

Gunakan **1 Motion Engine & Design System yang sama**, lalu ubah hanya parameter *stage container* berikut:

| Parameter | Locked Split (`1080 × 960 px`) | Smooth Split / Full-Screen (`1080 × 1920 px`) |
| :--- | :--- | :--- |
| **Safe Padding** | `8%` horizontal (`~86 px`), `10%` vertikal (`~96 px`) | `10%` horizontal (`~108 px`), `14%` vertikal (`~270 px`) |
| **Skala Hero Rig** | `0.82× – 0.92×` (kompak, fokus tunggal) | `1.0×` (leluasa dengan ruang bernapas vertikal) |
| **Komposisi Maksimal** | `1` rig utama terpusat atau interaksi horizontal singkat (kiri → kanan) | Alur vertikal multi-tahap (misal: card di atas + kabel menancap dari bawah, atau 3–5 item bertumpuk vertikal) |
| **Parallax & Drift** | Halus (`±4 px`, scale `1.00 → 1.03`) agar tidak menabrak batas `y = 960` | Sedikit lebih ekspresif (`±8 px`, scale `1.00 → 1.05`) |
| **Konsistensi Wajib** | Warna material, radius sudut, gaya kabel, fisika spring, dan tekstur background **identik 100%** dengan Smooth Split | Warna material, radius sudut, gaya kabel, fisika spring, dan tekstur background **identik 100%** dengan Locked Split |

---

## 4. Sistem Material, Permukaan & Palet Warna

Gaya ini memadukan **material taktil yang konsisten** (sebagai benang merah visual) di atas **palet latar belakang tematik** yang berganti sesuai konteks adegan.

### A. Material Inti (Konstan di Semua Scene)

- **Braided Terracotta Cable:** Kabel bertekstur rajutan/anyaman warna `#D97655` – `#DE835E` dengan highlight tepi lembut dan colokan plastik putih-krem (`#F4F3EE`) ber-pin metalik abu-abu. (Untuk kabel "chaos/overload/buruk", gunakan kabel abu-abu gelap bertekstur `#4A4D55`).
- **Hardware Chassis (Dark Matte):** Permukaan rangka perangkat warna `#1E2028` – `#31343D`, diberi *inner bevel* tipis `1 px rgba(255,255,255,0.10)`, sudut `12–16 px`, dan detail 4 sekrup mini di pojok untuk nuansa alat fisik.
- **Powered vs. Unpowered UI Surface:**
  - *Unpowered State:* Opasitas redup (`0.35–0.50`), surface gelap/kusam (`#1C1E26` atau `#2B2D36`), tanpa glow.
  - *Powered State:* Surface menyala menjadi krem/putih hangat (`#F6F5F0` / `#FFFFFF`) atau kontras penuh dengan *outer glow* halus dan shadow lembut (`0 20px 50px rgba(0,0,0,0.45)`).
- **Reticle / Selection Highlight:** Bingkai fokus sudut terputus (*corner L-brackets*) berwarna krem/terang di sekeliling tile yang terpilih.

### B. Tema Latar Belakang Prosedural (Pilih 1 per Scene)

| Mood / Konteks Scene | Warna Dasar & Gradien | Pola Gerak Layer 1 |
| :--- | :--- | :--- |
| **Warm Spark / Energy** | `#1D140E` → radial `#5E3520` | Partikel debu emas/oranye melayang lambat + radial glow bernapas |
| **Deep Space / Hub** | `#121324` → radial `#2E2B45` | Starfield/bokeh bintang mikro berkedip lembut + garis orbit tipis |
| **Teal Circuit / Matrix** | `#092526` → `#12433E` | Garis jalur PCB vertikal/diagonal dengan titik pulsa cyan bergerak cepat |
| **Blueprint Cobalt / Scan** | `#183C94` → `#2352BF` | Grid arsitektur halus (`32–48 px`) dengan vignette lembut |
| **Terracotta Tactile** | `#DE835E` → `#C96B47` | Tekstur *subtle grain/dot matrix* hangat untuk kontras maksimal dengan hardware gelap |
| **Dark Terminal / Code** | `#090A0D` → `#0B0C11` | Karakter/kode samar beropasitas `5–8%` di latar belakang |
| **Crimson Overload / Error** | `#1D120F` → radial `#54211E` | Kabut merah gelap berdenyut + percikan listrik tidak stabil |

---

## 5. Katalog Pola Interaksi Taktil (Component Motion Recipes)

Antigravity wajib memilih pola mekanis yang paling cocok dengan makna narasi (bukan menumpuk kartu teks statis):

1. **Plug-In & Power-Up (`Connect / Integrate / Activate`)**
   - Kabel rajut bergerak masuk menggunakan *spring* menuju soket pada kartu UI yang awalnya redup (*unpowered*).
   - Tepat saat pin menyentuh soket: muncul *spark burst* (`120 ms`), kartu mengalami *micro-recoil* (`3–5 px`), lalu transisi *power-up* (`250 ms`) membuat seluruh kartu menyala terang.
2. **Power-Strip Chaos (`Overload / Bloat / Clutter`)**
   - Banyak kabel gelap menjuntai bergoyang (*sine-wave sway*) turun serentak dan menancap bertumpuk ke satu *power strip* panjang, disertai percikan *electric arc* merah-oranye yang berkedip acak.
3. **Laser Scan & Live Extraction (`Analyze / Audit / Security Check`)**
   - Jendela file explorer atau blok kode diam di tengah, lalu garis cahaya horizontal (*laser scan beam* dengan *glow trail* hijau/amber/oranye) menyapu dari atas ke bawah.
   - Setiap baris yang dilewati sinar laser langsung memicu perubahan state: ikon centang hijau muncul, baris kode menyala *highlight*, atau garis putus-putus ditarik ke samping memunculkan *floating icon pill* / *shield badge*.
4. **Hardware Toggle Rack (`Configure / Recommendations / Enable Features`)**
   - Panel rangka hardware gelap dengan deretan saklar mekanis (*rocker switches*) di sisi kiri.
   - Saklar menjepret ke posisi ON satu per satu secara berurutan (*stagger `180–250 ms`*), memicu LED oranye/amber menyala dengan efek percikan kecil, lalu badge fitur di sisi kanan ikut menyala.
5. **Cartridge-to-Slot Insertion (`Install / Load Skill / Plug Module`)**
   - Kartu modul mengambang di atas celah slot gelap (*recessed slot* dengan *inner shadow*), melakukan sedikit *anticipation lift* ke atas (`8–12 px`), lalu meluncur masuk mulus ke dalam slot hingga terpotong rapi oleh *clip-path mask*.
6. **Smart Grid Selection (`Filter / Pick Best Tools`)**
   - Grid `4 × 4` berisi tile ikon terbenam (*recessed dark tiles*). Tile yang relevan terangkat (*scale `1.0 → 1.08`*), berubah permukaan menjadi putih terang, dan dikunci oleh *corner reticle brackets* secara berurutan.
7. **Hang-Tag Traceability (`Explain Why / Proof`)**
   - Colokan di sisi kiri terhubung via kabel melengkung tipis ke kartu berbentuk *die-cut hang-tag* (sudut kiri terpotong diagonal + lubang *eyelet*). Garis *bezier* juga bisa menghubungkan tag langsung ke baris spesifik di blok kode atasnya yang menyala hijau.
8. **Analog Performance Gauge (`Speed / Benchmark / Optimization`)**
   - Dial speedometer hitam matte dengan busur gradien (*amber → yellow → emerald green*). Jarum indikator menyapu cepat dengan *spring overshoot* halus hingga berhenti di zona hijau, diikuti *pulse glow* pada ikon pusat.
9. **Interactive Folder Pop-Out (`Project Structure / Local Files`)**
   - Ikon folder 3D-flat di tengah diklik oleh kursor panah; penutup depan folder sedikit miring terbuka, lalu 3–4 pill file meluncur keluar melengkung ke atas (*radial fan-out*).

---

## 6. Fisika Animasi, Timing & Easing Curves

Seluruh gerakan harus terasa **berat namun responsif (*tactile spring physics*)** — bukan linear kaku dan bukan *elastic* kartun yang berlebihan.

| Preset Motion | Curve / Spring Spec | Durasi Referensi | Penggunaan |
| :--- | :--- | :--- | :--- |
| **Snappy Plug-In / Pop** | `spring(mass: 1, stiffness: 260, damping: 20)` atau `cubic-bezier(0.22, 1, 0.36, 1)` | `220 – 320 ms` | Kabel menancap, tile terpilih, card masuk |
| **Mechanical Snap (Switch/Click)** | `spring(mass: 0.8, stiffness: 420, damping: 26)` | `100 – 160 ms` | Saklar toggle, klik kursor, *recoil* benturan |
| **Slot Slide / Insertion** | `cubic-bezier(0.4, 0, 0.2, 1)` | `300 – 450 ms` | Kartu masuk slot, folder pop-out, scroll daftar |
| **Laser Scan Sweep** | `linear` atau `cubic-bezier(0.25, 0.1, 0.25, 1)` | `800 – 1400 ms` | Garis pemindai menyapu file tree atau kode |
| **Gauge Needle Sweep** | `spring(mass: 1.2, stiffness: 140, damping: 14)` | `500 – 750 ms` | Jarum speedometer dengan *overshoot* tipis |
| **Impact Spark / Flare** | `ease-out` (scale `0.2 → 1.4`, opacity `1 → 0`) | `120 – 220 ms` | Percikan listrik saat colokan tersambung |
| **Ambient Drift / Sway** | `sin(t)` kontinu | Loop `3 – 6 detik` | Gerak kabel menggantung, partikel latar, micro-zoom |

### Pacing & Transisi Antar-Scene

- **Durasi Scene Ideal:** `1.5 – 3.5 detik` per beat visual (cepat, padat, 1 ide mekanis per scene).
- **Transisi:** Gunakan **hard cut bersih** yang sinkron dengan ketukan narasi, atau **kinetic match-cut** (misal: elemen yang baru selesai menancap langsung dilanjut ke zoom/angle berikutnya). Hindari transisi *slide wipe* murahan atau *spin*.
- **Stagger Interval:** Saat menampilkan daftar/grid/saklar berurutan, gunakan jeda `120 – 220 ms` per item agar mata bisa mengikuti alur sebab-akibat.

---

## 7. Checklist Wajib & Anti-Patterns untuk Antigravity

### WAJIB DILAKUKAN (DO)

- Bangun seluruh objek sebagai **komponen prosedural interaktif** (SVG terstruktur, DOM layers, atau Canvas dengan animasi per-bagian) — **bukan** gambar PNG/JPEG statis yang hanya di-zoom atau di-fade.
- Selalu terapkan **minimal 2 tingkat gerakan bersamaan**: 1 gerakan utama (*hero action*) + 1 gerakan latar/sekunder (*living backdrop* atau *cable sway*).
- Pastikan setiap interaksi memiliki **state sebelum dan sesudah** (*unpowered → powered*, *unscanned → checked*, *off → glowing on*).
- Jaga agar seluruh elemen di `Locked Split` dan `Smooth Split` memanggil **komponen rig, token warna, dan preset spring yang sama persis**, hanya berbeda pada *viewport wrapper* (`960 px` vs `1920 px`).

### DILARANG (DON'T)

- Jangan membuat slide pasif berisi kotak teks + ikon statis tanpa aksi mekanis/fisik.
- Jangan memakai latar belakang polos (`#000000` atau solid flat color) tanpa tekstur, grid, sirkuit, atau partikel bergerak.
- Jangan menghentikan semua animasi setelah elemen selesai masuk (*dead hold*); pertahankan *idle motion* halus sampai scene berakhir.
- Jangan mencampur gaya ilustrasi datar kartun dengan gaya hardware taktil; pertahankan konsistensi *bevel*, *shadow*, dan *glow* di seluruh video.
