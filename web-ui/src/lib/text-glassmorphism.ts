import { formatAssTime, hexToAssColor, type TextMotionConfig } from "./text-motion";

function escapeAssText(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/\{/g, "\\{").replace(/\}/g, "\\}").replace(/\r?\n/g, "\\N");
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

/**
 * Glassmorphism Text Style ASS builder (Hermes / CUA style_guideline_hermes_cua_video.md):
 * - Inter 42px (scaled) #FFFFFF on dark translucent box rgba(0,0,0,0.75) (BorderStyle=3, Outline=14)
 * - Keyword highlight in Amber Gold (#E5A93C) or Tech Blue (#4F7DF3)
 * - Positioned at split-screen seam Y=960px (50% H) in Talking Head 50:50 mode,
 *   or Y=76%-85% H in Dual Video / Text Only mode.
 */
export function buildAssFromGlassmorphismText(
  config: TextMotionConfig,
  width = 1080,
  height = 1920,
  options?: {
    isTalkingHeadSplit?: boolean;
    splitDemoRanges?: Array<{ start: number; end: number }>;
  },
): string {
  const scaleFactor = height / 1920;
  // Visual compensation for libass so 42-46px reads crisp and legible
  const fontSize = Math.round(44 * 1.28 * scaleFactor);
  const whiteAss = hexToAssColor("#FFFFFF", 0);
  const amberAss = hexToAssColor("#E5A93C", 0);
  // rgba(0, 0, 0, 0.75) -> ASS alpha = 64 (0x40)
  const glassBoxAss = hexToAssColor("#000000", 64);
  const safeMarginLR = Math.round(width * 0.06);
  const safeMarginV = Math.round(height * 0.14);
  const splitRanges = options?.splitDemoRanges ?? [];
  const isTHSplit = options?.isTalkingHeadSplit === true;

  const lines: string[] = [
    "[Script Info]",
    "Title: ReelCraft Glassmorphism Captions (Hermes CUA)",
    "ScriptType: v4.00+",
    `PlayResX: ${width}`,
    `PlayResY: ${height}`,
    "WrapStyle: 2",
    "ScaledBorderAndShadow: yes",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    // BorderStyle=3 renders a clean translucent dark box behind text using OutlineColour
    `Style: GlassBox,Inter,${fontSize},${whiteAss},${amberAss},${glassBoxAss},${glassBoxAss},-1,0,0,0,100,100,0,0,3,14,0,5,${safeMarginLR},${safeMarginLR},${safeMarginV},1`,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ];

  const cx = Math.round(width / 2);
  const slideOffset = Math.round(18 * scaleFactor);
  const easeCubic = (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
  const splitPAt = (tSec: number): number => {
    let best = 0;
    for (const r of splitRanges) {
      if (tSec >= r.start && tSec <= r.end) {
        const pIn = clamp((tSec - r.start) / 0.42, 0, 1);
        const pOut = clamp((r.end - tSec) / 0.42, 0, 1);
        best = Math.max(best, easeCubic(Math.min(pIn, pOut)));
      }
    }
    return best;
  };

  for (const ev of config.events) {
    const startTs = formatAssTime(ev.start);
    const endTs = formatAssTime(ev.end);
    const midT = (ev.start + ev.end) * 0.5;
    const splitP = splitPAt(midT);
    const cy = isTHSplit
      ? Math.round(height * 0.5) // Y = 960px split-screen seam
      : Math.round(height * (0.76 + (0.85 - 0.76) * splitP));

    let bodyText = "";
    if (Array.isArray(ev.words) && ev.words.length > 0) {
      bodyText = ev.words
        .map((w) => {
          const safeW = escapeAssText(w.text);
          if (w.highlight) {
            return `{\\c${amberAss}}${safeW}{\\c${whiteAss}}`;
          }
          return safeW;
        })
        .join(" ");
    } else {
      bodyText = escapeAssText(ev.text);
    }

    lines.push(
      `Dialogue: 1,${startTs},${endTs},GlassBox,,0,0,0,,{\\an5\\q2\\fad(100,80)\\move(${cx},${cy + slideOffset},${cx},${cy},0,250)}${bodyText}`,
    );
  }

  return lines.join("\n") + "\n";
}
