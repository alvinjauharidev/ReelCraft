# Motion Graphic & Visual Editing Style Guideline — Dark Tech Split-Screen

> **Ruang Lingkup:** Panduan ini mencakup arsitektur frame, sistem layout, palet warna & pencahayaan, komponen UI, animasi, transisi, pacing, dan framing talking-head hasil reverse-engineering video referensi. **Aturan teks, tipografi, dan subtitle sengaja dikecualikan** sesuai permintaan.

## 1. Arsitektur Frame & Split-Screen Layout

Video menggunakan format **Locked 50:50 Dual-Stage Split Screen**, di mana panel atas berperan sebagai *interactive tech slide deck* dan panel bawah sebagai *talking-head anchor*.

| Parameter | Spesifikasi | Catatan Implementasi |
| :--- | :--- | :--- |
| **Resolusi Canvas** | `1080 × 1920 px` (9:16) | Vertikal penuh |
| **Frame Rate** | `25 fps` (`40 ms/frame`) | Dapat diadaptasi ke `30 fps` dengan durasi ms yang sama |
| **Panel Atas (Motion Graphic)** | `1080 × 960 px` (`y = 0` s.d. `y = 959`) | Tepat `50%` tinggi frame |
| **Panel Bawah (Talking-Head)** | `1080 × 960 px` (`y = 960` s.d. `y = 1919`) | Tepat `50%` tinggi frame |
| **Seam / Garis Batas** | Hard cut di `y = 960` | Tanpa garis pembatas tebal atau dekorasi |
| **Horizontal Safe Margin** | `104 px` kiri & kanan (`~9.6%` per sisi) | Lebar konten aktif `872 px` (`x = 104` s.d. `x = 976`) |

### Zoning Vertikal Panel Atas (`960 px`)

1. **Top Breathing Space (`y = 0–130 px`):** Area kosong untuk *ambient glow* sekaligus ruang aman dari UI atas platform video pendek.
2. **Header / Context Zone (`y = 130–230 px`):** Area judul chapter atau badge kategori rata kiri, sering ditutup garis aksen horizontal penuh di bawahnya.
3. **Main Visual Stage (`y = 230–790 px`):** Area utama tempat seluruh komponen UI, mockup monitor, tabel, diagram, dan simulasi berjalan.
4. **Persistent Footer Bar (`y = 845–915 px`):** Dipisahkan garis *hairline* tipis di `y ≈ 845 px`, berisi slot penanda seri di sisi kiri (`x = 105`) dan indikator progres slide (`01 / 10` s.d. `10 / 10`) di sisi kanan (`x = 969`). Elemen ini **terkunci permanen** sepanjang video.

## 2. Sistem Warna, Surface & Ambient Lighting

Konsep visualnya adalah **Dark Technical Blueprint** dengan pencahayaan diagonal dingin-ke-hangat (*cool-to-warm depth*) agar bidang gelap tetap berdimensi dan tidak datar.

| Token | Kode Hex | Penggunaan |
| :--- | :--- | :--- |
| `bg.canvas` | `#030407` – `#05070D` | Latar belakang utama obsidian ber-tint biru sangat tipis (bukan `#000000` polos) |
| `glow.topLeft` | `#1A2547` | Radial ambient glow biru/indigo lembut di sudut kiri atas panel grafis |
| `glow.bottomRight` | `#201A0E` | Radial ambient glow bronze/amber hangat di sudut kanan bawah panel grafis |
| `surface.card` | `#0B0B10` | Isi kartu/panel UI untuk separasi elevasi halus di atas canvas |
| `border.default` | `#303138` (`2 px`) | Garis bingkai hairline netral beropasitas rendah (`~18–22%`) |
| `accent.warm` | `#E5BC6B` / `#BF8C48` | Champagne gold / amber untuk elemen AI/agen, border fokus, progress bar, dan CTA |
| `accent.cool` | `#5E7FFE` / `#667EF7` | Electric cobalt blue untuk tombol aktif, garis aksen header, dan highlight sistem |
| `status.negative` | `#EE6A50` / `#E96D5B` | Coral red untuk garis coret (*strikethrough*), ikon `×`, dan poin yang dieliminasi |
| `status.positive` | `#34A368` / `#4EB582` | Muted emerald green untuk centang selesai, status pass, dan indikator berhasil |

