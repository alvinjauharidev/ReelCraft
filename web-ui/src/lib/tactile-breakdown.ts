import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { getAntigravityConfig } from "./env";
import { registerAbortController, unregisterAbortController } from "./job-registry";
import { REPO_ROOT } from "./paths";
import type { ProcessLogger } from "./full-motion";
import type { TranscriptData } from "./text-motion";

export type TactileSceneType =
  | "connect-power-up"
  | "state-flip"
  | "scan-extract"
  | "toggle-panel"
  | "gauge-meter"
  | "grid-reticle";

export type TactileIconTheme =
  | "ai-spark"
  | "timeline-cut"
  | "audio-wave"
  | "device-chip"
  | "rocket-speed"
  | "lock-shield";

export const ALL_TACTILE_SCENE_TYPES: TactileSceneType[] = [
  "connect-power-up",
  "state-flip",
  "scan-extract",
  "toggle-panel",
  "gauge-meter",
  "grid-reticle",
];

export const ALL_ICON_THEMES: TactileIconTheme[] = [
  "ai-spark",
  "timeline-cut",
  "audio-wave",
  "device-chip",
  "rocket-speed",
  "lock-shield",
];

export interface TactileSceneSpec {
  id: string;
  start: number;
  end: number;
  sceneType: TactileSceneType;
  iconTheme: TactileIconTheme;
}

function loadTactileGuideline(): string {
  const p = path.join(REPO_ROOT, "playbook", "shared", "consistent_tactile_motion_guidelines.md");
  return existsSync(p) ? readFileSync(p, "utf8") : "";
}

function pickIconTheme(text: string, idx: number): TactileIconTheme {
  const lower = text.toLowerCase();
  if (/ai|agent|prompt|model|otomatis|auto|magic|skill/.test(lower)) return "ai-spark";
  if (/edit|potong|cut|video|klip|clip|timeline|frame/.test(lower)) return "timeline-cut";
  if (/suara|audio|bicara|ngomong|sound|voice|mic/.test(lower)) return "audio-wave";
  if (/lokal|local|cloud|gratis|aman|privacy|device|komputer|laptop/.test(lower)) return "device-chip";
  if (/cepat|fast|instant|upload|publish|hasil|kualitas/.test(lower)) return "rocket-speed";
  return ALL_ICON_THEMES[idx % ALL_ICON_THEMES.length];
}

function enforceNoConsecutiveRepeats(scenes: TactileSceneSpec[]): TactileSceneSpec[] {
  let prevScene: TactileSceneType | null = null;
  return scenes.map((sc, idx) => {
    let st = ALL_TACTILE_SCENE_TYPES.includes(sc.sceneType)
      ? sc.sceneType
      : ALL_TACTILE_SCENE_TYPES[idx % ALL_TACTILE_SCENE_TYPES.length];
    if (st === prevScene) {
      const nextIdx = (ALL_TACTILE_SCENE_TYPES.indexOf(st) + 1) % ALL_TACTILE_SCENE_TYPES.length;
      st = ALL_TACTILE_SCENE_TYPES[nextIdx];
    }
    prevScene = st;

    const it = ALL_ICON_THEMES.includes(sc.iconTheme)
      ? sc.iconTheme
      : ALL_ICON_THEMES[idx % ALL_ICON_THEMES.length];

    return { ...sc, sceneType: st, iconTheme: it };
  });
}

export function buildTranscriptDerivedBreakdown(transcript: TranscriptData): TactileSceneSpec[] {
  const duration = Math.max(2, Number(transcript.duration || 10));
  const segs = transcript.segments ?? [];
  const count = duration < 7 ? 2 : duration < 15 ? 3 : Math.min(6, Math.max(3, Math.round(duration / 4.0)));
  const span = duration / count;

  const scenes: TactileSceneSpec[] = [];
  for (let i = 0; i < count; i++) {
    const start = Number((i * span).toFixed(3));
    const end = Number((i === count - 1 ? duration + 0.05 : (i + 1) * span).toFixed(3));
    const windowText = segs
      .filter((s) => s.end > start && s.start < end)
      .map((s) => s.text)
      .join(" ");

    scenes.push({
      id: `scene-${i + 1}`,
      start,
      end,
      sceneType: ALL_TACTILE_SCENE_TYPES[i % ALL_TACTILE_SCENE_TYPES.length],
      iconTheme: pickIconTheme(windowText, i),
    });
  }
  return enforceNoConsecutiveRepeats(scenes);
}

