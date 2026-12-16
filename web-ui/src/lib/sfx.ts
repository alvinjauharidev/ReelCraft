import { execFile, spawn } from "node:child_process";
import { existsSync, mkdirSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { isJobStopped, registerProcess } from "./job-registry";
import { REPO_ROOT, resolvePythonBin } from "./paths";

const execFileAsync = promisify(execFile);

export type ProcessLogger = (level: "info" | "success" | "warn", message: string) => void;

export interface SfxCueInput {
  id: string;
  start: number;
  type?: string;
  sceneType?: string;
  text?: string;
  label?: string;
  highlight?: string;
  sfx_cue?: string;
}

export const SFX_MASTER_PROMPT_RULE = [
  "AUTO SOUND EFFECTS (SFX) ENABLED — INCLUDE `sfx_cue` ON EVERY `motionGraphics` EVENT:",
  'Every object inside `motionGraphics` MUST include an `"sfx_cue"` string using these ultra-soft studio micro-SFX:',
  '  - Panel / Card masuk (`split-demo-light`, `split-demo-os-card`, `split-demo-waveform`, `split-demo-progress`, `b-roll-overlay`, `asset-overlay`, `zoom-in`): `"whoosh_soft"`',
  '  - Badge / Angka pop-up (`hud-pill`, `badge`, `kinetic-callout`, `lower-third`): `"pop_soft"`',
  '  - Kursor klik / Centang selesai / Ketikan terminal (`split-demo-dark`, `th-hermes-window`, `toggle`): `"click_soft"`',
].join("\n");

export function inferDefaultSfxCue(cue: SfxCueInput): string {
  const explicit = typeof cue.sfx_cue === "string" ? cue.sfx_cue.trim() : "";
  if (explicit) return explicit;

  const t = (cue.type || cue.sceneType || "").toLowerCase();
  const text = `${cue.text || ""} ${cue.label || ""} ${cue.highlight || ""}`.toLowerCase();

  if (text.includes("✓") || text.includes("done") || text.includes("selesai") || text.includes("success")) {
    return "click_soft";
  }
  if (
    t.includes("toggle") ||
    t.includes("state-flip") ||
    t.includes("split-demo-dark") ||
    t.includes("hermes-window") ||
    t.includes("gauge") ||
    t.includes("scan")
  ) {
    return "click_soft";
  }
  if (t.includes("hud-pill") || t.includes("badge") || t.includes("callout") || t.includes("lower-third")) {
    return "pop_soft";
  }
  return "whoosh_soft";
}

async function hasAudioStream(videoPath: string): Promise<boolean> {
  try {
    const { stdout } = await execFileAsync(
      "ffprobe",
      ["-v", "error", "-select_streams", "a", "-show_entries", "stream=index", "-of", "csv=p=0", videoPath],
      { timeout: 10000 },
    );
    return stdout.trim().length > 0;
  } catch {
    return false;
  }
}

function runTrackedProcess(
  jobId: string,
  command: string,
  args: string[],
  label: string,
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: REPO_ROOT,
      stdio: ["ignore", "pipe", "pipe"],
    });
    registerProcess(jobId, child, "text-motion");

    const stdoutChunks: string[] = [];
    const stderrChunks: string[] = [];
    child.stdout.on("data", (chunk) => stdoutChunks.push(chunk.toString()));
    child.stderr.on("data", (chunk) => {
      stderrChunks.push(chunk.toString());
      if (stderrChunks.length > 40) stderrChunks.shift();
    });

    child.on("error", (err) => reject(err));
    child.on("close", (code, signal) => {
      if (isJobStopped(jobId) || signal === "SIGTERM" || signal === "SIGKILL") {
        reject(new Error("Stopped by User"));
        return;
      }
      if (code === 0) {
        resolve({ stdout: stdoutChunks.join(""), stderr: stderrChunks.join("") });
      } else {
        reject(new Error(`${label} failed (code ${code}): ${stderrChunks.join("").slice(-400)}`));
      }
    });
  });
}

