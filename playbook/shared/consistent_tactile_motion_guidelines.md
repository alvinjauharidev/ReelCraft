# Universal Tactile Motion Graphic Style Guideline (Antigravity Ready)

> **Fokus & Ruang Lingkup:** Guideline ini adalah sistem desain gerak **lintas-topik (general-purpose)** yang mengatur **arsitektur motion graphic, fisika animasi, material taktil, latar belakang prosedural, dan katalog interaksi** agar setiap video yang digenerate oleh Antigravity terasa hidup, fisik, dan interaktif — bukan gambar statis atau slide biasa.
>
> * **Lintas Niche & Topik:** Dapat dipakai untuk video edukasi, teknologi, AI, bisnis, finansial, produktivitas, review, maupun storytelling.
> * **Konsisten di Kedua Mode Layout:** Berlaku penuh untuk `Locked Split` (`1080 × 960 px` panel atas) maupun `Smooth Split / Full-Screen` (`1080 × 1920 px`). Mode layout hanya mengatur *viewport container*, sedangkan gaya motion, material, dan fisika **100% identik**.
> * **Di luar ruang lingkup:** Aturan teks/tipografi, subtitle, dan editing talking-head tidak diatur di dokumen ini.

## 1. Filosofi Utama: "Physical Causality, Zero Static Frames"

Motion graphic terasa seperti gambar statis ketika elemen datar hanya muncul lewat `opacity: 0 → 1`. Dalam sistem ini, setiap ide atau poin narasi **wajib diterjemahkan menjadi aksi fisik atau mekanis** dengan alur sebab-akibat (*cause-and-effect*):

1. **Aksi (Trigger):** Konektor menancap, saklar ditekan, kartu masuk ke slot, sinar pemindai menyapu daftar, jarum meteran bergerak, atau wadah terbuka.
2. **Dampak (Impact FX):** Percikan cahaya (*spark*), kilatan (*flare*), pantulan gerak ringan (*micro-recoil*), atau *glow bloom*.
3. **Perubahan State (State Shift):** Objek berpindah dari kondisi **Dormant / Inactive** (redup, kontras rendah, matte gelap) menuju **Active / Illuminated** (menyala terang, elevasi naik, indikator status aktif).

**Aturan Keras:** Tidak boleh ada satu pun frame selama lebih dari `0.5 detik` tanpa pergerakan aktif (baik dari objek utama, simulasi data, maupun elemen latar belakang).

## 2. Arsitektur 3-Layer Wajib di Setiap Scene

Setiap scene yang digenerate Antigravity (via Remotion, React/SVG, HTML5 Canvas, maupun WebGL/CSS) **wajib** dibangun dalam 3 layer terpisah agar kedalaman visual konsisten di semua topik dan kedua mode layout:

| Layer | Nama | Fungsi & Perilaku Motion |
| :--- | :--- | :--- |
| **Layer 1** | **Living Atmospheric Backdrop** | Latar belakang prosedural yang selalu hidup secara halus: grid arsitektur/blueprint, jalur garis berpulsa cahaya, partikel bokeh/debu melayang, atau tekstur *grain/dot matrix* dengan vignette radial. **Dilarang memakai latar polos tanpa tekstur atau gerak.** |
| **Layer 2** | **Tactile Hero Rig (Physical + UI Hybrid)** | Objek utama multi-bagian dengan rasa material fisik (panel matte, kartu terangkat, konektor/kabel, saklar, dial, slot, folder, atau jendela UI) yang memiliki *bevel* halus, *layered shadow*, dan animasi per komponen. |
| **Layer 3** | **Kinetic Feedback & Micro-FX** | Efek reaksi yang dipicu interaksi Layer 2: percikan cahaya, *scan beam*, garis konektor *bezier draw-on*, *glow aura*, getaran halus (*micro-recoil*), serta *ambient camera drift* (`1–2%` scale atau `4–8 px` parallax). |

## 3. Adaptasi Konsisten: Locked Split vs. Smooth Split

Gunakan **1 Motion Engine & Material System yang sama**, lalu ubah hanya parameter *stage container* berikut sesuai mode layout aktif:

