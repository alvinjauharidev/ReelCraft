import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync } from "node:fs";
import path from "node:path";
import { getAntigravityConfig } from "./env";
import {
  isJobStopped,
  registerAbortController,
  registerProcess,
  registerTempFile,
  unregisterAbortController,
} from "./job-registry";
import { REPO_ROOT } from "./paths";
import { parseTextMotionPresets, type TextMotionPreset } from "./playbooks";

export type MotionEffect =
  | "modern-bold"
  | "editorial-mix"
  | "kinetic-highlight"
  | "pop"
  | "fade-slide"
  | "kinetic-type"
  | "highlight-karaoke"
  | "glow-pulse"
  | "blur-reveal"
  | "dual-weight";
export type TextPosition = "bottom" | "center" | "top";

export interface TranscriptWord {
  text: string;
  start: number;
  end: number;
  probability?: number;
}

export interface TranscriptSegment {
  id: number;
  start: number;
  end: number;
  text: string;
  words?: TranscriptWord[];
}

export interface TranscriptData {
  duration: number;
  video?: { width?: number; height?: number; fps?: number };
  segments: TranscriptSegment[];
  words: TranscriptWord[];
}

export interface TextMotionWord {
  text: string;
  start: number;
  end: number;
  highlight?: boolean;
}

export interface TextMotionEvent {
  id: string;
  text: string;
  start: number;
  end: number;
  font?: string;
  fontSize?: number;
  color?: string;
  highlightColor?: string;
  outlineColor?: string;
  position?: TextPosition;
  motionEffect: MotionEffect;
  words?: TextMotionWord[];
}

export interface TextMotionConfig {
  schema: "reelcraft/text-motion@1";
  source: "llm" | "style-guideline-fallback";
  model: string;
  style: {
    font: string;
    fontSize: number;
    primaryColor: string;
    highlightColor: string;
    outlineColor: string;
    outlineWidth?: number;
    position: TextPosition;
    marginV: number;
  };
  events: TextMotionEvent[];
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function normalizeHex(hex: string | undefined, fallback: string): string {
  if (!hex) return fallback;
  const m = /^#?([0-9a-fA-F]{6})$/.exec(hex.trim());
  return m ? `#${m[1].toUpperCase()}` : fallback;
}

/** Convert #RRGGBB to ASS &HAABBGGRR */
export function hexToAssColor(hex: string, alpha = 0): string {
  const clean = normalizeHex(hex, "#FFFFFF").slice(1);
  const r = clean.slice(0, 2);
  const g = clean.slice(2, 4);
  const b = clean.slice(4, 6);
  const a = clamp(Math.round(alpha), 0, 255).toString(16).padStart(2, "0").toUpperCase();
  return `&H${a}${b}${g}${r}`;
}

export function formatAssTime(seconds: number): string {
  const s = Math.max(0, seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  const cs = Math.min(99, Math.round((s - Math.floor(s)) * 100));
  return `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
}

function extractStyleHints(guideline: string) {
  const accentMatch = /#([0-9a-fA-F]{6})/.exec(guideline);
  const fontMatch = /(Inter|Montserrat|Poppins|Roboto|Plus Jakarta Sans|Space Grotesk|DM Sans)/i.exec(guideline);
  const isCenter = /center|middle|kinetic/i.test(guideline);
  const isTop = /\btop\b/i.test(guideline) && !/bottom/i.test(guideline);
  const effect: MotionEffect = /karaoke/i.test(guideline)
    ? "highlight-karaoke"
    : /kinetic/i.test(guideline)
      ? "kinetic-type"
      : /slide/i.test(guideline)
        ? "fade-slide"
        : /glow/i.test(guideline)
          ? "glow-pulse"
          : "pop";

  return {
    font: fontMatch ? fontMatch[1] : "Inter",
    highlightColor: accentMatch ? `#${accentMatch[1].toUpperCase()}` : "#FDD663",
    position: (isCenter ? "center" : isTop ? "top" : "bottom") as TextPosition,
    effect,
  };
}

/** Merge detached symbol/punctuation tokens (e.g. "100" + "%") onto the preceding word. */
function mergeDetachedTokens(rawWords: TranscriptWord[]): TranscriptWord[] {
  const merged: TranscriptWord[] = [];
  for (const w of rawWords) {
    const t = w.text.trim();
    if (!t) continue;
    const isDetachedSymbol = /^[%.,!?;:)\]]+$/.test(t);
    if (isDetachedSymbol && merged.length > 0) {
      const prev = merged[merged.length - 1];
      prev.text = `${prev.text}${t}`;
      prev.end = Math.max(prev.end, w.end);
    } else {
      merged.push({ ...w, text: t });
    }
  }
  return merged;
}

