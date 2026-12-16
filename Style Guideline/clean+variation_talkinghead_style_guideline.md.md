# STYLE_GUIDELINE_STYLE2.md — OS Desktop & AI Workflow Motion Blueprint
**Reverse-Engineered Source:** `assets/video-reference/REFERENCE 2.mp4`  
**Target Medium:** 9:16 Vertical Short-Form Video (TikTok / Instagram Reels / YouTube Shorts)  
**Visual Identity:** Modern OS Desktop UI (Windows 11 / macOS Fluent-Glass) + Interactive Product Workflow + Talking-Head Compositing  
**Extraction & Analysis Engine:** REA (`morluto/rea`) + FFmpeg Scene Probe, Spectrogram & High-Precision Colorimetry  
**Engine Compatibility:** HyperFrames (HTML/CSS/GSAP) & Remotion (React/TypeScript/Pure Frame Functions)

---

## 1. Technical Baseline & Master Specifications

| Parameter | Measured Reference Value | Standard Master Target (Production) |
|---|---|---|
| **Canvas Dimensions** | 720 × 1280 px | 1080 × 1920 px (FHD 9:16) or 720 × 1280 (1:1 Native) |
| **Aspect Ratio** | 9:16 Vertical (`0.5625`) | 9:16 Vertical (`0.5625`) |
| **Frame Rate** | 30.000 fps (CFR) | 30.000 fps (or 60.000 fps with 2x frame math) |
| **Total Duration** | 44.180 s (1325 frames) | 1325 frames @ 30fps / 2650 frames @ 60fps |
| **Color Space** | ITU-R BT.709, YUV420p, TV range | Rec.709 sRGB Gamma 2.2 |
| **Audio Loudness** | Integrated: -14.1 LUFS, LRA: 2.2 LU | Master Target: -14.0 to -15.0 LUFS, Max Volume: -0.7 dB |
| **Visual Cadence** | ~1.65 s per visual beat / UI action | 36–54 frames per major scene / interaction beat |
| **Visual Architecture** | Multi-Layered OS Desktop Workspace | Stage Background + Window Layer + Cursor + Floating HUD Pill + Captions |

---

## 2. Color System & Exact Hex Tokens

The visual style blends an airy, optimistic **Light OS Desktop Theme** (Fluent Sky-Blue) with **Anthropic Claude Ivory Warmth**, punctuated by **Coral Red** corrective marks, **Azure Sky-Blue** badges, and **Graphite Obsidian** floating HUD elements.

```text
┌────────────────────────────────────────────────────────────────────────┐
│ DESKTOP OS & WORKSPACE ENVIRONMENT                                    │
│  [#F5F9FC] Desktop Highlight │  [#C2D8F2] Desktop Sky-Blue             │
│  [#EAEFF8] Taskbar Frosted   │  [#4384D0] Blueprint Grid Accent (8%)  │
├────────────────────────────────────────────────────────────────────────┤
│ APPLICATION WINDOWS & CARDS                                            │
│  [#FAF7F2] Claude Warm Ivory │  [#DF815E] Claude Terracotta Starburst  │
│  [#FFFFFF] Pure Card White   │  [#E5E0D8] Window Inset Border          │
├────────────────────────────────────────────────────────────────────────┤
│ INTERACTION ACCENTS & HUD                                              │
│  [#2F93DA] Azure Step Badge  │  [#D26166] Coral Red Strike / Marker    │
│  [#1A1B23] Dark Obsidian HUD │  [#2BAA55] Terminal Emerald Progress    │
│  [#F3BDBB] Silence Gap Pink  │  [#2563EB] CTA Action Button Blue       │
└────────────────────────────────────────────────────────────────────────┘
```

### 2.1 Color Tokens & Sampling Matrix