| Parameter | Locked Split (`1080 × 960 px`) | Smooth Split / Full-Screen (`1080 × 1920 px`) |
| :--- | :--- | :--- |
| **Safe Padding** | `8%` horizontal (`~86 px`), `10%` vertikal (`~96 px`) | `10%` horizontal (`~108 px`), `14%` vertikal (`~270 px`) |
| **Skala Hero Rig** | `0.82× – 0.92×` (kompak, fokus tunggal) | `1.0×` (leluasa dengan ruang bernapas vertikal) |
| **Komposisi Maksimal** | `1` rig utama terpusat atau alur horizontal ringkas (kiri → kanan) | Alur vertikal multi-tahap (misal: objek atas + konektor dari bawah, atau 3–5 item bertumpuk vertikal) |
| **Parallax & Drift** | Halus (`±4 px`, scale `1.00 → 1.03`) agar aman dari batas `y = 960` | Lebih ekspresif (`±8 px`, scale `1.00 → 1.05`) |
| **Konsistensi Wajib** | Material, radius sudut, gaya shadow/glow, fisika spring, dan tekstur background **identik 100%** dengan Smooth Split | Material, radius sudut, gaya shadow/glow, fisika spring, dan tekstur background **identik 100%** dengan Locked Split |

## 4. Sistem Material & Palet Warna Adaptif (Topic-Agnostic)

Agar guideline ini fleksibel untuk video apa pun tanpa kehilangan identitas visual, pisahkan antara **Material Netral Konstan** dan **Slot Warna Aksen Dinamis**.

### A. Material Fisik Konstan (Tetap Sama di Semua Video)

* **Dark Matte Surface (Chassis / Frame):** `#1E2028` – `#31343D`, dilengkapi *inner top-edge bevel* `1 px rgba(255,255,255,0.10)` dan sudut `12–16 px` agar terasa seperti objek fisik berdimensi.
* **Dormant vs. Active UI Card:**
  * *Dormant / Unpowered:* Opasitas redup (`0.35–0.50`), permukaan gelap/kusam (`#1C1E26` – `#2B2D36`), tanpa cahaya.
  * *Active / Powered:* Permukaan menyala terang (`#F6F5F0` atau `#FFFFFF`) dengan bayangan berlapis lembut (`0 20px 50px rgba(0,0,0,0.42)`) dan *outer glow* tipis mengikuti warna aksen.
* **Tactile Accents & Highlights:** Gunakan detail fisik ringan sesuai objek — seperti tekstur garis/anyaman pada konektor, celah slot dengan *inner shadow*, indikator LED kecil, dan bingkai fokus sudut terputus (*corner L-brackets*) untuk item terpilih.

### B. Slot Warna Dinamis (Disesuaikan per Topik/Brand Video)

Tentukan 1 set warna ini di awal setiap produksi video, lalu kunci konsisten dari scene pertama sampai terakhir:

| Token | Peran | Aturan Pemilihan |
| :--- | :--- | :--- |
| `accent.primary` | Warna identitas utama video (konektor aktif, highlight utama, tombol/indikator menyala) | Pilih 1 warna berkarakter sesuai topik (misal: warm coral/amber, cobalt blue, emerald, atau violet) |
| `accent.secondary` | Warna pendukung untuk pembeda kategori atau elemen interaktif kedua | Pilih warna komplementer atau analog yang kontras terhadap latar gelap |
| `status.positive` | Status berhasil, centang, performa optimal, pertumbuhan (`#10B981` / `#34A368`) | Tetap konsisten secara semantik di semua video |
| `status.warning` | Peringatan, proses berjalan, perhatian (`#F59E0B` / `#E5BC6B`) | Tetap konsisten secara semantik di semua video |
| `status.negative` | Masalah, overload, error, penolakan, penurunan (`#EF4444` / `#EE6A50`) | Tetap konsisten secara semantik di semua video |

### C. 5 Mood Latar Belakang Prosedural Universal (Pilih per Konteks Scene)