/**
 * 1:1 strict mapping: when transcript.segments (UI captions) exist, each segment
 * becomes EXACTLY one caption block at its exact [start, end] without re-chunking.
 * Falls back to 2-4 word chunking only when segments are absent.
 */
function buildWordChunks(transcript: TranscriptData): Array<{ text: string; start: number; end: number; words: TranscriptWord[] }> {
  const segs = Array.isArray(transcript.segments) ? transcript.segments : [];
  if (segs.length > 0) {
    return segs
      .map((seg) => {
        const text = String(seg.text ?? "").trim();
        const start = Number(seg.start ?? 0);
        const end = Math.max(Number(seg.end ?? start + 0.3), start + 0.15);
        const segWords = Array.isArray(seg.words) ? mergeDetachedTokens(seg.words) : [];
        const wordsMatchesText =
          segWords.length > 0 &&
          segWords.map((w) => w.text).join(" ").trim() === text;
        const words: TranscriptWord[] = wordsMatchesText
          ? segWords
          : text
              .split(/\s+/)
              .filter(Boolean)
              .map((tok, idx, arr) => {
                const step = (end - start) / Math.max(1, arr.length);
                return {
                  text: tok,
                  start: Number((start + idx * step).toFixed(3)),
                  end: Number((start + (idx + 1) * step).toFixed(3)),
                };
              });
        return { text, start, end, words };
      })
      .filter((c) => c.text.length > 0);
  }

  const words = mergeDetachedTokens(Array.isArray(transcript.words) ? transcript.words : []);
  if (words.length === 0) {
    return [];
  }

  const chunks: Array<{ text: string; start: number; end: number; words: TranscriptWord[] }> = [];
  let buf: TranscriptWord[] = [];
  for (const w of words) {
    buf.push(w);
    const endsSentence = /[.!?]$/.test(w.text);
    const gap = buf.length > 1 ? w.start - buf[buf.length - 2].end : 0;
    if (buf.length >= 4 || endsSentence || gap > 0.6) {
      chunks.push({
        text: buf.map((x) => x.text).join(" "),
        start: buf[0].start,
        end: Math.max(buf[buf.length - 1].end, buf[0].start + 0.3),
        words: buf,
      });
      buf = [];
    }
  }
  if (buf.length > 0) {
    chunks.push({
      text: buf.map((x) => x.text).join(" "),
      start: buf[0].start,
      end: Math.max(buf[buf.length - 1].end, buf[0].start + 0.3),
      words: buf,
    });
  }
  return chunks;
}