### Aturan Pencahayaan & Kedalaman

- Hindari *drop shadow* hitam pekat; ciptakan kedalaman melalui **perbedaan luminansi surface** (`#05070D` vs `#0B0B10`) dan **ambient glow lembut di belakang mockup layar**.
- Pertahankan kontras suhu antara panel atas (gelap, dingin-teknikal dengan aksen amber) dan panel bawah (terang-hangat natural dari footage pembicara).

## 3. Bahasa Visual & Komponen UI (Component Library)

Identitas visual dibangun lewat **kontras geometri**: wadah informasional/teknis bersudut tajam (*blueprint*), sedangkan simulasi hardware/OS bersudut membulat (*rounded UI*).

- **Sharp Blueprint Containers:** `border-radius: 0–2 px`, stroke `1.5–2 px` (`#303138`), fill `#0B0B10`. Digunakan untuk kartu fitur, blok API endpoint, panel benchmark, step strip, dan kotak CTA.
- **Dashed Isolation Container:** Bingkai garis putus-putus (`dashed stroke`, warna `#BF8C48` atau abu-abu redup) dengan badge kecil di garis atasnya untuk memvisualisasikan konsep isolasi, *sandbox*, atau lingkungan terpisah.
- **Soft OS & Monitor Mockups:** `border-radius: 10–14 px`, bezel gelap tipis dengan stand minimalis di bawah, dilengkapi bar kontrol jendela (3 titik merah-kuning-hijau di kiri atas) dan dock ikon aplikasi di tepi bawah layar.
- **App Icon Tiles:** Bentuk squircle (`border-radius: 8–12 px`) dengan latar putih/terang agar ikon aplikasi langsung menonjol di atas kanvas gelap.
- **Live Status Indicator:** Titik kecil berwarna amber atau hijau di pojok kanan atas jendela simulasi untuk menandakan sistem sedang aktif berjalan.
- **Rejection / Elimination Bar:** Kotak horizontal redup dengan ikon silang (`×`) coral-red di sisi kiri, diikuti garis coret horizontal penuh (`#EE6A50`) saat poin yang dihindari dibahas.
- **Data & Progress Widgets:**
  - *Mini Spreadsheet Grid:* Tabel gelap berisi blok/pill berwarna amber & biru yang terisi bertahap per baris.
  - *Horizontal Progress Bar:* Track gelap tipis (`6–8 px`) dengan fill solid amber (`#C28A2A`–`#E5BC6B`) di dasar kartu.
  - *Node Connector:* Dua kotak ikon di kiri dan kanan yang dihubungkan garis horizontal amber dengan badge di tengah garis.

## 4. Sistem Animasi, Transisi & Pacing

Animasi bersifat **functional & additive**: setiap gerak menjelaskan maksud pembicara secara langsung tanpa *overshoot* kartun atau transisi zoom yang berisik.

| Jenis Gerakan | Durasi | Mekanisme & Karakter |
| :--- | :--- | :--- |
| **Transisi Antar-Chapter** | `80–120 ms` (`2–3 frame`) | **Persistent Canvas Dissolve:** Latar belakang, ambient glow, dan footer bar tetap diam; hanya konten di dalam Main Stage yang keluar-masuk lewat *fast opacity cross-dissolve*. |
| **Element Entrance (Staggered)** | `120–200 ms` per elemen | *Additive build-up*: mulai dari 1 elemen jangkar, lalu elemen berikutnya muncul berurutan mengikuti ritme narasi (fade-in cepat + micro-slide/scale halus). |
| **Camera Pull-Back Reveal (Opening)** | `~2.5–3.0 detik` | Khusus hook pembuka (`00:00–00:03`): mulai dari close-up 1 layar booting, lalu zoom-out dan pan halus untuk menampakkan 2 monitor berdampingan. |
| **Simulated Cursor & Click Ripple** | `250–400 ms` per gerak | Kursor panah (dengan tag kecil) berpindah mulus antar target, disertai lingkaran *ripple* amber tipis saat klik terjadi. |
| **Live Background Simulation** | Kontinu selama slide aktif | Sel spreadsheet terisi baris demi baris, counter naik bertahap (`×1` → `×77`), centang checklist menyala berurutan, dan progress bar memanjang sinkron. |
| **Horizontal Strikethrough Wipe** | `200–300 ms` | Garis coral-red (`#EE6A50`) menyapu dari kiri ke kanan mencoret penuh kotak atau baris yang dieliminasi. |
| **Connector Line Draw-On** | `250–350 ms` | Garis horizontal antar node ditarik dari kiri ke kanan sebelum badge integrasi muncul di tengah. |