| Mood Scene | Karakter Warna | Pola Gerak Layer 1 | Cocok Untuk |
| :--- | :--- | :--- | :--- |
| **Warm Energy / Spotlight** | Gelap hangat (`#1A1410`) + radial glow `accent.primary` | Partikel debu cahaya melayang lambat + glow bernapas | Hook pembuka, momen solusi, energi/aktivasi |
| **Deep Space / Hub** | Gelap dingin (`#101222` → `#242640`) | Partikel mikro/bokeh berkedip lembut + garis orbit halus | Konsep besar, ekosistem, koneksi antar elemen |
| **Structured / Analytical** | Gelap teknis (navy/teal/slate) + vignette | Grid arsitektur (`32–48 px`) atau jalur garis dengan pulsa cahaya berjalan | Analisis data, sistem kerja, perbandingan, audit |
| **Bold Tactile Contrast** | Warna `accent.primary` solid dengan *subtle grain/dot texture* | Tekstur permukaan halus + pergerakan *micro-parallax* | Kontras tinggi untuk objek hardware/kartu gelap |
| **Tension / Problem** | Gelap marun/charcoal (`#1C1111` → `#4A1D1B`) | Kabut gelap berdenyut + efek percikan/getar halus | Masalah, kesalahan umum, overload, bottleneck |

## 5. Katalog Pola Interaksi Taktil Universal (Concept-to-Motion Mapping)

Antigravity memilih pola interaksi berdasarkan **fungsi pesan dalam narasi** — berlaku untuk topik apa pun:

1. **Connect & Power-Up** *(Integrasi, Kolaborasi, Solusi Tersambung, Sumber Daya)*
   * Konektor/kabel bergerak masuk dengan *spring* menuju kartu atau objek yang awalnya redup (*dormant*). Saat tersambung, muncul kilatan/percikan singkat (`120 ms`), *micro-recoil* (`3–5 px`), lalu seluruh permukaan objek menyala terang (*powered*).
2. **Overload & Clutter Surge** *(Kebanyakan Pilihan, Masalah Rumit, Bottleneck, Distraksi)*
   * Banyak jalur/objek gelap bergerak bergoyang (*sine-wave sway*) lalu menumpuk sekaligus ke satu wadah hingga memicu percikan *status.negative* dan getaran tidak stabil.
3. **Scan & Live Extraction** *(Analisis, Audit, Membongkar Fakta, Memeriksa Daftar/Dokumen)*
   * Garis sinar horizontal bercahaya (*scan beam*) menyapu sebuah daftar, dokumen, atau struktur dari atas ke bawah. Setiap baris yang terlewati langsung memicu reaksi: centang hijau, sorotan warna (*highlight*), atau badge ringkasan yang keluar ke samping.
4. **Toggle Control Panel** *(Checklist, Langkah Persiapan, Mengaktifkan Strategi/Fitur)*
   * Panel matte gelap berisi deretan saklar mekanis yang menjepret ke posisi ON satu per satu (*stagger `180–250 ms`*), menyalakan lampu indikator dan mengaktifkan kartu/item di sebelahnya.
5. **Slot Insertion / Processing** *(Input-Proses-Output, Menerapkan Sistem, Memasukkan Elemen Kunci)*
   * Kartu atau blok modul melakukan *anticipation lift* singkat (`8–12 px`), lalu meluncur mulus masuk ke dalam celah slot berbayangan hingga terpotong rapi oleh *mask*.
6. **Grid Filter & Reticle Lock** *(Kurasi, Memilih Opsi Terbaik, Penyaringan)*
   * Grid berisi banyak tile redup (`3 × 3` atau `4 × 4`). Hanya 2–4 tile terpilih yang terangkat (*scale `1.0 → 1.08`*), menyala terang, dan dikunci oleh bingkai sudut terputus (*corner reticle brackets*) secara berurutan.
7. **Traceable Callout & Connector** *(Menjelaskan Alasan "Kenapa", Bukti, Sebab-Akibat)*
   * Garis kurva *bezier* ditarik hidup (*draw-on*) dari satu titik sumber/data menuju kartu tag atau penjelasan di bawah/sampingnya sambil menyorot bagian sumber yang relevan.
8. **Analog Gauge & Live Meter** *(Performa, Kecepatan, Skor, Risiko, Pertumbuhan)*
   * Dial meteran atau progress bar taktil dengan rentang warna gradien; jarum/indikator menyapu cepat dengan *spring overshoot* halus hingga berhenti di angka target, diikuti *pulse glow*.
9. **Container Unpack / Fan-Out** *(Membongkar Isi, Breakdown Struktur, Mengurai Topik)*
   * Wadah tertutup (folder, kotak, atau kartu induk) diklik atau ditekan, penutupnya sedikit terbuka miring, lalu 3–5 item di dalamnya meluncur keluar membentuk kipas (*radial fan-out*).
