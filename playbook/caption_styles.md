# Caption Styles Playbook (4 Presets)

Mengacu pada standar tipografi modern **Single-Line (1 Baris Bersih)** dengan custom fonts dari `assets/fonts/` (`PlusJakartaSans-ExtraBold.ttf`, `Inter-Bold.ttf`, `InstrumentSerif-Italic.ttf`):
- **Single-Line Bersih**: Maksimal 3–4 kata per tampilan dalam **1 baris utuh** (dilarang menumpuk 2 baris atau memotong simbol `%`/angka dari katanya).
- **Safe-Zone Bawah (`Y = 76%–82%`)**: Diposisikan di area aman bawah agar tidak pernah menutupi mulut atau dagu pembicara (atau `Y = 70%–76%` untuk mode kapsul Glassmorphism).
- **Tanpa Ghost Watermark**: Layar bersih tanpa watermark teks latar.

## Presets

### Modern Creator Bold
- id: modern-bold
- name: Modern Creator Bold
- motionEffect: modern-bold
- font: Plus Jakarta Sans
- fontSize: 66
- primaryColor: #FFFFFF
- highlightColor: #FFFFFF
- outlineColor: #000000
- outlineWidth: 0
- accent: #FFFFFF
- position: bottom
- safeZoneY: 76%-82%
- description: PlusJakartaSans-ExtraBold 66px, letter-spacing -1.5px, putih #FFFFFF dengan soft drop shadow dan animasi spring pop halus (scale 0.85 -> 1.03 -> 1.0).

### Editorial Sans + Serif
- id: editorial-mix
- name: Editorial Sans + Serif
- motionEffect: editorial-mix
- font: Inter
- fontSize: 62
- primaryColor: #FFFFFF
- highlightColor: #FFFFFF
- outlineColor: #000000
- outlineWidth: 0
- accent: #FFFFFF
- position: bottom
- safeZoneY: 76%-82%
- description: Inter-Bold 62px untuk kata biasa dipadukan dengan InstrumentSerif-Italic 72px khusus kata kunci dalam satu baris yang sama, animasi smooth slide-up + blur-in (0.25s).

### CapCut Smooth Highlight
- id: kinetic-highlight
- name: CapCut Smooth Highlight
- motionEffect: kinetic-highlight
- font: Plus Jakarta Sans
- fontSize: 66
- primaryColor: #FFFFFF
- highlightColor: #FFFFFF
- outlineColor: #000000
- outlineWidth: 0
- accent: #FFFFFF
- position: bottom
- safeZoneY: 76%-82%
- description: PlusJakartaSans-ExtraBold 66px, 3-4 kata dalam 1 baris dengan efek sorotan halus (scale 1.12x + soft glow) yang berpindah mengikuti kata yang diucapkan.

### Glassmorphism
- id: glassmorphism
- name: Glassmorphism
- motionEffect: modern-bold
- font: Plus Jakarta Sans
- fontSize: 50
- primaryColor: #FFFFFF
- highlightColor: #9CEE23
- outlineColor: #0B0D18
- outlineWidth: 0
- accent: #9CEE23
- position: bottom
- safeZoneY: 70%-76% (pill)
- description: Rounded Glassmorphic Pill Captions (border-radius 14px, translucency 0.52, top specular rim & sheen), Plus Jakarta Sans ExtraBold 50px putih #FFFFFF dengan face-anchored camera.