| Category | Token Name | Hex Code | RGB | Alpha / Usage Description |
|---|---|---|---|---|
| **Desktop Background** | `color-os-bg-top` | `#F5F9FC` | `rgb(245, 249, 252)` | Top-left specular gradient highlight of desktop wallpaper |
| **Desktop Ambiance** | `color-os-bg-bottom` | `#C2D8F2` | `rgb(194, 216, 242)` | Bottom-right sky-blue atmosphere of desktop wallpaper |
| **Blueprint Grid** | `color-os-grid` | `#4384D0` | `rgba(67, 132, 208, 0.08)` | Subtle 40px grid lines over desktop & split-screen |
| **OS Taskbar** | `color-taskbar-bg` | `#EAEFF8` | `rgba(234, 239, 248, 0.85)` | Bottom frosted dock bar (`backdrop-filter: blur(24px)`) |
| **Taskbar Border** | `color-taskbar-border`| `#D8E2F0` | `rgb(216, 226, 240)` | 1px top stroke separating dock from desktop |
| **Claude Window Canvas**| `color-claude-canvas` | `#FAF7F2` | `rgb(250, 247, 242)` | Warm off-white ivory body of Claude Code window |
| **Claude Header Bar** | `color-claude-header` | `#F2ECE4` | `rgb(242, 236, 228)` | Subdued beige window title bar |
| **Claude Brand Accent**| `color-claude-orange` | `#DF815E` | `rgb(223, 129, 94)` | Terracotta starburst glyph and send button |
| **Prompt Input Box** | `color-prompt-box` | `#FFFFFF` | `rgb(255, 255, 255)` | Pure white floating input card with subtle border `#E5E0D8` |
| **Step Diamond Badge** | `color-badge-blue` | `#2F93DA` | `rgb(47, 147, 218)` | Vibrant azure blue rounded diamond badge |
| **Badge Number Text** | `color-badge-text` | `#FFFFFF` | `rgb(255, 255, 255)` | Centered bold numeral in step badge |
| **Red Strike / Circle**| `color-strike-red` | `#D26166` | `rgb(210, 97, 102)` | Animated hand-drawn marker stroke over Premiere icon |
| **Floating HUD Pill** | `color-hud-pill-bg` | `#1A1B23` | `rgba(26, 27, 35, 0.88)` | Obsidian glassmorphic pill (`backdrop-filter: blur(20px)`) |
| **HUD Pill Border** | `color-hud-border` | `#FFFFFF` | `rgba(255, 255, 255, 0.12)`| 1px translucent perimeter border |
| **HUD Step Label** | `color-hud-subtext` | `#94A3B8` | `rgb(148, 163, 184)` | Uppercase tracked step category (`LANGKAH 1 / 2 / 3`) |
| **Terminal Canvas** | `color-term-bg` | `#1F1E1C` | `rgb(31, 30, 28)` | Dark warm graphite card for CLI execution |
| **Terminal Progress** | `color-term-green` | `#2BAA55` | `rgb(43, 170, 85)` | Neon emerald green progress bar & checkmarks |
| **Waveform Blueprint** | `color-wave-bg` | `#5192DC` | `rgb(81, 146, 220)` | Azure blueprint upper section during audio cut demo |
| **Waveform Silence Gap**| `color-wave-gap` | `#F3BDBB` | `rgba(243, 189, 187, 0.60)`| Salmon-pink highlight boxes marking silence / pauses |
| **Waveform Audio Bars**| `color-wave-bars` | `#4384D0` | `rgb(67, 132, 208)` | Blue audio amplitude bars inside white card |
| **Outro Comment Pill** | `color-cta-pill-bg` | `#262628` | `rgba(38, 38, 40, 0.90)` | Bottom comment bar pill |
| **Outro Action Button**| `color-cta-button` | `#2563EB` | `rgb(37, 99, 235)` | Blue "Kirim" action pill button |
| **Outro Glow Ring** | `color-cta-ring` | `gradient` | `linear-gradient(135deg, #38BDF8, #818CF8, #F43F5E)` | Multi-color radiant outline circle |

---

## 3. Typography, Hierarchy & Text Treatment

### 3.1 Dual-Engine Type System
1. **System & Interface Grotesque:** `Inter`, `SF Pro Display`, or `system-ui`. Used for UI labels, taskbar items, file explorer captions, checklist steps, and video captions.
2. **Editorial Branding Serif:** `Newsreader`, `Cormorant Garamond`, or `Georgia`. Used specifically for the **"Claude Code"** title mark inside the window and subtle hero headers.
3. **Developer CLI Monospace:** `JetBrains Mono`, `Fira Code`, or `SF Mono`. Used for `$ npx remotion render`, timestamps, and progress statuses.

