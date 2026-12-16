import { spawn } from "node:child_process";
import { existsSync, renameSync, unlinkSync } from "node:fs";
import { isJobStopped, registerProcess, registerTempFile } from "./job-registry";
import { REPO_ROOT } from "./paths";

export interface TimeRange {
  start: number;
  end: number;
}

/**
 * Given total duration and deleted ranges (sorted or unsorted),
 * compute the kept [start, end] intervals.
 */
export function computeKeptRanges(totalDuration: number, deletedRanges: TimeRange[]): TimeRange[] {
  const sorted = [...deletedRanges]
    .filter((r) => Number.isFinite(r.start) && Number.isFinite(r.end) && r.end > r.start)
    .sort((a, b) => a.start - b.start);

  const merged: TimeRange[] = [];
  for (const r of sorted) {
    const s = Math.max(0, r.start);
    const e = Math.min(totalDuration, r.end);
    if (e <= s) continue;
    if (merged.length > 0 && s <= merged[merged.length - 1].end + 0.01) {
      merged[merged.length - 1].end = Math.max(merged[merged.length - 1].end, e);
    } else {
      merged.push({ start: s, end: e });
    }
  }

  const kept: TimeRange[] = [];
  let cursor = 0;
  for (const del of merged) {
    if (del.start - cursor > 0.03) {
      kept.push({ start: Number(cursor.toFixed(3)), end: Number(del.start.toFixed(3)) });
    }
    cursor = del.end;
  }
  if (totalDuration - cursor > 0.03) {
    kept.push({ start: Number(cursor.toFixed(3)), end: Number(totalDuration.toFixed(3)) });
  }
  return kept;
}

/**
 * Physically remove deleted ranges from `inputPath` using FFmpeg trim + atrim + concat,
 * writing the synchronized result to `outputPath`.
 */
export async function cutDeletedRangesFromVideo(params: {
  jobId: string;
  inputPath: string;
  outputPath: string;
  totalDuration: number;
  deletedRanges: TimeRange[];
  hasAudio?: boolean;
}): Promise<{ cutApplied: boolean; keptRanges: TimeRange[]; newDuration: number }> {
  const { jobId, inputPath, outputPath, totalDuration, deletedRanges, hasAudio = true } = params;
  if (isJobStopped(jobId)) throw new Error("Stopped by User");

  const kept = computeKeptRanges(totalDuration, deletedRanges);
  if (kept.length === 0) {
    throw new Error("Semua segmen video dihapus; minimal sisakan satu segmen.");
  }
  if (deletedRanges.length === 0) {
    return { cutApplied: false, keptRanges: kept, newDuration: totalDuration };
  }

  const tempOut = outputPath.replace(/\.mp4$/i, ".cut.part.mp4");
  registerTempFile(jobId, tempOut);

  const filterParts: string[] = [];
  const concatInputs: string[] = [];

  kept.forEach((seg, idx) => {
    filterParts.push(`[0:v]trim=start=${seg.start}:end=${seg.end},setpts=PTS-STARTPTS[v${idx}]`);
    if (hasAudio) {
      filterParts.push(`[0:a]atrim=start=${seg.start}:end=${seg.end},asetpts=PTS-STARTPTS[a${idx}]`);
      concatInputs.push(`[v${idx}][a${idx}]`);
    } else {
      concatInputs.push(`[v${idx}]`);
    }
  });

  if (hasAudio) {
    filterParts.push(`${concatInputs.join("")}concat=n=${kept.length}:v=1:a=1[outv][outa]`);
  } else {
    filterParts.push(`${concatInputs.join("")}concat=n=${kept.length}:v=1:a=0[outv]`);
  }

  const args = [
    "-hide_banner",
    "-y",
    "-nostdin",
    "-i",
    inputPath,
    "-filter_complex",
    filterParts.join(";"),
    "-map",
    "[outv]",
    ...(hasAudio ? ["-map", "[outa]"] : []),
    "-c:v",
    "libx264",
    "-preset",
    "fast",
    "-crf",
    "18",
    "-pix_fmt",
    "yuv420p",
    ...(hasAudio ? ["-c:a", "aac", "-b:a", "192k"] : []),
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
        renameSync(tempOut, outputPath);
        resolve();
      } else {
        try {
          if (existsSync(tempOut)) unlinkSync(tempOut);
        } catch {
          // ignore
        }
        reject(new Error(`FFmpeg segment cut failed (code ${code}): ${stderrTail.join("").slice(-400)}`));
      }
    });
  });

  const newDuration = kept.reduce((acc, r) => acc + (r.end - r.start), 0);
  return { cutApplied: true, keptRanges: kept, newDuration: Number(newDuration.toFixed(3)) };
}