export async function generateTactileSceneBreakdown(params: {
  jobId: string;
  transcript: TranscriptData;
  motionGraphicStyle: "smooth-split" | "locked-split";
  model?: string;
  onLog?: ProcessLogger;
}): Promise<TactileSceneSpec[]> {
  const { jobId, transcript, motionGraphicStyle, onLog } = params;
  const { baseUrl, apiKey, defaultModel } = getAntigravityConfig();
  const model = params.model?.trim() || defaultModel;
  const duration = Math.max(2, Number(transcript.duration || 10));

  if (!apiKey) {
    const fb = buildTranscriptDerivedBreakdown(transcript);
    onLog?.(
      "info",
      `Pure Visual Breakdown (${motionGraphicStyle}): ${fb.length} scene (${fb.map((s) => `${s.sceneType}:${s.iconTheme}`).join(" → ")})`,
    );
    return fb;
  }

  const guideline = loadTactileGuideline();
  const systemPrompt = [
    "You are an AI Visual Motion Director creating a 100% PURE VISUAL (ZERO-TEXT) Scene Breakdown.",
    "Analyze the spoken transcript + timestamps and divide the video into 3-6 logical narrative beats covering [0, duration].",
    "For EACH beat, choose ONLY:",
    '  - "sceneType": "connect-power-up" | "state-flip" | "scan-extract" | "toggle-panel" | "gauge-meter" | "grid-reticle"',
    '  - "iconTheme": "ai-spark" | "timeline-cut" | "audio-wave" | "device-chip" | "rocket-speed" | "lock-shield"',
    "",
    "STRICT RULES:",
    "1. ZERO TEXT: Do NOT output any titles, labels, captions, or transcript words.",
    "2. ANTI-REPETITION: NEVER use the same `sceneType` on two consecutive scenes.",
    "3. `start` and `end` must cover [0, duration] continuously without gaps.",
    "",
    guideline.slice(0, 5000),
    "",
    'Output STRICT JSON only: { "scenes": [ { "id": "scene-1", "start": 0, "end": 4.2, "sceneType": "connect-power-up", "iconTheme": "ai-spark" } ] }',
  ].join("\n");

  const controller = new AbortController();
  registerAbortController(jobId, controller);
  try {
    const res = await fetch(`${baseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        temperature: 0.25,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt },
          {
            role: "user",
            content: JSON.stringify({
              duration,
              motionGraphicStyle,
              segments: (transcript.segments ?? []).map((s) => ({
                start: s.start,
                end: s.end,
                text: s.text,
              })),
            }),
          },
        ],
      }),
    });

    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const raw = String(data?.choices?.[0]?.message?.content ?? "")
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();
    const parsed = JSON.parse(raw) as { scenes?: Array<Partial<TactileSceneSpec>> };
    if (!Array.isArray(parsed.scenes) || parsed.scenes.length === 0) {
      throw new Error("Empty scenes");
    }

    const sanitized: TactileSceneSpec[] = parsed.scenes.map((sc, idx) => {
      const start = Math.max(0, Number(sc.start ?? 0));
      const end = Math.min(duration + 0.05, Math.max(start + 1.0, Number(sc.end ?? duration)));
      return {
        id: String(sc.id ?? `scene-${idx + 1}`),
        start: Number(start.toFixed(3)),
        end: Number(end.toFixed(3)),
        sceneType: (sc.sceneType as TactileSceneType) || ALL_TACTILE_SCENE_TYPES[idx % ALL_TACTILE_SCENE_TYPES.length],
        iconTheme: (sc.iconTheme as TactileIconTheme) || ALL_ICON_THEMES[idx % ALL_ICON_THEMES.length],
      };
    });

    const finalScenes = enforceNoConsecutiveRepeats(sanitized);
    onLog?.(
      "success",
      `Antigravity Pure Visual Breakdown (${model}): ${finalScenes.length} scene (${finalScenes.map((s) => `${s.sceneType}:${s.iconTheme}`).join(" → ")})`,
    );
    return finalScenes;
  } catch {
    const fb = buildTranscriptDerivedBreakdown(transcript);
    onLog?.(
      "info",
      `Pure Visual Breakdown (${motionGraphicStyle}): ${fb.length} scene (${fb.map((s) => `${s.sceneType}:${s.iconTheme}`).join(" → ")})`,
    );
    return fb;
  } finally {
    unregisterAbortController(jobId, controller);
  }
}
