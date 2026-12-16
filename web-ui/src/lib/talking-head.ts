import { execFile, spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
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
import { parseTextMotionPresets, type TextMotionPreset } from "./playbooks";
import { buildAssFromGlassmorphismText } from "./text-glassmorphism";
import {
  buildAssFromTextMotion,
  buildFallbackTextMotion,
  type TextMotionConfig,
  type TranscriptData,
} from "./text-motion";
import type { ProcessLogger, UploadedAssetRef } from "./full-motion";
import { buildMasterSystemPrompt, extractTopicAgnosticCueFromText } from "./master-prompt";
import { inferDefaultSfxCue } from "./sfx";

const execFileAsync = promisify(execFile);

export type TalkingHeadCueType =
  | "th-hermes-env"
  | "th-hermes-window"
  | "zoom-in"
  | "crash-zoom"
  | "b-roll-overlay";

export interface TalkingHeadCue {
  id: string;
  type: TalkingHeadCueType;
  start: number;
  end: number;
  eyebrow?: string;
  headline?: string;
  badge?: string;
  subLabel?: string;
  negativeText?: string;
  appName?: string;
  text?: string;
  footerLeft?: string;
  stepNumber?: string;
  stepTotal?: string;
  scale?: number;
  assetPath?: string;
  sfx_cue?: string;
}

export interface TalkingHeadScenario {
  schema: "reelcraft/talking-head@1";
  mode: "talking_head";
  textStyle: "minimalist" | "glassmorphism";
  source: "llm" | "playbook-fallback";
  model: string;
  playbookFilesRead: string[];
  textMotion: TextMotionConfig;
  motionGraphics: TalkingHeadCue[];
  sfx_events?: Array<{ id?: string; start: number; sfx_cue: string; pitch?: number }>;
}

function loadTalkingHeadPlaybooks(): Array<{ relativePath: string; content: string }> {
  const dir = path.join(REPO_ROOT, "playbook-talking-head");
  if (!existsSync(dir)) return [];
  const files = readdirSync(dir)
    .filter((f) => f.endsWith(".md") || f.endsWith(".json"))
    .sort();
  return files.map((f) => ({
    relativePath: `playbook-talking-head/${f}`,
    content: readFileSync(path.join(dir, f), "utf8"),
  }));
}

function buildFallbackTalkingHead(params: {
  transcript: TranscriptData;
  combinedGuideline: string;
  model: string;
  textStyle: "minimalist" | "glassmorphism";
  assets: UploadedAssetRef[];
  playbookFilesRead: string[];
  preset?: TextMotionPreset | null;
}): TalkingHeadScenario {
  const { transcript, combinedGuideline, model, textStyle, assets, playbookFilesRead, preset } = params;
  const textMotion = buildFallbackTextMotion(transcript, combinedGuideline, model, preset);
  const duration = Math.max(transcript.duration || 0, 1);
  const segs = transcript.segments ?? [];
  const cues: TalkingHeadCue[] = [];

  // 1. Opening subtle push-in
  if (duration >= 1.5) {
    cues.push({
      id: "th-zoom-1",
      type: "zoom-in",
      start: 0.0,
      end: Math.min(1.8, duration * 0.2),
      scale: 1.05,
    });
  }

  // 2. First 50:50 Top Canvas Module: Topic-Agnostic Highlight / Comparison Card
  if (duration >= 2.5) {
    const s1 = Math.min(0.8, duration * 0.1);
    const e1 = Math.min(duration - 0.5, Math.max(s1 + 2.8, duration * 0.48));
    const seg1 = segs.find((s) => s.end > s1) ?? segs[0];
    const info1 = extractTopicAgnosticCueFromText(seg1?.text || "", 0);
    cues.push({
      id: "th-env-1",
      type: "th-hermes-env",
      start: Number(s1.toFixed(2)),
      end: Number(e1.toFixed(2)),
      eyebrow: info1.label,
      headline: info1.highlight,
      badge: info1.kind === "metric" ? info1.highlight : info1.label,
      subLabel: info1.subLabel,
      negativeText: info1.negativeText || "",
      footerLeft: info1.label,
      stepNumber: "01",
      stepTotal: "02",
    });
  }

  // 3. Second 50:50 Top Canvas Module: Topic-Agnostic Checklist / Progress Window (#0D1117)
  if (duration >= 5.5) {
    const s2 = Number((duration * 0.5).toFixed(2));
    const e2 = Number(Math.min(duration - 0.3, s2 + Math.max(2.6, duration * 0.44)).toFixed(2));
    const seg2 = segs.find((s) => s.start >= s2 * 0.8) ?? segs[Math.floor(segs.length / 2)] ?? segs[0];
    const info2 = extractTopicAgnosticCueFromText(seg2?.text || "", 1);
    cues.push({
      id: "th-win-1",
      type: "th-hermes-window",
      start: s2,
      end: e2,
      eyebrow: info2.label,
      headline: info2.highlight,
      appName: info2.label.toLowerCase().replace(/\s+/g, "-"),
      text: info2.positiveText
        ? `✕ ${info2.negativeText} → ✓ ${info2.positiveText}`
        : info2.items
          ? info2.items.map((it) => `✓ ${it}`).join(" · ")
          : info2.subLabel,
      subLabel: info2.subLabel,
      footerLeft: info2.label,
      stepNumber: "02",
      stepTotal: "02",
    });
    cues.push({
      id: "th-zoom-2",
      type: "zoom-in",
      start: s2,
      end: Number(Math.min(duration, s2 + 2.2).toFixed(2)),
      scale: 1.12,
    });
  }

  assets.forEach((asset, idx) => {
    if (!asset.path) return;
    const seg = segs[Math.min(idx + 1, Math.max(0, segs.length - 1))];
    const start = seg ? seg.start : Math.min(duration * 0.3, idx * 3 + 1);
    const end = Math.min(duration, start + 3.0);
    if (end > start + 0.4) {
      cues.push({
        id: `th-broll-${idx + 1}`,
        type: "b-roll-overlay",
        start: Number(start.toFixed(2)),
        end: Number(end.toFixed(2)),
        assetPath: asset.path,
      });
    }
  });

  return {
    schema: "reelcraft/talking-head@1",
    mode: "talking_head",
    textStyle,
    source: "playbook-fallback",
    model,
    playbookFilesRead,
    textMotion,
    motionGraphics: cues,
  };
}

export async function generateTalkingHeadScenario(params: {
  jobId: string;
  transcript: TranscriptData;
  textMotionPresetId?: string;
  textStyle?: "minimalist" | "glassmorphism";
  customStyleGuideline?: string;
  customPrompt?: string;
  assets?: UploadedAssetRef[];
  model?: string;
  enableSfx?: boolean;
  onLog?: ProcessLogger;
}): Promise<TalkingHeadScenario> {
  const {
    jobId,
    transcript,
    textMotionPresetId,
    textStyle = "minimalist",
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

  const thDocs = loadTalkingHeadPlaybooks();
  const playbookFilesRead = thDocs.map((d) => d.relativePath);
  const playbookSection = thDocs.map((d) => `### ${d.relativePath}\n${d.content}`).join("\n\n");

  const hermesPath = path.join(REPO_ROOT, "Style Guideline", "style_guideline_hermes_cua_video.md");
  const hermesText = existsSync(hermesPath) ? readFileSync(hermesPath, "utf8") : "";

  const combinedGuideline = [
    customStyleGuideline.trim() ? `User Custom Style Guideline:\n${customStyleGuideline.trim()}` : "",
    playbookSection,
  ]
    .filter(Boolean)
    .join("\n\n");

  onLog?.(
    "info",
    `Talking Head Mode (${textStyle}): Membaca playbook-talking-head/ + style_guideline_hermes_cua_video.md...`,
  );

  if (!apiKey) {
    onLog?.(
      "warn",
      `Antigravity API key belum diset di .env — menyusun Talking Head Hermes/CUA 50:50 timeline (${model})...`,
    );
    const fb = buildFallbackTalkingHead({
      transcript,
      combinedGuideline,
      model,
      textStyle,
      assets,
      playbookFilesRead,
      preset: activePreset,
    });
    onLog?.(
      "success",
      `Talking Head timeline tersusun: ${fb.textMotion.events.length} subtitle cues (${textStyle}), ${fb.motionGraphics.length} Hermes/CUA UI cues`,
    );
    return fb;
  }

  const systemPrompt = buildMasterSystemPrompt({
    roleHeader: [
      "You are a Senior Talking-Head Video Editor for ReelCraft.",
      "Follow the 50:50 Split-Screen layout zones (0-960px Top Canvas + 960-1920px Bottom Talking Head) using `th-hermes-env` and `th-hermes-window` modules, but populate ALL text, labels, badges, and headlines dynamically from the user's transcript.",
    ].join("\n"),
    playbookContent: hermesText.slice(0, 7000),
    enableSfx,
    schemaBlock:
      "Return ONLY valid JSON (no markdown fences) with keys `textMotion` and `motionGraphics`. Every eyebrow, headline, badge, text, and subLabel MUST be derived from the user's `segments`.",
  });

  const controller = new AbortController();
  registerAbortController(jobId, controller, "text-motion");

  try {
    const res = await fetch(`${baseUrl}/v1/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model,
        temperature: 0.25,
        messages: [
          { role: "system", content: systemPrompt },
          {
            role: "user",
            content: JSON.stringify({
              duration: transcript.duration,
              textStyle,
              customPrompt: customPrompt.trim() || null,
              assets,
              segments: transcript.segments ?? [],
              words: (transcript.words ?? []).slice(0, 400).map((w) => ({ t: w.text, s: w.start, e: w.end })),
            }),
          },
        ],
      }),
      signal: controller.signal,
    });

    if (isJobStopped(jobId) || controller.signal.aborted) throw new Error("Stopped by User");
    const fallback = buildFallbackTalkingHead({
      transcript,
      combinedGuideline,
      model,
      textStyle,
      assets,
      playbookFilesRead,
      preset: activePreset,
    });
    if (!res.ok) return fallback;

    const data = await res.json();
    const raw = String(data?.choices?.[0]?.message?.content ?? "");
    const parsed = JSON.parse(raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim());

    const hasUserCaptions = (transcript.segments?.length ?? 0) > 0;
    const textMotion =
      !hasUserCaptions && parsed?.textMotion?.events?.length > 0
        ? { ...fallback.textMotion, source: "llm" as const, events: parsed.textMotion.events }
        : fallback.textMotion;
    const rawMgs: TalkingHeadCue[] =
      Array.isArray(parsed?.motionGraphics) && parsed.motionGraphics.length > 0
        ? parsed.motionGraphics
        : fallback.motionGraphics;
    const motionGraphics: TalkingHeadCue[] = enableSfx
      ? rawMgs.map((mg) => ({ ...mg, sfx_cue: mg.sfx_cue || inferDefaultSfxCue(mg) }))
      : rawMgs;

    onLog?.(
      "success",
      `Talking Head Antigravity selesai: ${textMotion.events.length} subtitle cues (${textStyle}), ${motionGraphics.length} Hermes/CUA cues`,
    );
    return {
      schema: "reelcraft/talking-head@1",
      mode: "talking_head",
      textStyle,
      source: "llm",
      model,
      playbookFilesRead,
      textMotion,
      motionGraphics,
      sfx_events: Array.isArray(parsed?.sfx_events) ? parsed.sfx_events : undefined,
    };
  } catch (err) {
    if (isJobStopped(jobId) || controller.signal.aborted || (err instanceof Error && err.message === "Stopped by User")) {
      throw new Error("Stopped by User");
    }
    return buildFallbackTalkingHead({
      transcript,
      combinedGuideline,
      model,
      textStyle,
      assets,
      playbookFilesRead,
      preset: activePreset,
    });
  } finally {
    unregisterAbortController(jobId, controller);
  }
}

function escapeFilterPath(filePath: string): string {
  return filePath.replace(/\\/g, "\\\\").replace(/:/g, "\\:").replace(/'/g, "\\'");
}

export async function renderTalkingHeadVideo(params: {
  jobId: string;
  inputVideoPath: string;
  scenario: TalkingHeadScenario;
  assOutputPath: string;
  outputVideoPath: string;
  width: number;
  height: number;
  fps?: number;
  onLog?: ProcessLogger;
}): Promise<void> {
  const { jobId, inputVideoPath, scenario, assOutputPath, outputVideoPath, width, height, fps = 30, onLog } = params;
  if (isJobStopped(jobId)) throw new Error("Stopped by User");

  const uiCues = scenario.motionGraphics.filter(
    (m) => (m.type === "th-hermes-env" || m.type === "th-hermes-window") && m.end > m.start,
  );
  const splitRanges = uiCues.map((c) => ({ start: c.start, end: c.end }));

  // 1. Build subtitles according to selected Text Style (Minimalist vs Glassmorphism)
  const fullAss =
    scenario.textStyle === "glassmorphism"
      ? buildAssFromGlassmorphismText(scenario.textMotion, width, height, {
          isTalkingHeadSplit: splitRanges.length > 0,
          splitDemoRanges: splitRanges,
        })
      : buildAssFromTextMotion(scenario.textMotion, width, height, { splitDemoRanges: splitRanges });
  writeFileSync(assOutputPath, fullAss, "utf8");

  // 2. Render Hermes/CUA 50:50 Top Canvas UI Overlays (1080x960 @ 2x supersampled)
  const overlayPngMap = new Map<string, string>();
  const workDir = path.join(SHARED_MEDIA_DIR, "processed", jobId, "th-overlays");
  if (uiCues.length > 0) {
    mkdirSync(workDir, { recursive: true });
    const manifestPath = path.join(workDir, "manifest.json");
    writeFileSync(
      manifestPath,
      JSON.stringify({ width, height, outDir: workDir, cues: uiCues }, null, 2),
      "utf8",
    );
    onLog?.("info", `Talking Head Overlay Renderer: Membuat ${uiCues.length} Hermes/CUA 50:50 Top Canvas modules...`);
    const scriptPath = path.join(REPO_ROOT, "pipeline", "render_talking_head_overlays.py");
    const sysPy = existsSync("/usr/bin/python3") ? "/usr/bin/python3" : "python3";
    const { stdout } = await execFileAsync(sysPy, [scriptPath, manifestPath], { cwd: REPO_ROOT, timeout: 15000 });
    const parsed = JSON.parse(stdout || "{}");
    if (Array.isArray(parsed.rendered)) {
      for (const r of parsed.rendered) overlayPngMap.set(r.id, r.png);
    }
  }

  mkdirSync(path.dirname(outputVideoPath), { recursive: true });
  const tempOut = outputVideoPath.replace(/\.mp4$/i, ".part.mp4");
  registerTempFile(jobId, tempOut);

  // 3. Bottom 50% Talking Head framing (target_cy = 0.75 * H = 1440px when Top Canvas is active)
  const zoomCues = scenario.motionGraphics.filter(
    (m) => (m.type === "zoom-in" || m.type === "crash-zoom") && m.end > m.start,
  );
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

    writeFileSync(
      camConfigPath,
      JSON.stringify({
        inputVideo: normVideoPath,
        outputVideo: camVideoPath,
        width,
        height,
        fps,
        splitRanges,
        splitTargetCy: 0.75,
        zoomCues,
        lightLeakAt: null,
      }),
      "utf8",
    );

    onLog?.("info", "Talking Head Camera (OpenCV): Face Anchor framing 50:50 (target_cy 44% -> 75% H)...");
    const camScript = path.join(REPO_ROOT, "pipeline", "camera_transform.py");
    await new Promise<void>((resolve, reject) => {
      const child = spawn(cv2Python!, [camScript, "--config", camConfigPath], {
        cwd: REPO_ROOT,
        stdio: ["ignore", "pipe", "pipe"],
      });
      registerProcess(jobId, child, "text-motion");
      const errChunks: string[] = [];
      child.stderr.on("data", (d) => errChunks.push(d.toString()));
      child.on("error", reject);
      child.on("close", (code, signal) => {
        if (isJobStopped(jobId) || signal === "SIGTERM" || signal === "SIGKILL") {
          reject(new Error("Stopped by User"));
          return;
        }
        if (code === 0) resolve();
        else reject(new Error(`camera_transform.py failed (${code}): ${errChunks.join("").slice(-300)}`));
      });
    });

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
  }

  // Composite 50:50 Top Canvas modules (Y = 0..960px)
  let ovIdx = 0;
  for (const cue of uiCues) {
    const pngPath = overlayPngMap.get(cue.id);
    if (!pngPath || !existsSync(pngPath)) continue;
    const inputIdx = nextInputIdx++;
    inputs.push("-loop", "1", "-t", String(Math.max(0.5, cue.end - cue.start + 0.6)), "-i", pngPath);
    const s = cue.start.toFixed(3);
    const e = cue.end.toFixed(3);
    const nextTag = `vth${ovIdx}`;
    filters.push(
      `[${vLabel}][${inputIdx}:v]overlay=x=0:y=0:shortest=0:enable='between(t,${s},${e})'[${nextTag}]`,
    );
    vLabel = nextTag;
    ovIdx += 1;
  }

  const fontsDir = path.join(REPO_ROOT, "assets", "fonts");
  filters.push(
    `[${vLabel}]ass=${escapeFilterPath(assOutputPath)}:fontsdir=${escapeFilterPath(fontsDir)}[vout]`,
  );

  onLog?.("info", `FFmpeg (Talking Head): Merender ${width}x${height} @ ${fps}fps (Text Style: ${scenario.textStyle})...`);

  const args = [
    "-hide_banner", "-y", "-nostdin",
    ...inputs,
    "-filter_complex", filters.join(";"),
    "-map", "[vout]",
    "-map", audioMap,
    "-c:v", "libx264", "-preset", "fast", "-crf", "18", "-pix_fmt", "yuv420p",
    "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709",
    "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
    "-movflags", "+faststart",
    tempOut,
  ];

  await new Promise<void>((resolve, reject) => {
    const child = spawn("ffmpeg", args, { cwd: REPO_ROOT, stdio: ["ignore", "pipe", "pipe"] });
    registerProcess(jobId, child, "text-motion");
    const stderrTail: string[] = [];
    child.stderr.on("data", (chunk) => {
      stderrTail.push(chunk.toString());
      if (stderrTail.length > 30) stderrTail.shift();
    });
    child.on("error", (err) => {
      try { if (existsSync(tempOut)) unlinkSync(tempOut); } catch { /* ignore */ }
      reject(err);
    });
    child.on("close", (code, signal) => {
      if (isJobStopped(jobId) || signal === "SIGTERM" || signal === "SIGKILL") {
        try { if (existsSync(tempOut)) unlinkSync(tempOut); } catch { /* ignore */ }
        reject(new Error("Stopped by User"));
        return;
      }
      if (code === 0 && existsSync(tempOut)) {
        renameSync(tempOut, outputVideoPath);
        resolve();
      } else {
        try { if (existsSync(tempOut)) unlinkSync(tempOut); } catch { /* ignore */ }
        reject(new Error(`FFmpeg talking-head render failed (code ${code}): ${stderrTail.join("").slice(-400)}`));
      }
    });
  });
}