export function buildFallbackTextMotion(
  transcript: TranscriptData,
  styleGuideline: string,
  model: string,
  preset?: TextMotionPreset | null,
): TextMotionConfig {
  const hints = extractStyleHints(styleGuideline);
  const chunks = buildWordChunks(transcript);
  const frameH = Number(transcript.video?.height || 1920);
  const scaleFactor = frameH / 1920;

  const isEditorial = /editorial-mix|Instrument\s*Serif/i.test(preset?.id || styleGuideline);
  const isKinetic = /kinetic-highlight|CapCut/i.test(preset?.id || styleGuideline);

  const defaultEffect: MotionEffect = preset?.motionEffect ?? (isEditorial ? "editorial-mix" : isKinetic ? "kinetic-highlight" : "modern-bold");
  const defaultFont = preset?.font ?? (defaultEffect === "editorial-mix" ? "Inter" : hints.font || "Plus Jakarta Sans");
  const defaultFontSize = preset?.fontSize ?? Math.round((defaultEffect === "editorial-mix" ? 62 : 66) * scaleFactor);
  const defaultPrimary = "#FFFFFF";
  const defaultHighlight = "#FFFFFF";
  const defaultOutline = "#000000";
  const defaultOutlineWidth = 0;
  // Safe-zone bottom Y = 76% - 82% (~21% margin from bottom)
  const defaultMarginV = Math.round(frameH * 0.21);

  const events: TextMotionEvent[] = chunks.map((chunk, idx) => {
    // Pick 1 impactful keyword per 3-4 word single-line chunk
    let bestIdx = Math.max(0, chunk.words.length - 1);
    let bestScore = -1;
    chunk.words.forEach((w, wIdx) => {
      const clean = w.text.replace(/[^a-zA-Z0-9%]/g, "");
      const score = (/[0-9%]/.test(clean) ? 10 : 0) + clean.length;
      if (score > bestScore) {
        bestScore = score;
        bestIdx = wIdx;
      }
    });

    const words: TextMotionWord[] = chunk.words.map((w, wIdx) => ({
      text: w.text,
      start: w.start,
      end: Math.max(w.end, w.start + 0.1),
      highlight: wIdx === bestIdx,
    }));

    return {
      id: `tm-${idx + 1}`,
      text: chunk.text,
      start: Number(chunk.start.toFixed(3)),
      end: Number(chunk.end.toFixed(3)),
      font: defaultFont,
      fontSize: defaultFontSize,
      color: defaultPrimary,
      highlightColor: defaultHighlight,
      outlineColor: defaultOutline,
      position: "bottom",
      motionEffect: defaultEffect,
      words,
    };
  });

  return {
    schema: "reelcraft/text-motion@1",
    source: "style-guideline-fallback",
    model,
    style: {
      font: defaultFont,
      fontSize: defaultFontSize,
      primaryColor: defaultPrimary,
      highlightColor: defaultHighlight,
      outlineColor: defaultOutline,
      outlineWidth: defaultOutlineWidth,
      position: "bottom",
      marginV: defaultMarginV,
    },
    events,
  };
}