```text
┌──────────────────────────────────────────────────────────┐
│  LANGKAH 2                  <-- Sans Mono (12px / 0.12em)│
│  Transkrip & potong jeda    <-- Neo-Grotesque 700 (20px) │
├──────────────────────────────────────────────────────────┤
│           Claude Code       <-- Editorial Serif 500 (36px)│
│  How can I help you today?  <-- Sans Regular 400 (18px)  │
├──────────────────────────────────────────────────────────┤
│  $ npx remotion render      <-- Monospace 500 (16px)     │
│  ✓ hasil.mp4 selesai        <-- Monospace 500 (15px)     │
└──────────────────────────────────────────────────────────┘
```

### 3.2 Typographic Scale Table (Native 720 × 1280 Canvas)

| Role / Element | Font Family | Weight | Size (px / cqw) | Letter Spacing | Line Height | Color & Styling |
|---|---|---|---|---|---|---|
| **Spoken Captions** | Neo-Grotesque Sans | `600` (SemiBold) | `32px` (4.4cqw) | `-0.02em` | `1.20` | `#FFFFFF` with drop-shadow |
| **Captions Highlight** | Neo-Grotesque Sans | `800` (ExtraBold) | `34px` (4.7cqw) | `-0.02em` | `1.20` | Gradient `#38BDF8` to `#60A5FA` |
| **Claude Brand Title** | Editorial Serif | `500` (Medium) | `40px` (5.5cqw) | `-0.01em` | `1.10` | `#18181B` (Graphite dark) |
| **HUD Pill Step Category**| Sans / Micro | `700` (Bold) | `13px` (1.8cqw) | `+0.14em` | `1.00` | Uppercase `#94A3B8` |
| **HUD Pill Step Title**| Neo-Grotesque Sans | `700` (Bold) | `22px` (3.0cqw) | `-0.02em` | `1.15` | Pure White `#FFFFFF` |
| **Window Tabs (Chat/Code)**| Neo-Grotesque Sans | `500` (Medium) | `15px` (2.1cqw) | `0.00em` | `1.00` | Inactive `#64748B`, Active `#18181B` |
| **Chat Message Prompt**| Neo-Grotesque Sans | `500` (Medium) | `18px` (2.5cqw) | `-0.01em` | `1.30` | Charcoal `#1E293B` |
| **File Card Label** | Neo-Grotesque Sans | `400` (Regular) | `12px` (1.6cqw) | `-0.01em` | `1.10` | `#334155` below thumbnail |
| **Terminal CLI Code** | Monospace Code | `500` (Medium) | `16px` (2.2cqw) | `0.00em` | `1.40` | Muted white `#E2E8F0` & Green `#4ADE80` |
| **Checklist Task Item**| Neo-Grotesque Sans | `500` (Medium) | `17px` (2.3cqw) | `-0.01em` | `1.25` | `#1E293B` with green check badge |
| **CTA Placeholder** | Neo-Grotesque Sans | `500` (Medium) | `20px` (2.8cqw) | `-0.01em` | `1.00` | `#FFFFFF` with `#2563EB` button |

### 3.3 Text Shadows & Legibility Filters
- **Talking-Head Captions:**
  ```css
  filter: drop-shadow(0px 3px 10px rgba(0, 0, 0, 0.75));
  ```
- **HUD Glassmorphic Text:**
  ```css
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.40);
  ```
- **Terminal Glow:**
  ```css
  text-shadow: 0 0 8px rgba(74, 222, 128, 0.35);
  ```

---

## 4. Layout Architecture & Spatial Grid

The composition uses a **Dynamic 3-State Spatial Layout**:

```text
STATE A: FULL TALKING-HEAD     STATE B: OS DESKTOP WORKSPACE     STATE C: 50/50 SPLIT-SCREEN
┌────────────────────────┐      ┌────────────────────────┐      ┌────────────────────────┐
│                        │      │ [  HUD FLOATING PILL ] │      │  BLUEPRINT / GRAPHIC   │
│                        │      │┌──────────────────────┐│      │  ┌──────────────────┐  │
│      TALKING HEAD      │      ││ Claude Code Window   ││      │  │  Waveform Card   │  │
│    (Native Subject)    │ ===> ││                      ││ ===> │  └──────────────────┘  │
│                        │      ││                      ││      ├────────────────────────┤
│                        │      │└──────────────────────┘│      │                        │
│ [ Cara edit video ]    │      │ [Pr]  [Claude]  [Docs] │      │      TALKING HEAD      │
│                        │      │════ Taskbar Dock ══════│      │                        │
└────────────────────────┘      └────────────────────────┘      └────────────────────────┘
```

### 4.1 Coordinate Matrix (720 × 1280 Canvas)

| Visual Element | X Position | Y Position | Width | Height | Border Radius | Padding / Inset |
|---|---|---|---|---|---|---|
| **OS Desktop Canvas** | `0px` | `0px` | `720px` | `1280px` | `0px` | Fullscreen background |
| **Windows 11 Taskbar**| `160px` | `1240px` | `400px` | `40px` | `10px` | Centered dock icons |
| **Media Player Window**| `40px` | `180px` | `640px` | `620px` | `14px` | Carries talking-head video |
| **Claude Code Window**| `30px` | `160px` | `660px` | `900px` | `16px` | Inset padding `24px` |
| **File Explorer Window**| `60px` | `240px` | `600px` | `620px` | `12px` | 3×2 grid of reference cards |
| **Floating HUD Pill** | Centered (`80px`)| `140px` | `560px` | `68px` | `34px` (Pill) | Left: 16px, Right: 24px |
| **Step Diamond Badge** | `18px` in Pill | Centered (`14px`)| `40px` | `40px` | `8px` (Rotated 45°)| Inner number centered |
| **Prompt Input Box** | `45px` in Win | `760px` in Win | `570px` | `96px` | `16px` | Padding `16px 20px` |
| **Split-Screen Top** | `0px` | `0px` | `720px` | `640px` | `0px` | Blueprint graphic section |
| **Split-Screen Bottom**| `0px` | `640px` | `720px` | `640px` | `0px` | Native talking-head crop |
| **Terminal CLI Card** | `50px` in Win | `550px` in Win | `560px` | `90px` | `10px` | Padding `14px 18px` |
| **Outro Comment CTA** | `70px` | `810px` | `580px` | `64px` | `32px` (Pill) | Left icon to right button |

---

## 5. Motion Doctrine, Easing Curves & Timing

All animations must be **frame-pure** and deterministic: no unseeded `Math.random()`, no `Date.now()`, no CSS transitions in Remotion, and single paused GSAP timeline in HyperFrames.

### 5.1 Motion Taxonomy & Physic Parameters

