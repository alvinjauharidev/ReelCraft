import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export interface ProbedVideoMeta {
  width: number;
  height: number;
  rawWidth: number;
  rawHeight: number;
  rotation: number;
  sar: string;
  fps: number;
  duration: number;
  orientation: "portrait" | "landscape" | "square";
  ratio: "9:16" | "16:9" | "1:1";
}

function makeEven(n: number): number {
  const rounded = Math.max(2, Math.round(n));
  return rounded % 2 === 0 ? rounded : rounded - 1;
}

export async function probeVideoMetadata(videoPath: string): Promise<ProbedVideoMeta> {
  const { stdout } = await execFileAsync(
    "ffprobe",
    [
      "-v",
      "error",
      "-print_format",
      "json",
      "-show_entries",
      "format=duration:stream=codec_type,width,height,r_frame_rate,sample_aspect_ratio:stream_side_data=rotation:stream_tags=rotate",
      videoPath,
    ],
    { timeout: 10000 },
  );

  const data = JSON.parse(stdout || "{}");
  const streams: Array<{
    codec_type?: string;
    width?: number;
    height?: number;
    r_frame_rate?: string;
    sample_aspect_ratio?: string;
    tags?: { rotate?: string };
    side_data_list?: Array<{ rotation?: number }>;
  }> = Array.isArray(data.streams) ? data.streams : [];

  const video = streams.find((s) => s.codec_type === "video") ?? {};
  const rawWidth = Number(video.width || 1920);
  const rawHeight = Number(video.height || 1080);

  let rotation = 0;
  if (video.tags?.rotate) {
    rotation = Number(video.tags.rotate) || 0;
  } else if (Array.isArray(video.side_data_list)) {
    const rotEntry = video.side_data_list.find((d) => typeof d.rotation === "number");
    if (rotEntry && typeof rotEntry.rotation === "number") {
      rotation = rotEntry.rotation;
    }
  }

  const sarStr = String(video.sample_aspect_ratio || "1:1");
  let sarNum = 1;
  let sarDen = 1;
  if (sarStr.includes(":")) {
    const [n, d] = sarStr.split(":").map(Number);
    if (n > 0 && d > 0) {
      sarNum = n;
      sarDen = d;
    }
  }

  // Apply SAR to display width before rotation check
  let dispW = rawWidth * (sarNum / sarDen);
  let dispH = rawHeight;

  const absRot = Math.abs(Math.round(rotation)) % 360;
  if (absRot === 90 || absRot === 270) {
    [dispW, dispH] = [dispH, dispW];
  }

  const width = makeEven(dispW);
  const height = makeEven(dispH);

  let fps = 30;
  if (video.r_frame_rate && video.r_frame_rate.includes("/")) {
    const [num, den] = video.r_frame_rate.split("/").map(Number);
    if (num > 0 && den > 0) fps = Math.round((num / den) * 1000) / 1000;
  }

  const duration = Number(data.format?.duration || 0) || 0;
  const orientation: ProbedVideoMeta["orientation"] =
    width < height ? "portrait" : width > height ? "landscape" : "square";
  const ratio: ProbedVideoMeta["ratio"] =
    orientation === "portrait" ? "9:16" : orientation === "square" ? "1:1" : "16:9";

  return {
    width,
    height,
    rawWidth,
    rawHeight,
    rotation,
    sar: sarStr,
    fps,
    duration,
    orientation,
    ratio,
  };
}

export interface CanvasSpec {
  width: number;
  height: number;
  fps: number;
  ratio: "9:16" | "16:9" | "1:1";
  orientation: "portrait" | "landscape" | "square";
}

/**
 * Single Source of Truth for output canvas dimensions across both
 * "Text Motion Only" and "Full Video + Motion Graphic" modes.
 * Enforces exact 1080x1920 @ 30fps for 9:16 portrait videos.
 */
export function resolveCanvasSpec(probed: ProbedVideoMeta): CanvasSpec {
  if (probed.orientation === "portrait") {
    return { width: 1080, height: 1920, fps: 30, ratio: "9:16", orientation: "portrait" };
  }
  if (probed.orientation === "square") {
    return { width: 1080, height: 1080, fps: 30, ratio: "1:1", orientation: "square" };
  }
  return { width: 1920, height: 1080, fps: 30, ratio: "16:9", orientation: "landscape" };
}
