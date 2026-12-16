import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { isJobStopped, registerProcess } from "./job-registry";
import { REPO_ROOT, SHARED_MEDIA_DIR } from "./paths";
import { buildAssFromReferenceStyle } from "./reference-style";
import {
  buildAssFromTextMotion,
  buildFallbackTextMotion,
  type TextMotionConfig,
  type TranscriptData,
} from "./text-motion";
import { generateTactileSceneBreakdown, type TactileSceneSpec } from "./tactile-breakdown";
import type { ProcessLogger } from "./full-motion";

function runCommand(bin: string, args: string[], jobId: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { cwd: REPO_ROOT, stdio: ["ignore", "pipe", "pipe"] });
    registerProcess(jobId, child, "text-motion");
    const outChunks: string[] = [];
    const errChunks: string[] = [];
    child.stdout.on("data", (d) => outChunks.push(d.toString()));
    child.stderr.on("data", (d) => errChunks.push(d.toString()));
    child.on("error", reject);
    child.on("close", (code) => {
      if (isJobStopped(jobId)) return reject(new Error("Stopped by User"));
      if (code === 0) resolve(outChunks.join(""));
      else reject(new Error(errChunks.join("").slice(-600) || `${bin} exited with code ${code}`));
    });
  });
}

export async function renderLockedSplitVideo(params: {
  jobId: string;
  inputVideoPath: string;
  outputVideoPath: string;
  transcript: TranscriptData;
  width: number;
  height: number;
  fps: number;
  theme?: "light" | "dark";
  isGlassmorphismPill: boolean;
  textMotionPresetId?: string;
  model?: string;
  onLog?: ProcessLogger;
}): Promise<{ textMotion: TextMotionConfig; chapters: TactileSceneSpec[] }> {
  const {
    jobId,
    inputVideoPath,
    outputVideoPath,
    transcript,
    width,
    height,
    fps,
    theme = "dark",
    isGlassmorphismPill,
    textMotionPresetId,
    model,
    onLog,
  } = params;

  const duration = Math.max(2, Number(transcript.duration || 10));
  const workDir = path.join(SHARED_MEDIA_DIR, "processed", jobId, "locked-split");
  mkdirSync(workDir, { recursive: true });

  // 1. Build 1:1 caption timeline (identical rules, only Y shifted to 85% H in bottom 50% panel)
  const textMotion = buildFallbackTextMotion(
    transcript,
    "",
    "locked-split",
    textMotionPresetId
      ? {
          id: textMotionPresetId,
          name: textMotionPresetId,
          motionEffect:
            textMotionPresetId === "editorial-mix"
              ? "editorial-mix"
              : textMotionPresetId === "kinetic-highlight"
                ? "kinetic-highlight"
                : "modern-bold",
          font: textMotionPresetId === "editorial-mix" ? "Inter" : "Plus Jakarta Sans",
          fontSize: textMotionPresetId === "editorial-mix" ? 62 : 66,
          primaryColor: "#FFFFFF",
          highlightColor: "#FFFFFF",
          outlineColor: "#000000",
          outlineWidth: 0,
          accent: "#FFFFFF",
          position: "bottom",
          safeZoneY: "82%-88%",
          description: "",
        }
      : null,
  );
  // Position captions right on the center 50:50 divider line (Y = 50% H = 960 px)
  textMotion.style.position = "center";
  textMotion.style.marginV = 0;
  for (const ev of textMotion.events) {
    ev.position = "center";
  }

  // 2. Dynamic AI Transcript-to-Motion Breakdown + 30fps Interactive Tactile Motion (1080x960)
  const chapters = await generateTactileSceneBreakdown({
    jobId,
    transcript,
    motionGraphicStyle: "locked-split",
    model,
    onLog,
  });
  const topH = Math.round(height * 0.5); // 960px on 1080x1920
  const lockedPanelMp4 = path.join(workDir, "locked-panel.mp4");
  const manifestPath = path.join(workDir, "tactile_manifest.json");
  writeFileSync(
    manifestPath,
    JSON.stringify(
      {
        width,
        height: topH,
        fps,
        theme,
        lockedSplit: true,
        outputVideo: lockedPanelMp4,
        scenes: chapters,
      },
      null,
      2,
    ),
    "utf8",
  );

  const pyBin = existsSync("/usr/bin/python3") ? "/usr/bin/python3" : "python3";
  const tactileScript = path.join(REPO_ROOT, "pipeline", "render_tactile_panel.py");
  onLog?.(
    "info",
    `Locked Split (${theme === "dark" ? "Dark Mode" : "Light Mode"}): Merender ${chapters.length} chapter Interactive Tactile Motion 30fps (${width}x${topH})...`,
  );
  await runCommand(pyBin, [tactileScript, manifestPath], jobId);

  // 3. Static locked-off camera framing for bottom 50% talking-head panel (target_cy = 0.75 * H)
  const normPath = path.join(workDir, "norm.mp4");
  const camPath = path.join(workDir, "cam.mp4");
  onLog?.("info", `Locked Split: Menyiapkan kamera statis talking-head di panel bawah (Y=${topH}..${height})...`);
  await runCommand(
    "ffmpeg",
    [
      "-y",
      "-i",
      inputVideoPath,
      "-vf",
      `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1,fps=${fps},format=yuv420p`,
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "18",
      "-an",
      normPath,
    ],
    jobId,
  );

  const camCfgPath = path.join(workDir, "camera_config.json");
  writeFileSync(
    camCfgPath,
    JSON.stringify(
      {
        inputVideo: normPath,
        outputVideo: camPath,
        width,
        height,
        fps,
        staticLocked: true,
        splitTargetCy: 0.75,
        splitRanges: [{ start: 0, end: duration + 1 }],
        zoomCues: [],
      },
      null,
      2,
    ),
    "utf8",
  );
  const camScript = path.join(REPO_ROOT, "pipeline", "camera_transform.py");
  const camPy = existsSync(path.join(REPO_ROOT, ".venv", "bin", "python"))
    ? path.join(REPO_ROOT, ".venv", "bin", "python")
    : pyBin;
  await runCommand(camPy, [camScript, "--config", camCfgPath], jobId);

  // 4. Composite 30fps Interactive Tactile top-panel (hard cut at y=960) + captions (Y=50% H)
  const ffArgs: string[] = ["-y", "-i", camPath, "-i", inputVideoPath, "-i", lockedPanelMp4];
  const filters: string[] = ["[0:v][2:v]overlay=x=0:y=0:shortest=1[vpanel]"];
  let vTag = "vpanel";
  let inputIdx = 3;

  if (isGlassmorphismPill && textMotion.events.length > 0) {
    const capDir = path.join(workDir, "captions");
    mkdirSync(capDir, { recursive: true });
    const capManifest = path.join(workDir, "captions_manifest.json");
    writeFileSync(
      capManifest,
      JSON.stringify(
        {
          width,
          theme: "dark",
          outDir: capDir,
          events: textMotion.events.map((e) => ({ id: e.id, text: e.text })),
        },
        null,
        2,
      ),
      "utf8",
    );
    const capScript = path.join(REPO_ROOT, "pipeline", "render_reference_captions.py");
    const capOut = execFileSync(pyBin, [capScript, capManifest], { cwd: REPO_ROOT, encoding: "utf8" });
    const capParsed = JSON.parse(capOut.trim()) as {
      rendered?: Array<{ id: string; png: string; w: number; h: number }>;
    };
    const capMap = new Map((capParsed.rendered ?? []).map((r) => [r.id, r]));
    const yCenter = Math.round(height * 0.50);
    for (const ev of textMotion.events) {
      const r = capMap.get(ev.id);
      if (!r) continue;
      ffArgs.push("-loop", "1", "-t", String(duration + 0.5), "-i", r.png);
      const nextTag = `vcap_${inputIdx}`;
      const yPos = Math.round(yCenter - r.h / 2);
      filters.push(
        `[${vTag}][${inputIdx}:v]overlay=x=(W-w)/2:y=${yPos}:enable='between(t,${ev.start.toFixed(3)},${ev.end.toFixed(3)})'[${nextTag}]`,
      );
      vTag = nextTag;
      inputIdx++;
    }
  } else {
    const assContent = isGlassmorphismPill
      ? buildAssFromReferenceStyle(textMotion, width, height, { theme: "dark" })
      : buildAssFromTextMotion(textMotion, width, height, { splitDemoRanges: [] });
    const assPath = path.join(workDir, "locked-split.ass");
    writeFileSync(assPath, assContent, "utf8");
    const escapedAss = assPath.replace(/\\/g, "/").replace(/:/g, "\\:").replace(/'/g, "\\'");
    const fontsDir = path.join(REPO_ROOT, "assets", "fonts").replace(/\\/g, "/").replace(/:/g, "\\:").replace(/'/g, "\\'");
    const nextTag = "vsub";
    filters.push(`[${vTag}]ass='${escapedAss}':fontsdir='${fontsDir}'[${nextTag}]`);
    vTag = nextTag;
  }

  filters.push(`[${vTag}]format=yuv420p[vout]`);
  ffArgs.push(
    "-filter_complex",
    filters.join(";"),
    "-map",
    "[vout]",
    "-map",
    "1:a?",
    "-c:v",
    "libx264",
    "-preset",
    "fast",
    "-crf",
    "18",
    "-c:a",
    "aac",
    "-b:a",
    "192k",
    "-shortest",
    outputVideoPath,
  );

  onLog?.("info", `FFmpeg: Merender Locked Split 50:50 (${width}x${height} @ ${fps}fps)...`);
  await runCommand("ffmpeg", ffArgs, jobId);

  return { textMotion, chapters };
}