| Motion Event | Character | GSAP Easing / Remotion Spring | Duration (30fps) | Duration (60fps) | Key Properties Animated |
|---|---|---|---|---|---|
| **Fullscreen to Window Shrink**| Snappy Decel | `power4.out` / `{ damping: 22, stiffness: 200 }` | `10 frames` (0.33s) | `20 frames` | `scale: 1.0 -> 0.88`, `y: 0 -> -60px`, `borderRadius: 0 -> 14px` |
| **Oversized Cursor Entry** | Smooth Swoop | `power3.out` / `{ damping: 18, stiffness: 140 }` | `14 frames` (0.47s) | `28 frames` | `x: 650 -> 266`, `y: 1100 -> 845` |
| **Cursor Click Tap** | Crisp Punch | `power2.inOut` (down) + `back.out(2)` (up) | `6 frames` (0.20s) | `12 frames` | `scale: 1.0 -> 0.84 -> 1.0` |
| **Red Strike-Through Draw** | Ink Flow | `power2.out` (linear dashoffset) | `8 frames` (0.27s) | `16 frames` | `strokeDashoffset: 100% -> 0%` |
| **Step Badge Diamond Pop** | Bouncy Spring | `back.out(1.8)` / `{ damping: 12, stiffness: 280 }`| `12 frames` (0.40s) | `24 frames` | `scale: 0.0 -> 1.18 -> 1.0`, `rotation: -30deg -> 0deg` |
| **Floating HUD Pill Slide** | Weighty Glide| `expo.out` / `{ damping: 20, stiffness: 170 }` | `14 frames` (0.47s) | `28 frames` | `y: -90px -> 0px`, `opacity: 0 -> 1` |
| **Window Drag & Drop** | Parabolic Arc | `power2.inOut` with rotational sway | `18 frames` (0.60s) | `36 frames` | `x/y path`, `rotation: 0 -> -3.5deg -> 0`, `shadow: 8 -> 32px` |
| **File Drop Chip Ingest** | Suction Collapse| `back.in(1.5)` -> `power3.out` | `8 frames` (0.27s) | `16 frames` | `scale: 1.0 -> 0.2 -> 1.0`, `opacity: 1 -> 0 -> 1` |
| **Terminal Progress Fill** | Steady Compute| `power1.inOut` (smooth bar fill) | `26 frames` (0.87s) | `52 frames` | `width: 0% -> 100%` |
| **Checklist Cascade Item**| Cascading Drop| `power3.out` (stagger 4 frames) | `8 frames per item`| `16 frames` | `y: 15px -> 0px`, `opacity: 0 -> 1`, `scale: 0.95 -> 1.0` |
| **Split-Screen Horizontal Wipe**| Clean Snip | `power4.out` / `{ damping: 24, stiffness: 220 }` | `9 frames` (0.30s) | `18 frames` | `clipPath: inset(0 0 100% 0) -> inset(0)` |

### 5.2 Cursor Choreography Blueprint
Following the repo's `oversized-cursor` doctrine:
1. **Size:** 48px height, rendered with white fill `#FFFFFF` and 2.5px crisp black border `#000000`.
2. **Off-Screen Law:** Always enters from outside viewport (bottom right quadrant), never spawns out of thin air.
3. **Tip-Targeting:** The hotspot is the very tip `(0, 0)` matching the target icon's visual center.
4. **Click-Ignites-Motion:** On frame of click release (frame 3 of tap), immediately ignite the next event (e.g. red strike drawing, app window opening).

---

## 6. Transitions, Seam Craft & Visual Continuity

### 6.1 The Seam Continuity Chain
The video maintains continuous spatial engagement across all 44 seconds:
1. **Scene 1 -> 2 (02.50s):** Fullscreen talking head **scales down** into the `Media Player` window. The background does NOT cut; the desktop wallpaper is already present behind it, eliminating any white or black flash.
2. **Scene 2 -> 3 (08.63s):** Claude app launch causes a rapid camera punch-in to the talking head, introducing the 3 floating diamond badges.
3. **Scene 3 -> 4 (11.83s):** Match-cut to Claude Code desktop window. The diamond badges morph/dissolve into the step header.
4. **Scene 4 -> 5 (21.36s):** Split-screen reveal: Upper half wipes down showing the blueprint waveform graphic, lower half anchors the talking head.
5. **Scene 5 -> 6 (26.60s):** Return to Claude Code window with step 3 HUD pill persistent at top, showing prompt submission and terminal progress.
6. **Scene 6 -> 7 (37.70s):** The rendered video playing inside the small PiP card expands smoothly back to fullscreen talking head for the call-to-action.

### 6.2 Opaque Stage Ground Guard (`seam-craft`)
- **Stage Ground:** Root container `#root` or Remotion `<AbsoluteFill>` must ALWAYS set:
  ```css
  background-color: #0F1115; /* Fallback opaque black */
  ```
- **Desktop Background:** Rendered inside a dedicated layer with explicit background:
  ```css
  background: radial-gradient(circle at 30% 20%, #F5F9FC 0%, #C2D8F2 100%);
  ```
- **No Mid-Transition Opacity Dip:** During cross-cuts, never fade both outgoing and incoming scenes below 100% combined opacity.

---

## 7. VFX, Texture & Post-Processing Details

