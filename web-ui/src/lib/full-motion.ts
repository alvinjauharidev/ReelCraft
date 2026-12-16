import { execFile, spawn } from "node:child_process";
import { existsSync, mkdirSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { getAntigravityConfig } from "./env";
import {
  isJobStopped,
  registerAbortController,
  registerProcess,
  registerTempFile,
  unregisterAbortController,
} from "./job-registry";
import { REPO_ROOT, SHARED_MEDIA_DIR } from "./paths";
import { loadAllPlaybookReferences, parseTextMotionPresets, type TextMotionPreset } from "./playbooks";
import { buildAssFromGlassmorphismText } from "./text-glassmorphism";
import { buildAssFromReferenceStyle } from "./reference-style";
import { ALL_ICON_THEMES, ALL_TACTILE_SCENE_TYPES, generateTactileSceneBreakdown } from "./tactile-breakdown";
import {
  buildAssFromTextMotion,
  buildFallbackTextMotion,
  formatAssTime,
  hexToAssColor,
  type TextMotionConfig,
  type TranscriptData,
} from "./text-motion";
import { inferDefaultSfxCue } from "./sfx";
import { buildMasterSystemPrompt, extractTopicAgnosticCueFromText } from "./master-prompt";

const execFileAsync = promisify(execFile);

export type MotionGraphicType =
  | "split-demo-waveform"
  | "split-demo-progress"
  | "split-demo-light"
  | "split-demo-dark"
  | "split-demo-os-card"
  | "hud-pill"
  | "zoom-in"
  | "zoom-out"
  | "crash-zoom"
  | "b-roll-overlay"
  | "lower-third"
  | "kinetic-callout"
  | "badge";

export interface MotionGraphicCue {
  id: string;
  type: MotionGraphicType;
  start: number;
  end: number;
  label?: string;
  text?: string;
  highlight?: string;
  subLabel?: string;
  stepNumber?: string;
  bgColor?: string;
  accentColor?: string;
  progressColor?: string;
  assetPath?: string;
  scale?: number;
  position?: "top-right" | "top-left" | "center" | "bottom-left" | "bottom-center";
  sfx_cue?: string;
}

export interface FullMotionScenario {
  schema: "reelcraft/full-motion@1";
  source: "llm" | "playbook-fallback";
  model: string;
  theme?: "light" | "dark";
  promptUsed: string;
  playbookFilesRead: string[];
  textMotion: TextMotionConfig;
  motionGraphics: MotionGraphicCue[];
  sfx_events?: Array<{ id?: string; start: number; sfx_cue: string; pitch?: number }>;
}

export interface UploadedAssetRef {
  name?: string;
  path?: string;
  mimeType?: string;
}

export type ProcessLogger = (level: "info" | "success" | "warn", message: string) => void;

function buildCleanSplitSummary(text: string, fallbackHighlight: string, fallbackSub: string): {
  highlight: string;
  subLabel: string;
} {
  const numMatch = /\b(\d+[%xX]?|Rp\s?\d+)\b/i.exec(text);
  const hasAi = /\b(ai|claude|antigravity|otomatis|auto|script)\b/i.test(text);
  const hasEdit = /\b(edit|potong|cut|render|video|motion)\b/i.test(text);
  const hasFree = /\b(gratis|free|nol|zero|tanpa)\b/i.test(text);

  if (numMatch) {
    return {
      highlight: numMatch[1].toUpperCase(),
      subLabel: hasAi ? "Diedit Full oleh AI" : fallbackSub,
    };
  }
  if (hasFree) {
    return { highlight: "Rp 0", subLabel: "Tanpa Biaya Tambahan" };
  }
  if (hasAi && hasEdit) {
    return { highlight: "100%", subLabel: "Diedit Full oleh AI" };
  }
  if (hasAi) {
    return { highlight: "AUTO AI", subLabel: "Workflow Otomatis" };
  }
  if (hasEdit) {
    return { highlight: "30 FPS", subLabel: "Auto-Cut & Motion" };
  }
  return { highlight: fallbackHighlight, subLabel: fallbackSub };
}

function buildFallbackFullMotion(params: {
  transcript: TranscriptData;
  combinedGuideline: string;
  customStyleGuideline: string;
  model: string;
  theme: "light" | "dark";
  assets: UploadedAssetRef[];
  playbookFilesRead: string[];
  promptUsed: string;
  preset?: TextMotionPreset | null;
}): FullMotionScenario {
  const {
    transcript,
    combinedGuideline,
    model,
    theme,
    assets,
    playbookFilesRead,
    promptUsed,
    preset,
  } = params;

  const textMotion = buildFallbackTextMotion(transcript, combinedGuideline, model, preset);
  const duration = Math.max(transcript.duration || 0, 1);
  const segs = transcript.segments ?? [];
  const motionGraphics: MotionGraphicCue[] = [];
  const accentHex = theme === "dark" ? "#38BDF8" : "#2563EB";
  const progressHex = theme === "dark" ? "#2BAA55" : "#2563EB";

  // 1. Hook zoom-in at opening (0.0s - 1.2s)
  if (duration >= 1.5) {
    motionGraphics.push({
      id: "mg-zoom-hook",
      type: "zoom-in",
      start: 0.0,
      end: Math.min(1.2, duration * 0.2),
      scale: 1.04,
      label: "Hook Wide Drift 1.04x",
    });
  }

  // 2. Split-Demo #1: Topic-Agnostic Highlight / Metric Card + HUD Pill (consistent theme)
  if (duration >= 3.5) {
    const s1Start = Math.min(1.25, duration * 0.12);
    const s1End = Math.min(Math.max(s1Start + 2.8, duration * 0.36), duration - 0.5);
    const seg1 = segs.find((s) => s.end > s1Start) ?? segs[0];
    const info1 = extractTopicAgnosticCueFromText(seg1?.text?.trim() || "", 0);

    motionGraphics.push({
      id: "mg-hud-1",
      type: "hud-pill",
      start: Number(s1Start.toFixed(2)),
      end: Number(s1End.toFixed(2)),
      stepNumber: "1",
      label: "POIN 1",
      text: info1.subLabel,
    });
    motionGraphics.push({
      id: "mg-split-1",
      type: "split-demo-waveform",
      start: Number(s1Start.toFixed(2)),
      end: Number(s1End.toFixed(2)),
      label: info1.label,
      highlight: info1.highlight,
      subLabel: info1.subLabel,
      accentColor: accentHex,
    });
  }

  // 3. Split-Demo #2: Topic-Agnostic Comparison / Checklist / Progress Card + HUD Pill
  if (duration >= 7.0) {
    const s2Start = Number((duration * 0.52).toFixed(2));
    const s2End = Number(Math.min(duration - 0.8, s2Start + Math.min(4.0, duration * 0.28)).toFixed(2));
    const seg2 = segs.find((s) => s.start >= s2Start * 0.8) ?? segs[Math.floor(segs.length / 2)] ?? segs[0];
    const info2 = extractTopicAgnosticCueFromText(seg2?.text?.trim() || "", 1);

    motionGraphics.push({
      id: "mg-hud-2",
      type: "hud-pill",
      start: Number(s2Start.toFixed(2)),
      end: Number(s2End.toFixed(2)),
      stepNumber: "2",
      label: "POIN 2",
      text: info2.subLabel,
    });
    motionGraphics.push({
      id: "mg-split-2",
      type: "split-demo-progress",
      start: s2Start,
      end: s2End,
      label: info2.label,
      highlight: info2.highlight,
      text: info2.positiveText
        ? `✕ ${info2.negativeText} → ✓ ${info2.positiveText}`
        : info2.items
          ? info2.items.map((it) => `✓ ${it}`).join(" · ")
          : info2.subLabel,
      subLabel: info2.subLabel,
      progressColor: progressHex,
    });
  }

  // 4. Rhythmic push-in / closing push zooms (1.12x - 1.24x)
  let lastZoomAt = 1.0;
  segs.forEach((seg, idx) => {
    if (seg.start - lastZoomAt >= 4.2 && seg.end - seg.start >= 1.2 && seg.end <= duration) {
      const isClosing = idx >= segs.length - 1;
      motionGraphics.push({
        id: `mg-zoom-${idx + 1}`,
        type: isClosing ? "crash-zoom" : "zoom-in",
        start: Number(seg.start.toFixed(2)),
        end: Number(Math.min(seg.end, seg.start + 2.8).toFixed(2)),
        scale: isClosing ? 1.22 : 1.15,
        label: isClosing ? "Closing Push 1.22x" : "Smooth Push-In 1.15x",
      });
      lastZoomAt = seg.start;
    }
  });

  // 5. Uploaded image/B-roll assets matched to segments
  assets.forEach((asset, idx) => {
    if (!asset.path) return;
    const baseName = (asset.name ?? "").replace(/\.[^.]+$/, "").toLowerCase();
    const matchedSeg =
      segs.find((s) => baseName && s.text.toLowerCase().includes(baseName)) ??
      segs[Math.min(idx + 1, Math.max(0, segs.length - 1))];
    const start = matchedSeg ? matchedSeg.start : Math.min(duration * 0.3, idx * 4 + 1);
    const end = Math.min(duration, start + 3.5);
    if (end > start + 0.4) {
      motionGraphics.push({
        id: `mg-broll-${idx + 1}`,
        type: "b-roll-overlay",
        start: Number(start.toFixed(2)),
        end: Number(end.toFixed(2)),
        assetPath: asset.path,
        label: asset.name ?? `Asset ${idx + 1}`,
        position: "top-right",
      });
    }
  });

  return {
    schema: "reelcraft/full-motion@1",
    source: "playbook-fallback",
    model,
    theme,
    promptUsed,
    playbookFilesRead,
    textMotion,
    motionGraphics,
  };
}

export async function generateFullMotionScenario(params: {
  jobId: string;
  transcript: TranscriptData;
  selectedPlaybookId?: string;
  textMotionPresetId?: string;
  theme?: "light" | "dark";
  customStyleGuideline?: string;
  customPrompt?: string;
  assets?: UploadedAssetRef[];
  model?: string;
  enableSfx?: boolean;
  onLog?: ProcessLogger;
}): Promise<FullMotionScenario> {
  const {
    jobId,
    transcript,
    selectedPlaybookId,
    textMotionPresetId,
    theme = "light",
    customStyleGuideline = "",
    customPrompt = "",
    assets = [],
    enableSfx = false,
    onLog,
  } = params;

  const { baseUrl, apiKey, defaultModel } = getAntigravityConfig();
  const model = params.model?.trim() || defaultModel;
  const presets = parseTextMotionPresets();
  const activePreset = textMotionPresetId
    ? presets.find((p) => p.id === textMotionPresetId) ?? null
    : presets[0] ?? null;

  // Read ALL styling reference files from playbook/
  const playbookDocs = loadAllPlaybookReferences();
  const playbookFilesRead = playbookDocs.map((d) => d.relativePath);
  const playbookSection = playbookDocs
    .map((d) => `### Playbook Reference: ${d.relativePath}\n${d.content}`)
    .join("\n\n");

  const hasCustomGuideline = customStyleGuideline.trim().length > 0;
  onLog?.(
    "info",
    hasCustomGuideline
      ? `Membaca penuh Style Guideline unggahan (${customStyleGuideline.length} karakter) + ${playbookFilesRead.length} file playbook...`
      : `Membaca ${playbookFilesRead.length} file referensi dari playbook/ (${playbookFilesRead.join(", ")})...`,
  );

  const combinedGuideline = [
    hasCustomGuideline ? `## PRIMARY UPLOADED STYLE GUIDELINE (MANDATORY 100% COMPLIANCE):\n${customStyleGuideline.trim()}` : "",
    selectedPlaybookId ? `Primary Selected Playbook ID: ${selectedPlaybookId}` : "",
    playbookSection,
  ]
    .filter(Boolean)
    .join("\n\n");

  // Inject Master Prompt (Topic-Agnostic) + Style Guideline directly into the System Prompt
  const systemPrompt = buildMasterSystemPrompt({
    roleHeader:
      "You are a Senior AI Video Editor & Motion Graphics Director for ReelCraft. Design a synchronized motion graphic & kinetic typography timeline that follows the Style Guideline layout zones and derives 100% of its card text, labels, metrics, and checklists from the user's transcript.",
    playbookContent: hasCustomGuideline ? customStyleGuideline.trim() : playbookSection.slice(0, 10000),
    enableSfx,
    schemaBlock: [
      "Return ONLY valid JSON (no markdown fences) with this exact schema:",
      "{",
      '  "textMotion": {',
      '    "style": { "font": "Plus Jakarta Sans", "fontSize": 66, "primaryColor": "#FFFFFF", "highlightColor": "#FFFFFF", "outlineColor": "#000000", "position": "bottom", "marginV": 403 },',
      '    "events": [ { "id": "tm-1", "text": "<exact caption text>", "start": 0.0, "end": 1.5, "motionEffect": "modern-bold"|"editorial-mix"|"kinetic-highlight", "words": [{ "text": "<word>", "start": 0.0, "end": 0.4, "highlight": true }] } ]',
      "  },",
      '  "motionGraphics": [',
      "    {",
      '      "id": "mg-1",',
      '      "type": "split-demo-light"|"split-demo-dark"|"split-demo-os-card"|"hud-pill"|"zoom-in"|"zoom-out"|"crash-zoom"|"b-roll-overlay"|"lower-third"|"kinetic-callout"|"badge",',
      '      "start": 1.25,',
      '      "end": 4.65,',
      '      "label": "<2-4 uppercase words from transcript>",',
      '      "highlight": "<extracted metric/number or 1-2 keyword>",',
      '      "text": "<concise comparison ✕ -> ✓ or checklist/command from transcript>",',
      '      "subLabel": "<2-5 word insight from transcript>",',
      '      "stepNumber": "1",',
      '      "bgColor": "#F7F6F2",',
      '      "accentColor": "#D96538",',
      '      "progressColor": "#FC9301",',
      '      "scale": 1.15,',
      '      "assetPath": "optional"',
      enableSfx ? '      ,"sfx_cue": "whoosh_soft"|"pop_soft"|"click_soft"' : "",
      "    }",
      "  ]",
      "}",
    ]
      .filter(Boolean)
      .join("\n"),
    extraRules: [
      "5) Include at least 2 Split-Demo moments synced to key spoken explanations, plus `hud-pill` cues if the guideline uses floating HUD pills.",
      "6) Include smooth camera zoom cues (`zoom-in`, `crash-zoom`) between `1.03` and `1.24` on hooks and key emphasis words.",
      "7) Format ALL `textMotion.events` as clean Single-Line captions (3-4 words max, Y=76%-82%, pure `#FFFFFF` with soft drop shadow).",
      activePreset
        ? `8) User selected Text Motion Preset: ${activePreset.name} (font=${activePreset.font}, highlight=${activePreset.highlightColor}, effect=${activePreset.motionEffect}).`
        : "",
    ].filter(Boolean),
  });

  const userPayload = JSON.stringify({
    duration: transcript.duration,
    video: transcript.video,
    selectedPlaybookId: selectedPlaybookId ?? null,
    customPrompt: customPrompt.trim() || null,
    assets,
    transcript: {
      segments: (transcript.segments ?? []).map((s) => ({
        id: s.id,
        start: s.start,
        end: s.end,
        text: s.text,
      })),
      words: (transcript.words ?? []).slice(0, 450).map((w) => ({
        t: w.text,
        s: w.start,
        e: w.end,
      })),
    },
  });

  const promptPreview = `Guideline: ${hasCustomGuideline ? `${customStyleGuideline.length} chars` : playbookFilesRead.join(", ")} | Segments: ${transcript.segments?.length ?? 0}`;

  if (!apiKey) {
    onLog?.(
      "warn",
      `Antigravity API key belum diset di .env — menjalankan Style Guideline Blueprint Parser lokal (${model})...`,
    );
    const fb = buildFallbackFullMotion({
      transcript,
      combinedGuideline,
      customStyleGuideline,
      model,
      theme,
      assets,
      playbookFilesRead,
      promptUsed: promptPreview,
      preset: activePreset,
    });
    if (enableSfx) {
      fb.motionGraphics = fb.motionGraphics.map((mg) => ({
        ...mg,
        sfx_cue: mg.sfx_cue || inferDefaultSfxCue(mg),
      }));
    }
    onLog?.(
      "success",
      `Blueprint timeline tersusun: ${fb.textMotion.events.length} subtitle cues, ${fb.motionGraphics.length} motion graphic cues (${fb.motionGraphics.map((m) => m.type).join(", ")})`,
    );
    return fb;
  }

  onLog?.(
    "info",
    `Antigravity (${model}): Mengirim Master Prompt (${systemPrompt.length} chars) + Transcript (${transcript.words?.length ?? 0} kata) ke ${baseUrl}...`,
  );

  const controller = new AbortController();
  registerAbortController(jobId, controller, "text-motion");

  try {
    const res = await fetch(`${baseUrl}/v1/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.25,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPayload },
        ],
      }),
      signal: controller.signal,
    });

    if (isJobStopped(jobId) || controller.signal.aborted) {
      throw new Error("Stopped by User");
    }

    if (!res.ok) {
      onLog?.("warn", `Antigravity HTTP ${res.status} — menggunakan Style Guideline Blueprint fallback...`);
      return buildFallbackFullMotion({
        transcript,
        combinedGuideline,
        customStyleGuideline,
        model,
        theme,
        assets,
        playbookFilesRead,
        promptUsed: promptPreview,
        preset: activePreset,
      });
    }

    const data = await res.json();
    const rawContent: string = data?.choices?.[0]?.message?.content ?? "";
    const jsonText = rawContent.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
    const parsed = JSON.parse(jsonText);

    const fallback = buildFallbackFullMotion({
      transcript,
      combinedGuideline,
      customStyleGuideline,
      model,
      theme,
      assets,
      playbookFilesRead,
      promptUsed: promptPreview,
      preset: activePreset,
    });

    const hasUserCaptions = (transcript.segments?.length ?? 0) > 0;
    const tmRaw = parsed?.textMotion;
    const textMotion: TextMotionConfig =
      !hasUserCaptions && tmRaw && Array.isArray(tmRaw.events) && tmRaw.events.length > 0
        ? {
            schema: "reelcraft/text-motion@1",
            source: "llm",
            model,
            style: {
              font: String(tmRaw.style?.font ?? fallback.textMotion.style.font),
              fontSize: Number(tmRaw.style?.fontSize ?? fallback.textMotion.style.fontSize) || 46,
              primaryColor: String(tmRaw.style?.primaryColor ?? "#FFFFFF"),
              highlightColor: String(tmRaw.style?.highlightColor ?? "#FFFFFF"),
              outlineColor: String(tmRaw.style?.outlineColor ?? "#000000"),
              outlineWidth: Number(tmRaw.style?.outlineWidth ?? 0),
              position: (["bottom", "center", "top"].includes(tmRaw.style?.position)
                ? tmRaw.style.position
                : "bottom") as "bottom" | "center" | "top",
              marginV: Number(tmRaw.style?.marginV ?? fallback.textMotion.style.marginV) || 499,
            },
            events: tmRaw.events.map((ev: Partial<TextMotionConfig["events"][number]>, idx: number) => ({
              id: String(ev.id ?? `tm-${idx + 1}`),
              text: String(ev.text ?? "").trim(),
              start: Number(ev.start ?? 0),
              end: Math.max(Number(ev.end ?? 0.5), Number(ev.start ?? 0) + 0.2),
              font: ev.font ? String(ev.font) : activePreset?.font ?? "Plus Jakarta Sans",
              fontSize: ev.fontSize ? Number(ev.fontSize) : activePreset?.fontSize ?? 66,
              color: "#FFFFFF",
              highlightColor: "#FFFFFF",
              outlineColor: "#000000",
              position: (["bottom", "center", "top"].includes(ev.position ?? "")
                ? ev.position
                : "bottom") as "bottom" | "center" | "top",
              motionEffect: ([
                "modern-bold",
                "editorial-mix",
                "kinetic-highlight",
              ].includes(ev.motionEffect ?? "")
                ? ev.motionEffect
                : activePreset?.motionEffect ?? "modern-bold") as TextMotionConfig["events"][number]["motionEffect"],
              words: Array.isArray(ev.words) ? ev.words : undefined,
            })),
          }
        : fallback.textMotion;

    const motionGraphics: MotionGraphicCue[] =
      Array.isArray(parsed?.motionGraphics) && parsed.motionGraphics.length > 0
        ? parsed.motionGraphics.map((mg: Partial<MotionGraphicCue>, idx: number) => ({
            id: String(mg.id ?? `mg-${idx + 1}`),
            type: (mg.type ?? "zoom-in") as MotionGraphicType,
            start: Math.max(0, Number(mg.start ?? 0)),
            end: Math.max(Number(mg.start ?? 0) + 0.3, Number(mg.end ?? 1)),
            label: mg.label ? String(mg.label) : undefined,
            text: mg.text ? String(mg.text) : undefined,
            highlight: mg.highlight ? String(mg.highlight) : undefined,
            subLabel: mg.subLabel ? String(mg.subLabel) : undefined,
            stepNumber: mg.stepNumber ? String(mg.stepNumber) : undefined,
            bgColor: mg.bgColor ? String(mg.bgColor) : undefined,
            accentColor: mg.accentColor ? String(mg.accentColor) : undefined,
            progressColor: mg.progressColor ? String(mg.progressColor) : undefined,
            assetPath: mg.assetPath ? String(mg.assetPath) : undefined,
            scale: mg.scale ? Number(mg.scale) : undefined,
            position: mg.position,
            sfx_cue: enableSfx ? (mg.sfx_cue ? String(mg.sfx_cue) : inferDefaultSfxCue(mg as MotionGraphicCue)) : undefined,
          }))
        : enableSfx
          ? fallback.motionGraphics.map((mg) => ({ ...mg, sfx_cue: mg.sfx_cue || inferDefaultSfxCue(mg) }))
          : fallback.motionGraphics;

    onLog?.(
      "success",
      `Antigravity selesai: ${textMotion.events.length} subtitle cues, ${motionGraphics.length} motion graphic cues (${motionGraphics.map((m) => m.type).join(", ")})`,
    );

    return {
      schema: "reelcraft/full-motion@1",
      source: "llm",
      model,
      theme,
      promptUsed: promptPreview,
      playbookFilesRead,
      textMotion,
      motionGraphics,
      sfx_events: Array.isArray(parsed?.sfx_events) ? parsed.sfx_events : undefined,
    };
  } catch (err) {
    if (isJobStopped(jobId) || controller.signal.aborted || (err instanceof Error && err.message === "Stopped by User")) {
      throw new Error("Stopped by User");
    }
    onLog?.("warn", `Antigravity response fallback: ${err instanceof Error ? err.message : "parse error"}`);
    return buildFallbackFullMotion({
      transcript,
      combinedGuideline,
      customStyleGuideline,
      model,
      theme,
      assets,
      playbookFilesRead,
      promptUsed: promptPreview,
      preset: activePreset,
    });
  } finally {
    unregisterAbortController(jobId, controller);
  }
}

function appendMotionGraphicAssEvents(
  baseAss: string,
  motionGraphics: MotionGraphicCue[],
  width: number,
  height: number,
  highlightHex: string,
): string {
  const overlays = motionGraphics.filter(
    (m) => (m.type === "lower-third" || m.type === "kinetic-callout" || m.type === "badge") && (m.text || m.label),
  );
  if (overlays.length === 0) return baseAss;

  const accentAss = hexToAssColor(highlightHex, 0);
  const whiteAss = hexToAssColor("#F4F6FA", 0);
  const boxAss = hexToAssColor("#101218", 45);

  const marginLR = Math.round(width * 0.06);
  const extraStyles = [
    `Style: LowerThird,Inter,32,${whiteAss},${accentAss},${boxAss},${boxAss},0,0,0,0,100,100,0,0,3,10,0,8,${marginLR},${marginLR},${Math.round(height * 0.14)},1`,
    `Style: Callout,Inter,36,${accentAss},${whiteAss},${boxAss},${boxAss},-1,0,0,0,100,100,0,0,3,12,0,8,${marginLR},${marginLR},${Math.round(height * 0.14)},1`,
  ];

  const extraEvents: string[] = [];
  const cx = Math.round(width / 2);
  for (const mg of overlays) {
    const startTs = formatAssTime(mg.start);
    const endTs = formatAssTime(mg.end);
    const safeText = String(mg.text ?? mg.label ?? "")
      .replace(/\\/g, "\\\\")
      .replace(/\{/g, "\\{")
      .replace(/\}/g, "\\}");

    if (mg.type === "lower-third") {
      const y = Math.round(height * 0.24);
      extraEvents.push(
        `Dialogue: 1,${startTs},${endTs},LowerThird,,0,0,0,,{\\an8\\fad(180,180)\\move(${cx},${y + 18},${cx},${y},0,200)}${safeText}`,
      );
    } else {
      const y = Math.round(height * 0.14);
      extraEvents.push(
        `Dialogue: 1,${startTs},${endTs},Callout,,0,0,0,,{\\an8\\fad(140,140)\\fscx85\\fscy85\\t(0,140,\\fscx100\\fscy100)\\pos(${cx},${y})}${safeText}`,
      );
    }
  }

  return baseAss
    .replace("[Events]\n", `${extraStyles.join("\n")}\n\n[Events]\n`)
    .concat(extraEvents.join("\n") + "\n");
}

function escapeFilterPath(filePath: string): string {
  return filePath.replace(/\\/g, "\\\\").replace(/:/g, "\\:").replace(/'/g, "\\'");
}

/** Build smooth ease_in_out_cubic(p) FFmpeg expression for split_p across split-demo intervals. */
function buildSplitProgressExpr(ranges: Array<{ start: number; end: number }>, transDur = 0.42): string {
  if (ranges.length === 0) return "0";
  const terms = ranges.map((r) => {
    const s = r.start.toFixed(3);
    const e = r.end.toFixed(3);
    const d = transDur.toFixed(3);
    // p goes 0->1 during [s, s+d], stays 1 during [s+d, e-d], goes 1->0 during [e-d, e]
    const lin = `min(max(min((t-${s})/${d},(${e}-t)/${d}),0),1)`;
    return `(if(lt(${lin},0.5),4*pow(${lin},3),1-pow(-2*${lin}+2,3)/2))`;
  });
  return terms.length === 1 ? terms[0] : `min(1,${terms.join("+")})`;
}

/** Build smooth ease_in_out_sine zoom expression: continuous subtle breathing drift (1.02x..1.07x) + push-ins (up to 1.24x). */
function buildSmoothZoomExpr(zoomCues: MotionGraphicCue[], transDur = 0.5): string {
  const breathingDrift = `0.025*(1-cos(PI*t/3.2))`;
  if (zoomCues.length === 0) {
    return `(1.02+${breathingDrift})`;
  }
  const terms = zoomCues.map((z) => {
    const s = z.start.toFixed(3);
    const e = z.end.toFixed(3);
    const d = Math.min(transDur, Math.max(0.18, (z.end - z.start) * 0.35)).toFixed(3);
    const targetScale = Math.min(1.24, Math.max(1.04, z.scale ?? (z.type === "crash-zoom" ? 1.2 : 1.15)));
    const delta = Math.max(0.02, targetScale - 1.03).toFixed(4);
    const lin = `min(max(min((t-${s})/${d},(${e}-t)/${d}),0),1)`;
    return `(${delta}*0.5*(1-cos(PI*${lin})))`;
  });
  return `min(1.24,1.02+${breathingDrift}+${terms.join("+")})`;
}

export async function renderFullMotionVideo(params: {
  jobId: string;
  inputVideoPath: string;
  scenario: FullMotionScenario;
  theme?: "light" | "dark" | "reference-light" | "reference-dark";
  textStyle?: "minimalist" | "glassmorphism" | "reference-pill";
  assOutputPath: string;
  outputVideoPath: string;
  width: number;
  height: number;
  fps?: number;
  onLog?: ProcessLogger;
}): Promise<void> {
  const {
    jobId,
    inputVideoPath,
    scenario,
    theme = scenario.theme ?? "light",
    textStyle = "minimalist",
    assOutputPath,
    outputVideoPath,
    width,
    height,
    fps = 30,
    onLog,
  } = params;
  if (isJobStopped(jobId)) throw new Error("Stopped by User");

  const splitDemoCues = scenario.motionGraphics.filter(
    (m) =>
      (m.type === "split-demo-waveform" ||
        m.type === "split-demo-progress" ||
        m.type === "split-demo-light" ||
        m.type === "split-demo-dark" ||
        m.type === "split-demo-os-card") &&
      m.end > m.start,
  );
  const hudPillCues = scenario.motionGraphics.filter((m) => m.type === "hud-pill" && m.end > m.start);
  const splitRanges = splitDemoCues.map((c) => ({ start: c.start, end: c.end }));

  // 1. Build synchronized ASS subtitles (Minimalist untouched vs Glassmorphism vs Reference Pill)
  const baseAss =
    textStyle === "reference-pill"
      ? buildAssFromReferenceStyle(scenario.textMotion, width, height, {
          theme: theme.includes("dark") ? "dark" : "light",
          splitDemoRanges: splitRanges,
        })
      : textStyle === "glassmorphism"
        ? buildAssFromGlassmorphismText(scenario.textMotion, width, height, { splitDemoRanges: splitRanges })
        : buildAssFromTextMotion(scenario.textMotion, width, height, { splitDemoRanges: splitRanges });
  const fullAss = appendMotionGraphicAssEvents(
    baseAss,
    scenario.motionGraphics,
    width,
    height,
    scenario.textMotion.style.highlightColor,
  );
  writeFileSync(assOutputPath, fullAss, "utf8");

  // 2. Render 30fps Interactive Tactile Motion panels for Split-Demo cues + vector PNGs for any HUD pills
  const tactileMp4Map = new Map<string, string>();
  if (splitDemoCues.length > 0) {
    const tactileDir = path.join(SHARED_MEDIA_DIR, "processed", jobId, "tactile-panels");
    mkdirSync(tactileDir, { recursive: true });
    const panelH = Math.round(height * 0.4375); // 840px on 1080x1920
    const normalizedTheme = theme === "dark" || theme === "reference-dark" ? "dark" : "light";
    const tactileManifest = path.join(tactileDir, "manifest.json");
    const breakdown = await generateTactileSceneBreakdown({
      jobId,
      transcript: {
        duration: Math.max(...splitDemoCues.map((c) => c.end), 5),
        segments: splitDemoCues.map((c, idx) => ({
          id: idx + 1,
          start: c.start,
          end: c.end,
          text: [c.label, c.subLabel, c.text].filter(Boolean).join(" ") || "",
        })),
        words: [],
      },
      motionGraphicStyle: "smooth-split",
      onLog,
    });
    const scenes = splitDemoCues.map((cue, idx) => {
      const b = breakdown[idx % breakdown.length];
      return {
        id: cue.id,
        start: cue.start,
        end: cue.end,
        sceneType: b?.sceneType ?? ALL_TACTILE_SCENE_TYPES[idx % ALL_TACTILE_SCENE_TYPES.length],
        iconTheme: b?.iconTheme ?? ALL_ICON_THEMES[idx % ALL_ICON_THEMES.length],
      };
    });
    writeFileSync(
      tactileManifest,
      JSON.stringify(
        {
          width,
          height: panelH,
          fps,
          theme: normalizedTheme,
          lockedSplit: false,
          outDir: tactileDir,
          scenes,
        },
        null,
        2,
      ),
      "utf8",
    );
    onLog?.(
      "info",
      `Tactile Motion Renderer (${normalizedTheme === "dark" ? "Dark Mode" : "Light Mode"}): Merender ${splitDemoCues.length} panel interaktif 30fps @ ${width}x${panelH}...`,
    );
    const tactileScript = path.join(REPO_ROOT, "pipeline", "render_tactile_panel.py");
    const sysPy = existsSync("/usr/bin/python3") ? "/usr/bin/python3" : "python3";
    const { stdout } = await execFileAsync(sysPy, [tactileScript, tactileManifest], {
      cwd: REPO_ROOT,
      timeout: 60000,
    });
    const parsed = JSON.parse(stdout || "{}");
    if (Array.isArray(parsed.rendered)) {
      for (const r of parsed.rendered) {
        tactileMp4Map.set(r.id, r.video);
      }
    }
  }

  const overlayCues = [...hudPillCues];
  const overlayPngMap = new Map<string, string>();
  if (overlayCues.length > 0) {
    const overlayDir = path.join(SHARED_MEDIA_DIR, "processed", jobId, "overlays");
    mkdirSync(overlayDir, { recursive: true });
    const manifestPath = path.join(overlayDir, "manifest.json");
    writeFileSync(
      manifestPath,
      JSON.stringify({ width, height, theme, outDir: overlayDir, cues: overlayCues }, null, 2),
      "utf8",
    );
    onLog?.("info", `Overlay Renderer (${theme === "dark" ? "Dark Mode" : "Light Mode"}): Membuat ${overlayCues.length} komponen HUD...`);
    const scriptPath = path.join(REPO_ROOT, "pipeline", "render_overlays.py");
    const sysPy = existsSync("/usr/bin/python3") ? "/usr/bin/python3" : "python3";
    const { stdout } = await execFileAsync(sysPy, [scriptPath, manifestPath], {
      cwd: REPO_ROOT,
      timeout: 15000,
    });
    const parsed = JSON.parse(stdout || "{}");
    if (Array.isArray(parsed.rendered)) {
      for (const r of parsed.rendered) {
        overlayPngMap.set(r.id, r.png);
      }
    }
  }

  mkdirSync(path.dirname(outputVideoPath), { recursive: true });
  const tempOut = outputVideoPath.replace(/\.mp4$/i, ".part.mp4");
  registerTempFile(jobId, tempOut);

  // 3. Camera Framing, Face Detection (Haar Cascade), Sub-Pixel Affine Warp & Light Leak
  const zoomCues = scenario.motionGraphics.filter(
    (m) => (m.type === "zoom-in" || m.type === "zoom-out" || m.type === "crash-zoom") && m.end > m.start,
  );
  const splitPExpr = buildSplitProgressExpr(splitRanges, 0.42);
  const zoomExpr = buildSmoothZoomExpr(zoomCues, 0.5);

  const cv2Candidates = [
    process.env.REELCRAFT_CV2_PYTHON || "",
    "/home/alvinjauhari/.local/share/uv/tools/browser-act-cli/bin/python",
    path.join(REPO_ROOT, ".venv", "bin", "python"),
    "/usr/bin/python3",
  ].filter((p) => p && existsSync(p));

  let cv2Python: string | null = null;
  for (const py of cv2Candidates) {
    try {
      await execFileAsync(py, ["-c", "import cv2, numpy"], { timeout: 3000 });
      cv2Python = py;
      break;
    } catch {
      // try next
    }
  }

  const inputs: string[] = [];
  let nextInputIdx = 0;
  const filters: string[] = [];
  let vLabel = "";
  let audioMap = "0:a?";

  if (cv2Python) {
    const workDir = path.join(SHARED_MEDIA_DIR, "processed", jobId, "overlays");
    mkdirSync(workDir, { recursive: true });
    const normVideoPath = path.join(workDir, "norm.mp4");
    const camVideoPath = path.join(workDir, "cam.mp4");
    const camConfigPath = path.join(workDir, "camera_config.json");

    await execFileAsync(
      "ffmpeg",
      [
        "-hide_banner", "-y", "-nostdin",
        "-i", inputVideoPath,
        "-vf", `fps=${fps},scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1`,
        "-an", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "12", "-pix_fmt", "yuv420p",
        normVideoPath,
      ],
      { cwd: REPO_ROOT, timeout: 30000 },
    );

    const lightLeakAt =
      splitDemoCues.length >= 2
        ? Number((splitDemoCues[1].end - 0.1).toFixed(3))
        : splitDemoCues.length === 1
          ? Number((splitDemoCues[0].end - 0.1).toFixed(3))
          : null;

    writeFileSync(
      camConfigPath,
      JSON.stringify(
        {
          inputVideo: normVideoPath,
          outputVideo: camVideoPath,
          width,
          height,
          fps,
          splitRanges,
          zoomCues,
          lightLeakAt,
          lightLeakDur: 0.34,
        },
        null,
        2,
      ),
      "utf8",
    );

    onLog?.("info", "Camera Transform (OpenCV): Deteksi wajah + warpAffine sub-pixel + Light Leak #FC9301...");
    const camScript = path.join(REPO_ROOT, "pipeline", "camera_transform.py");
    const camOut = await new Promise<string>((resolve, reject) => {
      const child = spawn(cv2Python!, [camScript, "--config", camConfigPath], {
        cwd: REPO_ROOT,
        stdio: ["ignore", "pipe", "pipe"],
      });
      registerProcess(jobId, child, "text-motion");
      const outChunks: string[] = [];
      const errChunks: string[] = [];
      child.stdout.on("data", (d) => outChunks.push(d.toString()));
      child.stderr.on("data", (d) => {
        errChunks.push(d.toString());
        if (errChunks.length > 20) errChunks.shift();
      });
      child.on("error", reject);
      child.on("close", (code, signal) => {
        if (isJobStopped(jobId) || signal === "SIGTERM" || signal === "SIGKILL") {
          reject(new Error("Stopped by User"));
          return;
        }
        if (code === 0) resolve(outChunks.join(""));
        else reject(new Error(`camera_transform.py failed (code ${code}): ${errChunks.join("").slice(-300)}`));
      });
    });
    const faceLine = camOut.trim().split("\n").find((l) => l.includes("face_detected"));
    if (faceLine) {
      try {
        const f = JSON.parse(faceLine);
        onLog?.("info", `Face Anchor terdeteksi: (${f.face_cx}, ${f.face_cy}) px → target_cy 44% → 71% H`);
      } catch {
        // ignore
      }
    }

    inputs.push("-i", camVideoPath, "-i", inputVideoPath);
    nextInputIdx = 2;
    vLabel = "0:v";
    audioMap = "1:a?";
  } else {
    inputs.push("-i", inputVideoPath);
    nextInputIdx = 1;
    filters.push(
      `[0:v]fps=${fps},scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1[vnorm]`,
    );
    vLabel = "vnorm";

    const faceCx = (width * 0.5).toFixed(1);
    const faceCy = (height * 0.41).toFixed(1);
    const targetCx = (width * 0.5).toFixed(1);
    const fullCy = (height * 0.44).toFixed(1);
    const splitCy = (height * 0.71).toFixed(1);

    const effZoom = `((${zoomExpr})*(1-0.12*(${splitPExpr})))`;
    const targetCy = `(${fullCy}+(${splitCy}-${fullCy})*(${splitPExpr}))`;

    filters.push(`[${vLabel}]split[vbg_src][vspeak_src]`);
    filters.push(`[vbg_src]boxblur=24:2,setsar=1[vbg]`);
    filters.push(
      `[vspeak_src]scale=w='trunc(iw*(${effZoom})/2)*2':h='trunc(ih*(${effZoom})/2)*2':eval=frame:flags=lanczos[vspeak]`,
    );
    filters.push(
      `[vbg][vspeak]overlay=x='(${targetCx})-(${effZoom})*${faceCx}':y='min((${splitPExpr})*900,(${targetCy})-(${effZoom})*${faceCy})':shortest=1[vcam]`,
    );
    vLabel = "vcam";
  }

  // Composite Split-Demo top panels with ease_in_out_cubic (0.42s) vertical slide
  const panelH = Math.round(850 * (width / 1080));
  let ovIdx = 0;
  for (const cue of splitDemoCues) {
    const mp4Path = tactileMp4Map.get(cue.id);
    if (!mp4Path || !existsSync(mp4Path)) continue;
    const inputIdx = nextInputIdx++;
    inputs.push("-itsoffset", cue.start.toFixed(3), "-i", mp4Path);

    const cueSplitExpr = buildSplitProgressExpr([{ start: cue.start, end: cue.end }], 0.42);
    const yExpr = `-${panelH}+${panelH}*(${cueSplitExpr})`;
    const nextTag = `vsplit${ovIdx}`;
    filters.push(
      `[${vLabel}][${inputIdx}:v]overlay=x=0:y='${yExpr}':eof_action=pass:enable='between(t,${cue.start.toFixed(3)},${cue.end.toFixed(3)})'[${nextTag}]`,
    );
    vLabel = nextTag;
    ovIdx += 1;
  }

  // Composite Floating HUD Pills (padding-top: 56px, 28px gap above main card at Y=180px)
  for (const cue of hudPillCues) {
    const pngPath = overlayPngMap.get(cue.id);
    if (!pngPath || !existsSync(pngPath)) continue;
    const inputIdx = nextInputIdx++;
    inputs.push("-loop", "1", "-t", String(Math.max(0.5, cue.end - cue.start + 1.0)), "-i", pngPath);
    const scale = width / 1080;
    const targetY = Math.round(56 * scale);
    const startY = -Math.round(120 * scale);
    const cueP = buildSplitProgressExpr([{ start: cue.start, end: cue.end }], 0.38);
    const yExpr = `${startY}+(${targetY - startY})*(${cueP})`;
    const nextTag = `vhud${ovIdx}`;
    filters.push(
      `[${vLabel}][${inputIdx}:v]overlay=x=(W-w)/2:y='${yExpr}':shortest=0:enable='between(t,${cue.start.toFixed(3)},${cue.end.toFixed(3)})'[${nextTag}]`,
    );
    vLabel = nextTag;
    ovIdx += 1;
  }

  // Composite user-uploaded B-Roll images
  const brollCues = scenario.motionGraphics.filter((m) => m.type === "b-roll-overlay" && m.assetPath);
  const isPortrait = width < height;
  for (const cue of brollCues) {
    const absAsset = path.isAbsolute(cue.assetPath!) ? cue.assetPath! : path.join(REPO_ROOT, cue.assetPath!);
    if (!existsSync(absAsset)) continue;
    const inputIdx = nextInputIdx++;
    inputs.push("-i", absAsset);
    const cardW = isPortrait ? Math.round(width * 0.72) : Math.round(width * 0.36);
    const maxCardH = Math.round(height * 0.24);
    const marginX = Math.round(width * 0.06);
    const posX = isPortrait
      ? "(W-w)/2"
      : cue.position === "top-left" || cue.position === "bottom-left"
        ? String(marginX)
        : cue.position === "center"
          ? "(W-w)/2"
          : `W-w-${marginX}`;
    const posY = String(Math.round(height * 0.13));
    const scaledTag = `ov${ovIdx}`;
    const nextTag = `vov${ovIdx}`;
    filters.push(`[${inputIdx}:v]scale=${cardW}:${maxCardH}:force_original_aspect_ratio=decrease[${scaledTag}]`);
    filters.push(
      `[${vLabel}][${scaledTag}]overlay=x=${posX}:y=${posY}:enable='between(t,${cue.start.toFixed(3)},${cue.end.toFixed(3)})'[${nextTag}]`,
    );
    vLabel = nextTag;
    ovIdx += 1;
  }

  // Original natural video colors (NO color grading)
  if (textStyle === "reference-pill" && scenario.textMotion.events.length > 0) {
    const capDir = path.join(SHARED_MEDIA_DIR, "processed", jobId, "ref-captions");
    mkdirSync(capDir, { recursive: true });
    const capManifestPath = path.join(capDir, "manifest.json");
    writeFileSync(
      capManifestPath,
      JSON.stringify(
        {
          width,
          theme: theme.includes("dark") ? "dark" : "light",
          outDir: capDir,
          events: scenario.textMotion.events.map((e) => ({ id: e.id, text: e.text })),
        },
        null,
        2,
      ),
      "utf8",
    );
    onLog?.("info", `Reference Pill Captions: Merender ${scenario.textMotion.events.length} rounded glass pills (2x supersampled)...`);
    const capScript = path.join(REPO_ROOT, "pipeline", "render_reference_captions.py");
    const sysPy = existsSync("/usr/bin/python3") ? "/usr/bin/python3" : "python3";
    const { stdout: capOut } = await execFileAsync(sysPy, [capScript, capManifestPath], {
      cwd: REPO_ROOT,
      timeout: 20000,
    });
    const capParsed = JSON.parse(capOut || "{}");
    const capMap = new Map<string, { png: string; w: number; h: number }>();
    if (Array.isArray(capParsed.rendered)) {
      for (const item of capParsed.rendered) {
        capMap.set(item.id, { png: item.png, w: item.w, h: item.h });
      }
    }

    for (const ev of scenario.textMotion.events) {
      const cap = capMap.get(ev.id);
      if (!cap || !existsSync(cap.png)) continue;
      const inputIdx = nextInputIdx++;
      inputs.push("-loop", "1", "-t", String(Math.max(0.35, ev.end - ev.start + 0.2)), "-i", cap.png);
      const yExpr = `${Math.round(height * 0.70)}+${Math.round(height * 0.06)}*(${splitPExpr})-h/2`;
      const nextTag = `vcap${ovIdx}`;
      filters.push(
        `[${vLabel}][${inputIdx}:v]overlay=x=(W-w)/2:y='${yExpr}':shortest=0:enable='between(t,${ev.start.toFixed(3)},${ev.end.toFixed(3)})'[${nextTag}]`,
      );
      vLabel = nextTag;
      ovIdx += 1;
    }
    filters.push(`[${vLabel}]null[vout]`);
  } else {
    const fontsDir = path.join(REPO_ROOT, "assets", "fonts");
    filters.push(
      `[${vLabel}]ass=${escapeFilterPath(assOutputPath)}:fontsdir=${escapeFilterPath(fontsDir)}[vout]`,
    );
  }

  onLog?.(
    "info",
    `FFmpeg: Merender ${width}x${height} @ ${fps}fps (${splitDemoCues.length} Split-Demo, ${hudPillCues.length} HUD Pill, ${zoomCues.length} Smooth Zoom)...`,
  );

  const args = [
    "-hide_banner",
    "-y",
    "-nostdin",
    ...inputs,
    "-filter_complex",
    filters.join(";"),
    "-map",
    "[vout]",
    "-map",
    audioMap,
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
    "aac",
    "-b:a",
    "192k",
    "-ar",
    "48000",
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
        reject(new Error(`FFmpeg full-motion render failed (code ${code}): ${stderrTail.join("").slice(-400)}`));
      }
    });
  });
}