10. **State Flip / Comparison** *(Before-After, Cara Lama vs. Cara Baru, Transformasi)*
    * Dua objek/sisi berdampingan atau satu objek yang berganti kondisi secara fisik (berputar/bergeser dengan *spring*) dari kondisi bermasalah (redup/merah) ke kondisi optimal (terang/aktif).

## 6. Fisika Animasi, Timing & Easing Curves

Seluruh gerakan harus terasa **berbobot, presisi, dan responsif (*tactile spring physics*)** — bukan linear kaku dan bukan memantul kartun berlebihan.

| Preset Motion | Curve / Spring Spec | Durasi Referensi | Penggunaan |
| :--- | :--- | :--- | :--- |
| **Snappy Connect / Pop** | `spring(mass: 1, stiffness: 260, damping: 20)` atau `cubic-bezier(0.22, 1, 0.36, 1)` | `220 – 320 ms` | Konektor menancap, tile terpilih, kartu muncul |
| **Mechanical Snap** | `spring(mass: 0.8, stiffness: 420, damping: 26)` | `100 – 160 ms` | Saklar toggle, klik kursor, *recoil* benturan |
| **Smooth Slide / Insert** | `cubic-bezier(0.4, 0, 0.2, 1)` | `300 – 450 ms` | Kartu masuk slot, unpack wadah, perpindahan daftar |
| **Scan Sweep** | `linear` atau `cubic-bezier(0.25, 0.1, 0.25, 1)` | `800 – 1400 ms` | Sinar pemindai menyapu daftar, dokumen, atau struktur |
| **Gauge / Meter Sweep** | `spring(mass: 1.2, stiffness: 140, damping: 14)` | `500 – 750 ms` | Jarum meteran atau indikator skor dengan *overshoot* halus |
| **Impact Spark / Flare** | `ease-out` (scale `0.2 → 1.4`, opacity `1 → 0`) | `120 – 220 ms` | Percikan cahaya, kilatan dampak, *ripple* klik |
| **Ambient Drift / Sway** | `sin(t)` kontinu | Loop `3 – 6 detik` | Partikel latar, ayunan konektor, *micro-parallax* |

### Pacing & Transisi Antar-Scene

* **Durasi Scene Ideal:** `1.5 – 3.5 detik` per beat visual (padat, fokus pada 1 aksi mekanis per scene).
* **Transisi:** Gunakan **hard cut bersih** yang mengikuti ketukan narasi, atau **kinetic match-cut** (gerakan akhir scene sebelumnya disambung langsung oleh gerakan awal scene berikutnya). Hindari transisi *spin* atau *wipe* klise.
* **Stagger Interval:** Untuk elemen berurutan (saklar, tile, baris scan, kartu), gunakan jeda `120 – 220 ms` per item agar alur sebab-akibat terbaca jelas.

## 7. Checklist Wajib & Anti-Patterns untuk Antigravity

### WAJIB DILAKUKAN (DO)

* Bangun setiap visual sebagai **komponen prosedural yang bisa digerakkan per bagian** (SVG terstruktur, DOM layers, atau Canvas) — bukan gambar statis yang hanya diberi zoom/fade.
* Jalankan **minimal 2 lapis gerak bersamaan** di setiap scene: 1 aksi utama (*hero action*) + 1 gerak sekunder/atmosfer (*living backdrop* atau *idle motion*).
* Pastikan setiap interaksi menampilkan **perubahan state yang jelas** (*dormant → active*, *unscanned → verified*, *closed → unpacked*).
* Pastikan `Locked Split` dan `Smooth Split` memanggil **komponen rig, sistem material, warna aksen, dan preset spring yang sama persis**, hanya berbeda pada *viewport wrapper* (`960 px` vs `1920 px`).

### DILARANG (DON'T)

* Jangan membuat kartu statis pasif yang hanya muncul lewat *fade-in* tanpa aksi fisik atau sebab-akibat.
* Jangan memakai latar belakang solid datar tanpa tekstur, grid, partikel, atau pulsa bergerak.
* Jangan membiarkan layar membeku (*dead hold*) setelah animasi masuk selesai; pertahankan *idle motion* halus sampai scene berakhir.
* Jangan mencampur gaya ilustrasi datar kartun dengan gaya material taktil; jaga konsistensi *bevel*, *shadow*, dan *glow* dari awal sampai akhir video.