| VFX Layer | Implementation Details | Target Look / Intensity |
|---|---|---|
| **Fluent Glass Blur** | `backdrop-filter: blur(20px) saturate(160%)` | Apple/Windows frosted glass on taskbar & HUD pill |
| **Window Drop Shadow** | `box-shadow: 0 20px 50px -10px rgba(0, 15, 40, 0.18)` | Deep, diffuse ambient occlusion for floating windows |
| **Blueprint Grid Texture**| SVG pattern `40px` repeat, stroke `rgba(67, 132, 208, 0.08)` | Technical engineering / precision AI aesthetic |
| **Hand-Drawn Strike Path**| SVG path with jitter/round cap, `stroke-width: 4px` | Human correction / pen marker feel over Adobe logo |
| **Terminal Green Glow** | `box-shadow: 0 0 12px rgba(43, 170, 85, 0.45)` | High-tech CLI render progress bar |
| **Motion Blur on Drag** | Frame-blended vector stretch (`filter: blur(x, y)`) | Realistic velocity on file drag-and-drop |
| **Outro Ring Glow** | Multi-stop conic/linear gradient with `filter: blur(4px)` | Premium iOS Siri / AI Assistant glow motif |

---

## 8. Audio, Pacing Rhythm & SFX Inventory

### 8.1 Measured Soundscape Metrics
- **Integrated Loudness:** `-14.1 LUFS` (High punch, modern voice-driven reel standard).
- **Loudness Range (LRA):** `2.2 LU` (Heavily compressed, broadcast-grade speech uniformity).
- **True Peak:** `-0.7 dB` (No clipping, maximum headroom preservation).
- **Speech Cadence:** Energetic, rapid-fire Indonesian narration with trimmed breath pauses (`0.10s–0.15s` silence intervals).

### 8.2 SFX Library & Timestamp Synchronization

| Timestamp (s) | Event / Visual Trigger | SFX Name | Audio Signature & Frequency Profile |
|---|---|---|---|
| **02.60s** | Fullscreen shrinks to window | `sfx_window_minimize.wav` | Soft pneumatic whoosh (`250Hz - 800Hz`, -12dB) |
| **05.20s** | Cursor clicks Premiere Pro | `sfx_mouse_click.wav` | Crisp mechanical switch click (`3.8kHz`, -8dB) |
| **05.40s** | Red line strikes through icon | `sfx_marker_scratch.wav` | Dry marker pen friction scratch (`1.2kHz - 4kHz`) |
| **07.60s** | Cursor double-clicks Claude | `sfx_double_click.wav` | Double rapid tactile click (`3.8kHz`, 40ms interval) |
| **08.80s** | Step 1, 2, 3 diamond badges pop| `sfx_pop_stagger.wav` | Three pitch-rising wooden pops (`440Hz -> 554Hz -> 659Hz`) |
| **16.20s** | File selection marquee | `sfx_card_select.wav` | Subtle paper card slide tick |
| **18.40s** | Files drop into input box | `sfx_drop_chime.wav` | Water bubble / droplet snap (`1.1kHz`, -10dB) |
| **28.20s** | Claude response message arrives| `sfx_msg_pop.wav` | Soft UI bubble notification |
| **34.20s** | Checklist green checkmarks pop | `sfx_check_tick.wav` | Crisp tactile switch tick on each item |
| **37.20s** | Terminal progress bar hits 100%| `sfx_render_done.wav` | High chime ascending bell tone (`C6 -> G6`) |
| **41.20s** | "FlowMaster" glowing keyword | `sfx_sparkle_hit.wav` | Subtle shimmering synth sparkle |
| **43.00s** | Outro comment CTA pill entry | `sfx_pill_slide.wav` | Deep bass whoosh with gentle tap |

---

## 9. Engine Mapping Recommendation

### 9.1 Remotion (`remotion/src/engine/`) Implementation
Remotion is the **primary recommended engine** for replicating this style due to its native handling of nested React components, frame-pure springs, and video PiP compositing:

```tsx
// Structure of Remotion Master Composition for Style 2
<AbsoluteFill style={{ backgroundColor: "#0F1115" }}>
  {/* Layer 1: Desktop OS Background (Blueprint Grid + Sky Gradient) */}
  <DesktopEnvironment frame={frame} />

  {/* Layer 2: Main Application Windows (Media Player / Claude Code) */}
  <Sequence from={0} durationInFrames={75}>
    <MediaPlayerWindow frame={frame}>
      <OffthreadVideo src={talkingHeadSrc} />
    </MediaPlayerWindow>
  </Sequence>

  <Sequence from={75} durationInFrames={600}>
    <ClaudeCodeWindow frame={frame} activeStep={activeStep}>
      {/* File Explorer overlay, Chat Messages, Terminal */}
      <FileExplorerModal frame={frame} />
      <TerminalExecutionCard frame={frame} progress={renderProgress} />
    </ClaudeCodeWindow>
  </Sequence>

  {/* Layer 3: Split Screen Blueprint Demo */}
  <Sequence from={675} durationInFrames={180}>
    <SplitScreenWaveform frame={frame} videoSrc={talkingHeadSrc} />
  </Sequence>

  {/* Layer 4: Interactive HUD Layer (Diamond Badges, Floating Pills, Cursors) */}
  <FloatingStepPill frame={frame} stepNumber={currentStep} title={stepTitle} />
  <OversizedCursor frame={frame} path={cursorPath} />
  <RedMarkerStrike frame={frame} triggerFrame={160} />

  {/* Layer 5: Spoken Word Captions & Outro CTA */}
  <CaptionsOverlay frame={frame} words={transcriptWords} />
  <OutroCommentPill frame={frame} triggerFrame={1250} />
</AbsoluteFill>
```

**Key Remotion Modules to Leverage:**
- `spring()` with `{ config: { damping: 14, stiffness: 220 } }` for floating badges and pills.
- `<OffthreadVideo>` for synchronous, seek-safe talking-head footage inside window frames.
- SVG `<path strokeDasharray={length} strokeDashoffset={...} />` for the animated red strike-through.
- `interpolate(frame, [start, end], [0, 100], { extrapolateRight: "clamp" })` for the terminal progress bar.

---

### 9.2 HyperFrames (`registry/` Blocks) Implementation
If authored in HyperFrames HTML/GSAP:
- **`registry/blocks/ui-window/`**: Use for Windows 11 / Claude Code window frames with title bars and buttons.
- **`registry/blocks/oversized-cursor/`**: Use for macOS cursor choreography (`data-cursor-target`, tip-targeting, click ignition).
- **`registry/blocks/blueprint-grid/`**: Background canvas grid with SVG pattern repetition.
- **`registry/blocks/terminal-box/`**: Monospace CLI card driving the emerald green progress bar via GSAP timeline.
- **`registry/blocks/glass-pill/`**: Floating dark obsidian HUD pill and outro comment CTA.

---

## 10. Summary Checklist for Coding Phase (1:1 Reproduction)

- [ ] **Background:** Radial gradient `#F5F9FC` to `#C2D8F2` with 40px blueprint grid (`rgba(67, 132, 208, 0.08)`).
- [ ] **Window Dimensions:** 660px width, 16px corner radius, warm ivory `#FAF7F2`, header `#F2ECE4`.
- [ ] **Cursor:** 48px height macOS pointer, entry from bottom-right, 6-frame click squash (`scale: 0.84`).
- [ ] **Strike Line:** Coral red `#D26166`, 4px stroke-width, drawn via `stroke-dashoffset` in 8 frames.
- [ ] **Step Badges:** Diamond squircle (45° rotate), `#2F93DA`, white bold numeral, bouncy entry.
- [ ] **Floating HUD Pill:** `#1A1B23` with 12% white border, top position `y: 140px`, pill shape (height 68px, radius 34px).
- [ ] **Terminal:** `#1F1E1C` background, `$ npx remotion render`, emerald green `#2BAA55` bar.
- [ ] **Waveform Card:** White card with `#4384D0` amplitude bars and `#F3BDBB` pink silence gap highlights.
- [ ] **Outro Pill:** Translucent carbon `#262628`, radiant gradient ring, blue `#2563EB` "Kirim" button.
- [ ] **Audio Sync:** Click SFX at 05.20s & 07.60s, Pop SFX at 08.80s, Chime SFX at 37.20s; master loudness at `-14.1 LUFS`.
