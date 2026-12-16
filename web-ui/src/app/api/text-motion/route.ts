import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { isJobStopped, resetJob } from "@/lib/job-registry";
import { ENGINE_URL, SHARED_MEDIA_DIR, safeId, toRepoRelative } from "@/lib/paths";
import { scanPlaybooks } from "@/lib/playbooks";
import {
  buildAssFromTextMotion,
  generateTextMotionConfig,
  loadStyleGuidelineText,
  renderAssToVideo,
  type TranscriptData,
} from "@/lib/text-motion";
import { probeVideoMetadata, resolveCanvasSpec } from "@/lib/video-probe";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  let jobId = "job";
  try {
    const body = await req.json();
    jobId = safeId(String(body.jobId ?? ""), "job");
    const sessionId = safeId(String(body.sessionId ?? jobId), jobId);
    const playbookId = String(body.playbookId ?? "");
    const customGuideline = typeof body.styleGuidelineText === "string" ? body.styleGuidelineText : "";
    const model = typeof body.model === "string" ? body.model : undefined;
    const renderNow = body.renderNow !== false;

    const processedDir = path.join(SHARED_MEDIA_DIR, "processed", jobId);
    const transcriptPath = path.join(processedDir, "transcript.json");
    const cutVideoPath = path.join(processedDir, "cut.mp4");

    if (!existsSync(transcriptPath)) {
      return NextResponse.json(
        { error: "missing_transcript", message: "Transcript not found. Run Step 1 (auto-cut + Whisper) first." },
        { status: 400 },
      );
    }
    if (renderNow && !existsSync(cutVideoPath)) {
      return NextResponse.json(
        { error: "missing_cut_video", message: "Cut video (cut.mp4) not found." },
        { status: 400 },
      );
    }

    resetJob(jobId, "text-motion");

    const transcript = JSON.parse(readFileSync(transcriptPath, "utf8")) as TranscriptData;
    const playbooks = scanPlaybooks();
    const playbook = playbooks.find((p) => p.id === playbookId || p.filename === playbookId) ?? playbooks[0] ?? null;

    const styleGuideline = loadStyleGuidelineText(playbook?.relativePath, customGuideline);
    const config = await generateTextMotionConfig({
      jobId,
      transcript,
      styleGuideline,
      model,
    });

    if (isJobStopped(jobId)) {
      return NextResponse.json({ error: "stopped_by_user", message: "Stopped by User" }, { status: 499 });
    }

    const configPath = path.join(processedDir, "text-motion.json");
    writeFileSync(configPath, JSON.stringify(config, null, 2) + "\n", "utf8");

    const probed = existsSync(cutVideoPath) ? await probeVideoMetadata(cutVideoPath) : null;
    const canvas = probed
      ? resolveCanvasSpec(probed)
      : {
          width: transcript.video?.width || 1080,
          height: transcript.video?.height || 1920,
          fps: 30,
          ratio: "9:16" as const,
          orientation: "portrait" as const,
        };
    const { width, height, fps } = canvas;
    const assContent = buildAssFromTextMotion(config, width, height);
    const assPath = path.join(processedDir, "text-motion.ass");
    writeFileSync(assPath, assContent, "utf8");

    let relOutput: string | null = null;
    let downloadUrl: string | null = null;

    if (renderNow) {
      const rendersDir = path.join(SHARED_MEDIA_DIR, "renders");
      mkdirSync(rendersDir, { recursive: true });
      const outFilename = `${sessionId}-text-motion.mp4`;
      const absOut = path.join(rendersDir, outFilename);

      await renderAssToVideo({
        jobId,
        inputVideoPath: cutVideoPath,
        assPath,
        outputVideoPath: absOut,
        width,
        height,
        fps,
      });

      relOutput = toRepoRelative(absOut);
      downloadUrl = `/api/media/renders/${encodeURIComponent(outFilename)}?t=${Date.now()}`;
    }

    // Best-effort sync to AIVE Engine timeline so SSE / timeline preview reflects the text motion cues
    try {
      await fetch(`${ENGINE_URL}/sessions/${encodeURIComponent(sessionId)}/tools/set_captions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          style: "embed",
          cues: config.events.slice(0, 40).map((ev) => ({
            id: ev.id,
            start: ev.start,
            end: ev.end,
            text: ev.text,
            emph: (ev.words ?? []).filter((w) => w.highlight).map((w) => w.text),
          })),
        }),
      });
    } catch {
      // AIVE engine may be offline or session not yet created
    }

    return NextResponse.json({
      ok: true,
      jobId,
      sessionId,
      source: config.source,
      model: config.model,
      eventCount: config.events.length,
      configPath: toRepoRelative(configPath),
      assPath: toRepoRelative(assPath),
      output: relOutput,
      downloadUrl,
      duration: transcript.duration ?? null,
      config,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Text motion generation failed";
    if (msg === "Stopped by User" || isJobStopped(jobId)) {
      return NextResponse.json({ error: "stopped_by_user", message: "Stopped by User" }, { status: 499 });
    }
    return NextResponse.json({ error: "text_motion_error", message: msg }, { status: 500 });
  }
}