export async function applySfxToRenderedVideo(params: {
  jobId: string;
  videoPath: string;
  cues: SfxCueInput[];
  workDir: string;
  onLog?: ProcessLogger;
}): Promise<{ applied: boolean; count: number }> {
  const { jobId, videoPath, cues, workDir, onLog } = params;

  if (isJobStopped(jobId)) {
    throw new Error("Stopped by User");
  }

  const normalizedCues = cues
    .filter((c) => Number.isFinite(c.start) && c.start >= 0)
    .map((c, idx) => ({
      id: c.id || `sfx-${idx + 1}`,
      start: Number(c.start.toFixed(3)),
      sfx_cue: inferDefaultSfxCue(c),
      lufs: -18.0,
    }));

  if (normalizedCues.length === 0) {
    onLog?.("warn", "Auto SFX aktif, tetapi tidak ada event animasi untuk diberi SFX.");
    return { applied: false, count: 0 };
  }

  const sfxDir = path.join(workDir, "sfx");
  mkdirSync(sfxDir, { recursive: true });
  const specPath = path.join(sfxDir, "sfx-spec.json");
  writeFileSync(specPath, JSON.stringify({ cues: normalizedCues }, null, 2) + "\n", "utf8");

  onLog?.(
    "info",
    `Earshot SFX (CPU): Mensintesis ${normalizedCues.length} cue audio (${Array.from(new Set(normalizedCues.map((c) => c.sfx_cue))).join(", ")})...`,
  );

  const pythonBin = resolvePythonBin();
  const scriptPath = path.join(REPO_ROOT, "pipeline", "render_sfx.py");
  const { stdout } = await runTrackedProcess(
    jobId,
    pythonBin,
    [scriptPath, "--spec", specPath, "--out-dir", sfxDir, "--lufs", "-18.0"],
    "Earshot SFX synthesis",
  );

  if (isJobStopped(jobId)) {
    throw new Error("Stopped by User");
  }

  const parsed = JSON.parse(stdout.trim() || "{}") as {
    ok?: boolean;
    cues?: Array<{ id: string; start: number; sfx_cue: string; wav: string }>;
  };
  const renderedCues = (parsed.cues ?? []).filter((c) => c.wav && existsSync(c.wav));
  if (renderedCues.length === 0) {
    onLog?.("warn", "Earshot tidak menghasilkan file WAV; melewati mixing SFX.");
    return { applied: false, count: 0 };
  }

  const videoHasAudio = await hasAudioStream(videoPath);
  const inputs: string[] = ["-i", videoPath];
  const filterParts: string[] = [];
  const sfxLabels: string[] = [];

  renderedCues.forEach((cue, idx) => {
    const inputIdx = idx + 1;
    inputs.push("-i", cue.wav);
    const delayMs = Math.max(0, Math.round(cue.start * 1000));
    const lbl = `[sfx${idx}]`;
    filterParts.push(`[${inputIdx}:a]adelay=${delayMs}|${delayMs},aresample=48000${lbl}`);
    sfxLabels.push(lbl);
  });

  if (sfxLabels.length === 1) {
    filterParts.push(`${sfxLabels[0]}highpass=f=120,lowpass=f=3200,volume=0.18[sfx_bus]`);
  } else {
    filterParts.push(
      `${sfxLabels.join("")}amix=inputs=${sfxLabels.length}:duration=longest:dropout_transition=0:normalize=0,highpass=f=120,lowpass=f=3200,volume=0.18[sfx_bus]`,
    );
  }

  if (videoHasAudio) {
    filterParts.push(
      `[0:a][sfx_bus]amix=inputs=2:duration=first:dropout_transition=0:normalize=0,loudnorm=I=-16:TP=-1.5:LRA=11[aout]`,
    );
  } else {
    filterParts.push(`[sfx_bus]loudnorm=I=-16:TP=-1.5:LRA=11[aout]`);
  }

  const tempOut = path.join(
    path.dirname(videoPath),
    `${path.basename(videoPath, ".mp4")}.sfx.tmp.${Date.now()}.mp4`,
  );

  onLog?.(
    "info",
    `FFmpeg Audio Mixing: Menggabungkan ${renderedCues.length} SFX cue + vokal asli (loudnorm -16 LUFS)...`,
  );

  try {
    await runTrackedProcess(
      jobId,
      "ffmpeg",
      [
        "-hide_banner",
        "-y",
        "-nostdin",
        ...inputs,
        "-filter_complex",
        filterParts.join(";"),
        "-map",
        "0:v:0",
        "-map",
        "[aout]",
        "-c:v",
        "copy",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-ar",
        "48000",
        "-movflags",
        "+faststart",
        tempOut,
      ],
      "FFmpeg SFX mixing",
    );

    if (existsSync(tempOut)) {
      renameSync(tempOut, videoPath);
      onLog?.("success", `Auto SFX selesai: ${renderedCues.length} SFX cue ter-mux pada -16 LUFS.`);
      return { applied: true, count: renderedCues.length };
    }
    return { applied: false, count: 0 };
  } catch (err) {
    try {
      if (existsSync(tempOut)) unlinkSync(tempOut);
    } catch {
      // ignore
    }
    throw err;
  }
}
