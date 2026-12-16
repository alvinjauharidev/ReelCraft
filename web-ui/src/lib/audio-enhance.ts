import { execFile, spawn } from "node:child_process";
import { existsSync, mkdirSync, renameSync, unlinkSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { isJobStopped, registerProcess } from "./job-registry";
import { REPO_ROOT } from "./paths";
import type { ProcessLogger } from "./sfx";

const execFileAsync = promisify(execFile);

export type VocalEnhancerPreset = "studio-clarity" | "podcast-warm" | "crisp-social";

function getPremiereProFilter(preset: VocalEnhancerPreset): string {
  if (preset === "podcast-warm") {
    return [
      "highpass=f=85",
      "equalizer=f=180:width_type=o:width=1.2:g=5.0",
      "equalizer=f=450:width_type=o:width=1.0:g=-3.2",
      "equalizer=f=3500:width_type=o:width=1.5:g=2.0",
      "deesser=i=0.4:m=0.5:f=0.5:s=o",
      "acompressor=threshold=-22dB:ratio=4.5:attack=4:release=60:makeup=4dB",
      "alimiter=limit=0.95",
      "loudnorm=I=-16:TP=-1.5:LRA=11",
    ].join(",");
  }
  if (preset === "crisp-social") {
    return [
      "highpass=f=85",
      "equalizer=f=180:width_type=o:width=1.2:g=3.5",
      "equalizer=f=450:width_type=o:width=1.0:g=-3.0",
      "equalizer=f=3500:width_type=o:width=1.5:g=3.2",
      "deesser=i=0.4:m=0.5:f=0.5:s=o",
      "acompressor=threshold=-22dB:ratio=4.5:attack=4:release=60:makeup=4dB",
      "alimiter=limit=0.95",
      "loudnorm=I=-16:TP=-1.5:LRA=11",
    ].join(",");
  }
  return [
    "highpass=f=85",
    "equalizer=f=180:width_type=o:width=1.2:g=4.5",
    "equalizer=f=450:width_type=o:width=1.0:g=-3.0",
    "equalizer=f=3500:width_type=o:width=1.5:g=2.5",
    "deesser=i=0.4:m=0.5:f=0.5:s=o",
    "acompressor=threshold=-22dB:ratio=4.5:attack=4:release=60:makeup=4dB",
    "alimiter=limit=0.95",
    "loudnorm=I=-16:TP=-1.5:LRA=11",
  ].join(",");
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
    child.stdout.on("data", (d) => stdoutChunks.push(d.toString()));
    child.stderr.on("data", (d) => {
      stderrChunks.push(d.toString());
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

/**
 * Parallel Dry/Wet Vocal Enhancer mixing + strict `-map 0:v:0 -map 1:a:0` muxing.
 * - mix = 0% (or OFF): uses `audio_denoised.wav` (Dry)
 * - mix = 100%: uses `audio_enhanced.wav` (Wet)
 * - 1% <= mix <= 99%: mixes `audio_denoised.wav` (1 - mix) & `audio_enhanced.wav` (mix) into `audio_final_mix.wav`
 */
export async function applyAudioProcessingToVideo(params: {
  jobId: string;
  videoPath: string;
  processedDir: string;
  hasDeletedRanges: boolean;
  denoiseEnabled: boolean;
  denoiseIntensity: number;
  vocalEnhancerEnabled: boolean;
  vocalEnhancerPreset: VocalEnhancerPreset;
  vocalEnhancerIntensity: number;
  onLog?: ProcessLogger;
}): Promise<boolean> {
  const {
    jobId,
    videoPath,
    processedDir,
    hasDeletedRanges,
    vocalEnhancerEnabled,
    vocalEnhancerPreset,
    vocalEnhancerIntensity,
    onLog,
  } = params;

  const mixPercent = vocalEnhancerEnabled
    ? Math.max(0, Math.min(100, Math.round(vocalEnhancerIntensity)))
    : 0;

  if (mixPercent === 0) {
    return false;
  }
  if (isJobStopped(jobId)) {
    throw new Error("Stopped by User");
  }
  if (!(await hasAudioStream(videoPath))) {
    return false;
  }

  let denoisedWav = path.join(processedDir, "audio_denoised.wav");
  let enhancedWav = path.join(processedDir, "audio_enhanced.wav");

  if (hasDeletedRanges || !existsSync(denoisedWav) || !existsSync(enhancedWav) || vocalEnhancerPreset !== "studio-clarity") {
    const workDir = path.join(processedDir, "mix-render");
    mkdirSync(workDir, { recursive: true });
    denoisedWav = path.join(workDir, "audio_denoised.wav");
    enhancedWav = path.join(workDir, "audio_enhanced.wav");

    await runTrackedProcess(
      jobId,
      "ffmpeg",
      ["-hide_banner", "-y", "-nostdin", "-i", videoPath, "-vn", "-acodec", "pcm_s16le", "-ar", "48000", "-ac", "1", denoisedWav],
      "Extract denoised WAV",
    );
    await runTrackedProcess(
      jobId,
      "ffmpeg",
      ["-hide_banner", "-y", "-nostdin", "-i", denoisedWav, "-af", getPremiereProFilter(vocalEnhancerPreset), "-acodec", "pcm_s16le", "-ar", "48000", "-ac", "1", enhancedWav],
      "Enhance vocal WAV",
    );
  }

  let finalAudioWav = enhancedWav;
  if (mixPercent < 100) {
    const wet = mixPercent / 100;
    const dry = 1 - wet;
    finalAudioWav = path.join(processedDir, "audio_final_mix.wav");
    onLog?.(
      "info",
      `FFmpeg Parallel Mix: Dry ${(dry * 100).toFixed(0)}% + Wet ${(wet * 100).toFixed(0)}% (${vocalEnhancerPreset})...`,
    );
    await runTrackedProcess(
      jobId,
      "ffmpeg",
      [
        "-hide_banner", "-y", "-nostdin",
        "-i", denoisedWav,
        "-i", enhancedWav,
        "-filter_complex",
        `[0:a]volume=${dry.toFixed(2)}[dry];[1:a]volume=${wet.toFixed(2)}[wet];[dry][wet]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.95[out]`,
        "-map", "[out]",
        "-acodec", "pcm_s16le", "-ar", "48000", "-ac", "1",
        finalAudioWav,
      ],
      "FFmpeg Dry/Wet parallel mix",
    );
  } else {
    onLog?.("info", `Audio Mastering: Vocal Enhancer 100% Wet (${vocalEnhancerPreset})...`);
  }

  if (isJobStopped(jobId)) {
    throw new Error("Stopped by User");
  }

  const tempOut = path.join(
    path.dirname(videoPath),
    `${path.basename(videoPath, ".mp4")}.audio.tmp.${Date.now()}.mp4`,
  );

  try {
    await runTrackedProcess(
      jobId,
      "ffmpeg",
      [
        "-hide_banner",
        "-y",
        "-nostdin",
        "-i",
        videoPath,
        "-i",
        finalAudioWav,
        "-map",
        "0:v:0",
        "-map",
        "1:a:0",
        "-c:v",
        "copy",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-ar",
        "48000",
        "-shortest",
        "-movflags",
        "+faststart",
        tempOut,
      ],
      "FFmpeg strict audio muxing",
    );

    if (existsSync(tempOut)) {
      renameSync(tempOut, videoPath);
      onLog?.("success", `Audio Mastering selesai (Vocal Mix ${mixPercent}%, strict 1 trek audio).`);
      return true;
    }
    return false;
  } catch (err) {
    try {
      if (existsSync(tempOut)) unlinkSync(tempOut);
    } catch {
      // ignore
    }
    throw err;
  }
}
