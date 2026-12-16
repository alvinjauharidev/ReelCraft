import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { getAntigravityConfig } from "./env";
import { REPO_ROOT } from "./paths";
import type { FullMotionScenario, MotionGraphicCue, ProcessLogger, UploadedAssetRef } from "./full-motion";
import { buildMasterSystemPrompt, extractTopicAgnosticCueFromText } from "./master-prompt";
import { inferDefaultSfxCue } from "./sfx";
import type { TextMotionConfig, TextMotionEvent, TranscriptData } from "./text-motion";

export const REFERENCE_PLAYBOOK_REL_PATH = "playbook/custom_reference_style/style_guideline.md";

export function loadReferenceStyleGuideline(): string {
  const abs = path.join(REPO_ROOT, REFERENCE_PLAYBOOK_REL_PATH);
  const tactile = path.join(REPO_ROOT, "playbook", "shared", "consistent_tactile_motion_guidelines.md");
  const base = existsSync(abs) ? readFileSync(abs, "utf8") : "";
  const tactileText = existsSync(tactile) ? `\n\n---\n\n${readFileSync(tactile, "utf8")}` : "";
  return `${base}${tactileText}`;
}

function toAssTime(sec: number): string {
  const s = Math.max(0, sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  const whole = Math.floor(rem);
  const cs = Math.min(99, Math.round((rem - whole) * 100));
  return `${h}:${String(m).padStart(2, "0")}:${String(whole).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
}

function escapeAss(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/\{/g, "\\{").replace(/\}/g, "\\}");
}

/**
 * Rounded Dark Pill Box captions (1:1 with RERERENCE-MOTION + TEXT.mp4):
 * - Plus Jakarta Sans ExtraBold, #FFFFFF on #14151E (Light) / #080A14 (Dark)
 * - Safe-Zone Y = 66%-74% (chest/torso zone, never covering face/mouth)
 * - Spring-pop entrance (0.88 -> 1.03 -> 1.0 in 160ms)
 */
export function buildAssFromReferenceStyle(
  config: TextMotionConfig,
  width: number,
  height: number,
  options?: {
    theme?: "light" | "dark";
    splitDemoRanges?: Array<{ start: number; end: number }>;
  },
): string {
  const scale = height / 1920;
  const fontSize = Math.round(56 * scale);
  const outlinePad = Math.max(8, Math.round(14 * scale));
  const marginX = Math.round(width * 0.08);
  // Y = 66%..74% -> bottom-center marginV ~ 28% from bottom (or 14% during split-demo)
  const defaultMarginV = Math.round(height * 0.27);
  const splitMarginV = Math.round(height * 0.14);
  const isDark = options?.theme === "dark";
  // ASS color format: &HAABBGGRR
  const pillBg = isDark ? "&H1A140A08" : "&H1F1E1514";

  const header = [
    "[Script Info]",
    "Title: ReelCraft Reference Master Style",
    "ScriptType: v4.00+",
    `PlayResX: ${width}`,
    `PlayResY: ${height}`,
    "WrapStyle: 2",
    "ScaledBorderAndShadow: yes",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    `Style: RefPill,Plus Jakarta Sans,${fontSize},&H00FFFFFF,&H00FFFFFF,${pillBg},${pillBg},-1,0,0,0,100,100,-0.5,0,3,${outlinePad},2,2,${marginX},${marginX},${defaultMarginV},1`,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ];

  const splitRanges = options?.splitDemoRanges ?? [];
  const lines = [...header];

  for (const ev of config.events) {
    if (ev.end <= ev.start) continue;
    const mid = (ev.start + ev.end) * 0.5;
    const inSplit = splitRanges.some((r) => mid >= r.start && mid <= r.end);
    const marginV = inSplit ? splitMarginV : defaultMarginV;

    // Group into max 4-5 words (or 2 short balanced lines if > 4 words)
    const rawWords = (ev.text || "").trim().split(/\s+/).filter(Boolean);
    let display = rawWords.join(" ");
    if (rawWords.length >= 5) {
      const half = Math.ceil(rawWords.length / 2);
      display = `${rawWords.slice(0, half).join(" ")}\\N${rawWords.slice(half).join(" ")}`;
    }
    const safeText = escapeAss(display).replace(/\\\\N/g, "\\N");
    const tags = `\\fad(70,60)\\fscx88\\fscy88\\t(0,90,\\fscx103\\fscy103)\\t(90,160,\\fscx100\\fscy100)`;
    lines.push(
      `Dialogue: 5,${toAssTime(ev.start)},${toAssTime(ev.end)},RefPill,,0,0,${marginV},,{${tags}}${safeText}`,
    );
  }

  return lines.join("\n") + "\n";
}

function buildFallbackReferenceScenario(params: {
  transcript: TranscriptData;
  theme: "light" | "dark";
  model: string;
  assets: UploadedAssetRef[];
  guidelineText: string;
}): FullMotionScenario {
  const { transcript, theme, model, assets, guidelineText } = params;
  const duration = Math.max(2, Number(transcript.duration || 10));
  const words = transcript.words ?? [];

  // 1:1 strict mapping with UI captions (transcript.segments) when present
  const events: TextMotionEvent[] = [];
  const segsList = transcript.segments ?? [];
  if (segsList.length > 0) {
    segsList.forEach((seg, idx) => {
      const txt = String(seg.text ?? "").trim();
      if (!txt) return;
      const start = Number(Number(seg.start ?? 0).toFixed(3));
      const end = Number(Math.max(start + 0.15, Number(seg.end ?? start + 0.35)).toFixed(3));
      events.push({
        id: `ref-tm-${idx + 1}`,
        text: txt,
        start,
        end,
        motionEffect: "modern-bold",
        words: [{ text: txt, start, end, highlight: false }],
      });
    });
  } else if (words.length > 0) {
    let i = 0;
    let idx = 1;
    while (i < words.length) {
      const chunk = words.slice(i, i + 4);
      const start = Number(chunk[0].start.toFixed(3));
      const end = Number(Math.max(start + 0.35, chunk[chunk.length - 1].end).toFixed(3));
      events.push({
        id: `ref-tm-${idx++}`,
        text: chunk.map((w) => w.text).join(" "),
        start,
        end,
        motionEffect: "modern-bold",
        words: chunk.map((w) => ({ text: w.text, start: w.start, end: w.end, highlight: false })),
      });
      i += 4;
    }
  } else {
    (transcript.segments ?? []).forEach((seg, idx) => {
      events.push({
        id: `ref-tm-${idx + 1}`,
        text: seg.text,
        start: Number(seg.start.toFixed(3)),
        end: Number(Math.max(seg.start + 0.5, seg.end).toFixed(3)),
        motionEffect: "modern-bold",
        words: [{ text: seg.text, start: seg.start, end: seg.end, highlight: false }],
      });
    });
  }

  // Build synchronized Reference Master Style motion graphics (NO top HUD pills):
  // 1) Opening subtle push-in zoom
  // 2) Split-demo / UI card takeovers synced to natural speech beats
  // 3) Smooth push-in zoom on emphasis
  const motionGraphics: MotionGraphicCue[] = [];
  const segs = transcript.segments ?? [];

  if (duration >= 1.5) {
    motionGraphics.push({
      id: "ref-zoom-hook",
      type: "zoom-in",
      start: 0.0,
      end: Number(Math.min(1.4, duration * 0.18).toFixed(2)),
      scale: 1.05,
    });
  }

  if (duration >= 4.0) {
    const split1Start = Number(Math.min(1.4, duration * 0.14).toFixed(2));
    const split1End = Number(Math.min(duration - 0.6, Math.max(split1Start + 2.8, duration * 0.42)).toFixed(2));
    const seg1 = segs.find((s) => s.end > split1Start) ?? segs[0];
    const info1 = extractTopicAgnosticCueFromText(seg1?.text || "", 0);
    motionGraphics.push({
      id: "ref-split-1",
      type: "split-demo-waveform",
      start: split1Start,
      end: split1End,
      highlight: info1.highlight,
      label: info1.label,
      subLabel: info1.subLabel,
      scale: 1.0,
    });
    motionGraphics.push({
      id: "ref-zoom-1",
      type: "zoom-in",
      start: Math.max(0.2, Number((split1Start - 0.25).toFixed(2))),
      end: split1End,
      scale: 1.12,
    });
  }

  if (duration >= 8.5) {
    const split2Start = Number((duration * 0.56).toFixed(2));
    const split2End = Number(Math.min(duration - 0.5, split2Start + Math.min(3.8, duration * 0.30)).toFixed(2));
    const seg2 = segs.find((s) => s.start >= split2Start * 0.85) ?? segs[Math.floor(segs.length / 2)] ?? segs[0];
    const info2 = extractTopicAgnosticCueFromText(seg2?.text || "", 1);
    motionGraphics.push({
      id: "ref-split-2",
      type: "split-demo-progress",
      start: split2Start,
      end: split2End,
      highlight: info2.highlight,
      label: info2.label,
      text: info2.positiveText ? `✕ ${info2.negativeText} → ✓ ${info2.positiveText}` : info2.subLabel,
      subLabel: info2.subLabel,
      scale: 1.0,
    });
    motionGraphics.push({
      id: "ref-zoom-2",
      type: "zoom-in",
      start: split2Start,
      end: split2End,
      scale: 1.15,
    });
  }

  // Place any user-uploaded assets
  assets.slice(0, 3).forEach((asset, idx) => {
    const start = Number((Math.min(duration - 2.0, 2.0 + idx * 4.0)).toFixed(2));
    const end = Number(Math.min(duration - 0.3, start + 3.0).toFixed(2));
    motionGraphics.push({
      id: `ref-asset-${idx + 1}`,
      type: "badge",
      start,
      end,
      assetPath: asset.path,
      label: asset.name ?? `Asset ${idx + 1}`,
      position: "center",
      scale: 0.9,
    });
  });

  return {
    schema: "reelcraft/full-motion@1",
    source: "playbook-fallback",
    model,
    theme,
    promptUsed: `Single Playbook: ${REFERENCE_PLAYBOOK_REL_PATH} (${guidelineText.length} chars) | Theme: ${theme}`,
    playbookFilesRead: [REFERENCE_PLAYBOOK_REL_PATH],
    textMotion: {
      schema: "reelcraft/text-motion@1",
      source: "style-guideline-fallback",
      model,
      style: {
        font: "Plus Jakarta Sans",
        fontSize: 56,
        primaryColor: "#FFFFFF",
        highlightColor: "#9CEE23",
        outlineColor: "#14151E",
        outlineWidth: 0,
        position: "bottom",
        marginV: 518,
      },
      events,
    },
    motionGraphics,
  };
}

export async function generateReferenceStyleScenario(params: {
  jobId: string;
  transcript: TranscriptData;
  theme: "light" | "dark";
  customPrompt?: string;
  assets?: UploadedAssetRef[];
  model?: string;
  enableSfx?: boolean;
  onLog?: ProcessLogger;
}): Promise<FullMotionScenario> {
  const { jobId, transcript, theme, customPrompt = "", assets = [], enableSfx = false, onLog } = params;
  const { baseUrl, apiKey, defaultModel } = getAntigravityConfig();
  const model = params.model?.trim() || defaultModel;
  const guidelineText = loadReferenceStyleGuideline();

  onLog?.(
    "info",
    `Reference Master Style (${theme === "dark" ? "Dark Mode" : "Light Mode"}): Memuat ${REFERENCE_PLAYBOOK_REL_PATH} sebagai acuan tunggal...`,
  );

  if (!apiKey) {
    onLog?.(
      "warn",
      `Antigravity API key belum diset — menyusun Reference Master Style timeline (${theme}) dari ${REFERENCE_PLAYBOOK_REL_PATH}...`,
    );
    const fb = buildFallbackReferenceScenario({
      transcript,
      theme,
      model,
      assets,
      guidelineText,
    });
    if (enableSfx) {
      fb.motionGraphics = fb.motionGraphics.map((mg) => ({
        ...mg,
        sfx_cue: mg.sfx_cue || inferDefaultSfxCue(mg),
      }));
    }
    onLog?.(
      "success",
      `Reference Master Style tersusun: ${fb.textMotion.events.length} pill captions, ${fb.motionGraphics.length} motion cues`,
    );
    return fb;
  }

  const systemPrompt = buildMasterSystemPrompt({
    roleHeader: [
      "You are a Senior Motion Graphics Director for ReelCraft.",
      `Follow 100% of ${REFERENCE_PLAYBOOK_REL_PATH} for layout zones, hex colors, and typography.`,
      `Active Theme: ${theme === "dark" ? "Dark Mode (#0A1133 canvas, #181D3D card, #615ADC indigo, #9CEE23 lime)" : "Light Mode (#F4F3FC canvas, #FFFFFF card, #615ADC indigo, #9CEE23 lime)"}.`,
    ].join("\n"),
    playbookContent: guidelineText.slice(0, 9000),
    enableSfx,
    schemaBlock:
      "Output STRICT JSON only with keys `textMotion` (events with 3-5 words max) and `motionGraphics` (using `split-demo-waveform`, `split-demo-progress`, `zoom-in`, `asset-overlay` — DO NOT include `hud-pill`). Every label, highlight, text, and subLabel MUST be extracted from the user's `segments`.",
  });

  const userPayload = {
    jobId,
    theme,
    duration: transcript.duration,
    customPrompt: customPrompt || undefined,
    assets: assets.map((a, idx) => ({ name: a.name ?? `asset-${idx + 1}`, path: a.path })),
    segments: (transcript.segments ?? []).map((s) => ({
      start: s.start,
      end: s.end,
      text: s.text,
    })),
  };

  try {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.35,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: JSON.stringify(userPayload) },
        ],
      }),
    });

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const raw = json.choices?.[0]?.message?.content ?? "";
    const parsed = JSON.parse(raw) as Partial<FullMotionScenario>;
    const fb = buildFallbackReferenceScenario({ transcript, theme, model, assets, guidelineText });

    const hasUserCaptions = (transcript.segments?.length ?? 0) > 0;
    const events = hasUserCaptions
      ? fb.textMotion.events
      : Array.isArray(parsed.textMotion?.events) && parsed.textMotion.events.length > 0
        ? parsed.textMotion.events
        : fb.textMotion.events;
    const rawMgs = Array.isArray(parsed.motionGraphics) && parsed.motionGraphics.length > 0
      ? parsed.motionGraphics
      : fb.motionGraphics;
    const motionGraphics = rawMgs
      .filter((m) => m.type !== "hud-pill")
      .map((m) =>
        enableSfx ? { ...m, sfx_cue: m.sfx_cue || inferDefaultSfxCue(m) } : m,
      );

    onLog?.(
      "success",
      `Reference Master Style (${model}) selesai: ${events.length} pill captions, ${motionGraphics.length} motion cues`,
    );

    return {
      schema: "reelcraft/full-motion@1",
      source: "llm",
      model,
      theme,
      playbookFilesRead: [REFERENCE_PLAYBOOK_REL_PATH],
      promptUsed: fb.promptUsed,
      textMotion: {
        ...fb.textMotion,
        source: "llm",
        events,
      },
      motionGraphics,
    };
  } catch (err) {
    onLog?.(
      "warn",
      `Antigravity LLM fallback (${err instanceof Error ? err.message : "error"}) — memakai blueprint deterministik Reference Master Style.`,
    );
    return buildFallbackReferenceScenario({ transcript, theme, model, assets, guidelineText });
  }
}