### Aturan Pacing

- **Durasi per Chapter:** Rata-rata `4–8 detik` (total 10 chapter dalam 60 detik).
- **Kepadatan Perubahan Visual:** Minimal ada **1 perubahan visual setiap `1–2 detik`** (kartu baru masuk, kursor bergerak, coretan merah menyapu, atau data simulasi bertambah) agar panel atas tidak pernah statis terlalu lama.

## 5. Pola Komposisi Layout (6 Blueprint Utama)

Rotasikan 6 arsitektur layout berikut sesuai fungsi pesan agar alur visual tetap dinamis dalam satu sistem desain yang konsisten:

1. **Dual-Monitor Comparison** *(Perbandingan dua sistem/perangkat)* — Dua mockup monitor sejajar kiri-kanan (`50/50`); sisi yang difokuskan dibungkus *dashed isolation frame* berwarna amber.
2. **Hero Spotlight + Feature Stack** *(Pengenalan produk/fitur utama)* — Elemen identitas besar di kiri, daftar poin ringkas bertumpuk di kanan, dan deretan ikon aplikasi horizontal di bawahnya.
3. **Interactive Window + Step Strip** *(Demo alur kerja bertahap)* — Satu jendela simulasi besar di tengah dengan 3–4 kotak langkah berjajar di bawahnya yang menyala bergantian mengikuti aksi di dalam jendela.
4. **3-Column Live Dashboard** *(Multitasking / beberapa contoh paralel)* — Tiga kartu vertikal sejajar (`1/3` lebar masing-masing) yang menjalankan simulasi bersamaan, ditutup satu banner horizontal penuh di bagian bawah.
5. **Architecture / Flow Diagram** *(Integrasi, perbandingan input-output, atau isolasi)* — Alur kiri-ke-kanan berupa blok sumber di kiri, garis panah/konektor di tengah, dan blok tujuan/hasil di kanan (opsional ditambah grid `2 × 3` di bawah untuk daftar elemen yang dieliminasi).
6. **Full-Width Checklist / Single CTA Card** *(Benchmark atau penutup)* — Satu kartu lebar penuh dengan daftar baris vertikal + progress bar di dasar kartu, atau satu kartu fokus berbingkai amber untuk layar penutup.

## 6. Aturan Framing & Editing Panel Bawah (Talking-Head)

- **Framing:** Medium *chest-up shot*, subjek tepat di tengah horizontal (*center-framed*) dengan *headroom* cukup agar tidak menempel pada batas `y = 960`.
- **Pergerakan Kamera:** **Static locked-off camera** — hindari punch-in atau zoom berulang di panel bawah karena seluruh dinamika visual sudah dibawa oleh motion graphic di panel atas.
- **Pola Pemotongan (Cutting):** *Tight jump-cuts* untuk membuang jeda diam sehingga tempo bicara selalu rapat dan sinkron dengan kemunculan elemen grafis.
- **Pencahayaan & Warna Footage:** Gunakan pencahayaan natural lembut dari samping dengan latar interior terang-hangat (krem, putih, tekstur kayu) untuk menjaga kontras estetika dengan panel atas yang gelap.

## 7. Quick Production Checklist

- Split screen tepat `50:50` (`y = 960`) tanpa garis pembatas dekoratif.
- Safe margin panel atas konsisten `104 px` kiri dan kanan.
- Latar belakang menggunakan obsidian gelap (`#030407`–`#05070D`) + dual ambient glow (biru kiri atas `#1A2547`, amber kanan bawah `#201A0E`).
- Footer bar dan indikator progres slide tetap terkunci saat konten di Main Stage berganti lewat dissolve `80–120 ms`.
- Kontras bentuk terjaga: kotak teknis bersudut tajam (`0–2 px`), mockup layar/ikon bersudut membulat (`8–14 px`).
- Tidak ada momen statis lebih dari `2 detik` di panel motion graphic.
- Kamera talking-head terkunci statis dengan cut yang ketat mengikuti ritme visual.