export async function generateTextMotionConfig(params: {
  jobId: string;
  transcript: TranscriptData;
  styleGuideline: string;
  model?: string;
  textMotionPresetId?: string;
}): Promise<TextMotionConfig> {
  const { jobId, transcript, styleGuideline, textMotionPresetId } = params;
  const { baseUrl, apiKey, defaultModel } = getAntigravityConfig();
  const model = params.model?.trim() || defaultModel;
  const presets = parseTextMotionPresets();
  const activePreset = textMotionPresetId
    ? presets.find((p) => p.id === textMotionPresetId) ?? null
    : presets[0] ?? null;

  if (!apiKey) {
    return buildFallbackTextMotion(transcript, styleGuideline, model, activePreset);
  }

  const controller = new AbortController();
  registerAbortController(jobId, controller, "text-motion");

  const compactWords = (transcript.words ?? []).slice(0, 400).map((w) => ({
    t: w.text,
    s: w.start,
    e: w.end,
  }));

  const systemPrompt = [
    "You are a Motion Graphics & Typography Director for short-form and talking-head video.",
    "Given a word-level transcript (s=start, e=end in seconds, t=word) and a user Style Guideline,",
    "return ONLY valid JSON (no markdown fences) matching this schema:",
    "{",
    '  "style": { "font": "Plus Jakarta Sans", "fontSize": 66, "primaryColor": "#FFFFFF", "highlightColor": "#FFFFFF", "outlineColor": "#000000", "position": "bottom", "marginV": 403 },',
    '  "events": [',
    "    {",
    '      "id": "tm-1", "text": "100% diedit AI", "start": 0.0, "end": 1.4,',
    '      "font": "Plus Jakarta Sans", "fontSize": 66, "color": "#FFFFFF", "highlightColor": "#FFFFFF", "position": "bottom",',
    '      "motionEffect": "modern-bold"|"editorial-mix"|"kinetic-highlight",',
    '      "words": [{ "text": "100%", "start": 0.0, "end": 0.4, "highlight": true }, { "text": "diedit", "start": 0.4, "end": 0.9, "highlight": false }]',
    "    }",
    "  ]",
    "}",
    "Rules: Use clean Single-Line captions (3-4 words max per line, Y=76%-82%). NEVER split % or numbers from their word. Mark 1 impactful keyword per line with highlight: true.",
    activePreset ? `USER SELECTED PRESET: ${activePreset.id} (${activePreset.motionEffect}, font=${activePreset.font}, size=${activePreset.fontSize}).` : "",
  ].filter(Boolean).join("\n");

  const userPrompt = JSON.stringify({
    duration: transcript.duration,
    video: transcript.video,
    styleGuideline: styleGuideline.slice(0, 6000),
    words: compactWords,
  });

  try {
    const res = await fetch(`${baseUrl}/v1/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.3,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      }),
      signal: controller.signal,
    });

    if (isJobStopped(jobId) || controller.signal.aborted) {
      throw new Error("Stopped by User");
    }

    if (!res.ok) {
      return buildFallbackTextMotion(transcript, styleGuideline, model);
    }

    const data = await res.json();
    const rawContent: string = data?.choices?.[0]?.message?.content ?? "";
    const jsonText = rawContent.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
    const parsed = JSON.parse(jsonText);

    if (!Array.isArray(parsed?.events) || parsed.events.length === 0) {
      return buildFallbackTextMotion(transcript, styleGuideline, model);
    }

    const style = {
      font: String(parsed.style?.font ?? activePreset?.font ?? "Plus Jakarta Sans"),
      fontSize: Number(parsed.style?.fontSize ?? activePreset?.fontSize ?? 66) || 66,
      primaryColor: normalizeHex(parsed.style?.primaryColor, "#FFFFFF"),
      highlightColor: normalizeHex(parsed.style?.highlightColor, "#FFFFFF"),
      outlineColor: normalizeHex(parsed.style?.outlineColor, "#000000"),
      position: (["bottom", "center", "top"].includes(parsed.style?.position)
        ? parsed.style.position
        : "bottom") as TextPosition,
      marginV: Number(parsed.style?.marginV ?? 403) || 403,
    };

    const fallback = buildFallbackTextMotion(transcript, styleGuideline, model, activePreset);
    const hasUserCaptions = (transcript.segments?.length ?? 0) > 0;
    const events: TextMotionEvent[] = hasUserCaptions
      ? fallback.events
      : parsed.events.map((ev: Partial<TextMotionEvent>, i: number) => ({
      id: String(ev.id ?? `tm-${i + 1}`),
      text: String(ev.text ?? "").trim(),
      start: Number(ev.start ?? 0),
      end: Math.max(Number(ev.end ?? 0.5), Number(ev.start ?? 0) + 0.2),
      font: ev.font ? String(ev.font) : style.font,
      fontSize: ev.fontSize ? Number(ev.fontSize) : style.fontSize,
      color: normalizeHex(ev.color, style.primaryColor),
      highlightColor: normalizeHex(ev.highlightColor, style.highlightColor),
      outlineColor: normalizeHex(ev.outlineColor, style.outlineColor),
      position: (["bottom", "center", "top"].includes(ev.position ?? "")
        ? ev.position
        : style.position) as TextPosition,
      motionEffect: ([
        "modern-bold",
        "editorial-mix",
        "kinetic-highlight",
        "pop",
        "fade-slide",
        "kinetic-type",
        "highlight-karaoke",
        "glow-pulse",
        "blur-reveal",
      ].includes(ev.motionEffect ?? "")
        ? ev.motionEffect
        : activePreset?.motionEffect ?? "modern-bold") as MotionEffect,
      words: Array.isArray(ev.words) ? ev.words : undefined,
    }));

    return {
      schema: "reelcraft/text-motion@1",
      source: "llm",
      model,
      style,
      events: events.filter((e) => e.text.length > 0),
    };
  } catch (err) {
    if (isJobStopped(jobId) || controller.signal.aborted || (err instanceof Error && err.message === "Stopped by User")) {
      throw new Error("Stopped by User");
    }
    return buildFallbackTextMotion(transcript, styleGuideline, model);
  } finally {
    unregisterAbortController(jobId, controller);
  }
}

function alignmentFor(pos: TextPosition): number {
  if (pos === "top") return 8;
  if (pos === "center") return 5;
  return 2;
}

function escapeAssText(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/\{/g, "\\{").replace(/\}/g, "\\}").replace(/\r?\n/g, "\\N");
}

export function buildAssFromTextMotion(
  config: TextMotionConfig,
  width = 1080,
  height = 1920,
  options?: { splitDemoRanges?: Array<{ start: number; end: number }> },
): string {
  const { style } = config;
  const primaryAss = hexToAssColor(style.primaryColor || "#FFFFFF", 0);
  const highlightAss = hexToAssColor(style.highlightColor || "#FFFFFF", 0);
  const outlineAss = hexToAssColor("#000000", 255);
  // Shadow layer: #000000 at 70% opacity (ASS alpha 77 = 0x4D), zero outline
  const shadowAss = hexToAssColor("#000000", 77);
  const align = alignmentFor(style.position);
  const safeMarginV = Math.round(height * 0.15);
  const safeMarginLR = Math.round(width * 0.05);
  const scaleFactor = height / 1920;
  // libass em-box compensation (~1.34x) so 66px/62px/72px read large, bold & proportional on 1080x1920
  const assScale = scaleFactor * 1.34;
  const fsModernBold = Math.round(66 * assScale);
  const fsEditorialSans = Math.round(62 * assScale);
  const fsEditorialSerif = Math.round(72 * assScale);
  const baseFsDefault = Math.round((style.fontSize || 66) * assScale);
  const splitRanges = options?.splitDemoRanges ?? [];

  const lines: string[] = [
    "[Script Info]",
    "Title: ReelCraft Crisp Single-Line Typography",
    "ScriptType: v4.00+",
    `PlayResX: ${width}`,
    `PlayResY: ${height}`,
    "WrapStyle: 2",
    "ScaledBorderAndShadow: yes",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    // Crisp white text style: Shadow=0, Outline=0 (zero blur on text_layer)
    `Style: Default,${style.font || "Plus Jakarta Sans"},${baseFsDefault},${primaryAss},${highlightAss},${outlineAss},${outlineAss},-1,0,0,0,100,100,-1.5,0,1,0,0,${align},${safeMarginLR},${safeMarginLR},${safeMarginV},1`,
    // Dedicated soft shadow style: 70% black, blurred separately on Layer 0
    `Style: ShadowLayer,${style.font || "Plus Jakarta Sans"},${baseFsDefault},${shadowAss},${shadowAss},${outlineAss},${outlineAss},-1,0,0,0,100,100,-1.5,0,1,0,0,${align},${safeMarginLR},${safeMarginLR},${safeMarginV},1`,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ];

  const cx = Math.round(width / 2);
  const slideOffset = Math.round(28 * scaleFactor);
  const shadowOffY = Math.max(4, Math.round(6 * scaleFactor));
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
  // Chest/shoulder safe-zone: Y = 76% H (1460px) full-screen, Y = 85% H (1632px) split-demo
  const cyFor = (pos: TextPosition, splitP: number) =>
    pos === "top"
      ? Math.round(height * 0.16)
      : pos === "center"
        ? Math.round(height * 0.5)
        : Math.round(height * (0.76 + (0.85 - 0.76) * splitP));

  for (const ev of config.events) {
    const startTs = formatAssTime(ev.start);
    const endTs = formatAssTime(ev.end);
    const pos = ev.position ?? style.position;
    const midT = (ev.start + ev.end) * 0.5;
    const splitP = splitPAt(midT);
    const cy = cyFor(pos, splitP);
    const effect = ev.motionEffect || "modern-bold";

    let textTag = `\\an5\\q2`;
    let shadowTag = `\\an5\\q2\\blur3`;
    let bodyText = "";

    if (effect === "editorial-mix") {
      // Inter-Bold 62px + InstrumentSerif-Italic 72px in the same single line, crisp text + blurred shadow
      const baseTags = `\\fnInter\\b1\\fs${fsEditorialSans}\\fad(100,80)`;
      textTag += `${baseTags}\\move(${cx},${cy + slideOffset},${cx},${cy},0,250)`;
      shadowTag += `${baseTags}\\move(${cx},${cy + shadowOffY + slideOffset},${cx},${cy + shadowOffY},0,250)`;
      if (Array.isArray(ev.words) && ev.words.length > 0) {
        bodyText = ev.words
          .map((w) => {
            const safeW = escapeAssText(w.text);
            if (w.highlight) {
              return `{\\fnInstrument Serif\\i1\\b0\\fs${fsEditorialSerif}}${safeW}{\\fnInter\\i0\\b1\\fs${fsEditorialSans}}`;
            }
            return safeW;
          })
          .join(" ");
      } else {
        bodyText = escapeAssText(ev.text);
      }
    } else if (effect === "kinetic-highlight") {
      // PlusJakartaSans-ExtraBold 66px, 3-4 words in 1 line, scale 1.12x moving word-by-word (zero blur on white text)
      const baseTags = `\\fnPlus Jakarta Sans\\b1\\fsp-1.5\\fs${fsModernBold}\\fad(90,80)`;
      textTag += `${baseTags}\\pos(${cx},${cy})`;
      shadowTag += `${baseTags}\\pos(${cx},${cy + shadowOffY})`;
      if (Array.isArray(ev.words) && ev.words.length > 0) {
        bodyText = ev.words
          .map((w) => {
            const safeW = escapeAssText(w.text);
            const relStart = Math.max(0, Math.round((w.start - ev.start) * 1000));
            const relEnd = Math.max(relStart + 120, Math.round((w.end - ev.start) * 1000));
            const relMid = Math.round((relStart + relEnd) * 0.5);
            return `{\\t(${relStart},${relMid},\\fscx112\\fscy112)\\t(${relMid},${relEnd},\\fscx100\\fscy100)}${safeW}`;
          })
          .join(" ");
      } else {
        bodyText = escapeAssText(ev.text);
      }
    } else {
      // modern-bold: PlusJakartaSans-ExtraBold 66px, crisp white text + soft 6-8px shadow, spring pop (0.85 -> 1.03 -> 1.0)
      const baseTags = `\\fnPlus Jakarta Sans\\b1\\fsp-1.5\\fs${fsModernBold}\\fad(90,80)\\fscx85\\fscy85\\t(0,140,\\fscx103\\fscy103)\\t(140,240,\\fscx100\\fscy100)`;
      textTag += `${baseTags}\\pos(${cx},${cy})`;
      shadowTag += `${baseTags}\\pos(${cx},${cy + shadowOffY})`;
      bodyText = escapeAssText(ev.text);
    }

    // Layer 0: Soft blurred black shadow (70% opacity, 6-8px blur)
    lines.push(`Dialogue: 0,${startTs},${endTs},ShadowLayer,,0,0,0,,{${shadowTag}}${bodyText}`);
    // Layer 1: Razor-sharp crisp white text (zero blur!)
    lines.push(`Dialogue: 1,${startTs},${endTs},Default,,0,0,0,,{${textTag}}${bodyText}`);
  }

  return lines.join("\n") + "\n";
}

function escapeFilterPath(filePath: string): string {
  return filePath.replace(/\\/g, "\\\\").replace(/:/g, "\\:").replace(/'/g, "\\'");
}

export async function renderAssToVideo(params: {
  jobId: string;
  inputVideoPath: string;
  assPath: string;
  outputVideoPath: string;
  width?: number;
  height?: number;
  fps?: number;
}): Promise<void> {
  const { jobId, inputVideoPath, assPath, outputVideoPath, width, height, fps = 30 } = params;
  if (isJobStopped(jobId)) throw new Error("Stopped by User");

  mkdirSync(path.dirname(outputVideoPath), { recursive: true });
  const tempOut = outputVideoPath.replace(/\.mp4$/i, ".part.mp4");
  registerTempFile(jobId, tempOut);

  const fontsDir = path.join(REPO_ROOT, "assets", "fonts");
  const normFilter =
    width && height
      ? `fps=${fps},scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1,`
      : `fps=${fps},setsar=1,`;
  const vf = `${normFilter}ass=${escapeFilterPath(assPath)}:fontsdir=${escapeFilterPath(fontsDir)}`;
  const args = [
    "-hide_banner",
    "-y",
    "-nostdin",
    "-i",
    inputVideoPath,
    "-vf",
    vf,
    "-c:v",
    "libx264",
    "-preset",
    "fast",
    "-crf",
    "18",
    "-pix_fmt",
    "yuv420p",
    "-color_primaries",
    "bt709",
    "-color_trc",
    "bt709",
    "-colorspace",
    "bt709",
    "-c:a",
    "copy",
    "-movflags",
    "+faststart",
    tempOut,
  ];

  await new Promise<void>((resolve, reject) => {
    const child = spawn("ffmpeg", args, {
      cwd: REPO_ROOT,
      stdio: ["ignore", "pipe", "pipe"],
    });
    registerProcess(jobId, child, "text-motion");

    const stderrTail: string[] = [];
    child.stderr.on("data", (chunk) => {
      stderrTail.push(chunk.toString());
      if (stderrTail.length > 30) stderrTail.shift();
    });

    child.on("error", (err) => {
      try {
        if (existsSync(tempOut)) unlinkSync(tempOut);
      } catch {
        // ignore
      }
      reject(err);
    });

    child.on("close", (code, signal) => {
      if (isJobStopped(jobId) || signal === "SIGTERM" || signal === "SIGKILL") {
        try {
          if (existsSync(tempOut)) unlinkSync(tempOut);
        } catch {
          // ignore
        }
        reject(new Error("Stopped by User"));
        return;
      }
      if (code === 0 && existsSync(tempOut)) {
        renameSync(tempOut, outputVideoPath);
        resolve();
      } else {
        try {
          if (existsSync(tempOut)) unlinkSync(tempOut);
        } catch {
          // ignore
        }
        reject(new Error(`FFmpeg text-motion render failed (code ${code}): ${stderrTail.join("").slice(-400)}`));
      }
    });
  });
}

export function loadStyleGuidelineText(playbookRelPath?: string, customGuidelineText?: string): string {
  const parts: string[] = [];
  if (customGuidelineText && customGuidelineText.trim()) {
    parts.push(customGuidelineText.trim());
  }
  if (playbookRelPath) {
    const absPlaybook = path.isAbsolute(playbookRelPath) ? playbookRelPath : path.join(REPO_ROOT, playbookRelPath);
    if (existsSync(absPlaybook)) {
      parts.push(readFileSync(absPlaybook, "utf8"));
    }
  }
  return parts.join("\n\n---\n\n");
}
