import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { applyAudioProcessingToVideo, type VocalEnhancerPreset } from "@/lib/audio-enhance";
import { isJobStopped, registerAbortController, resetJob, unregisterAbortController } from "@/lib/job-registry";
import { ENGINE_URL, SHARED_MEDIA_DIR, safeId } from "@/lib/paths";
import { buildAssFromReferenceStyle } from "@/lib/reference-style";
import { buildAssFromGlassmorphismText } from "@/lib/text-glassmorphism";
import {
  buildAssFromTextMotion,
  buildFallbackTextMotion,
  renderAssToVideo,
  type TranscriptData,
  type TranscriptSegment,
  type TranscriptWord,
} from "@/lib/text-motion";
import { cutDeletedRangesFromVideo, type TimeRange } from "@/lib/video-cut";
import { probeVideoMetadata, resolveCanvasSpec } from "@/lib/video-probe";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  let sessionId = "default";
  const controller = new AbortController();
  try {
    const body = (await req.json()) as Record<string, unknown>;
    sessionId = safeId(String(body.sessionId ?? "default"), "default");
    const jobId = safeId(String(body.jobId ?? sessionId), sessionId);

    const rendersDir = path.join(SHARED_MEDIA_DIR, "renders");
    mkdirSync(rendersDir, { recursive: true });
    const relOutput = `shared-media/renders/${sessionId}.mp4`;
    const absOutput = path.join(rendersDir, `${sessionId}.mp4`);

    resetJob(sessionId, "render");
    resetJob(jobId, "render");
    registerAbortController(sessionId, controller, "render");

    const processedDir = path.join(SHARED_MEDIA_DIR, "processed", jobId);
    const transcriptPath = path.join(processedDir, "transcript.json");
    const captionsPath = path.join(processedDir, "captions.json");
    const cutVideoPath = path.join(processedDir, "cut.mp4");
    const editedVideoPath = path.join(processedDir, "edited.mp4");

    const vocalEnhancerEnabled = body.vocal_enhancer_enabled === true || body.vocalEnhancerEnabled === true;
    const rawPreset = String(body.vocal_enhancer_preset ?? body.vocalEnhancerPreset ?? "studio-clarity");
    const vocalEnhancerPreset: VocalEnhancerPreset =
      rawPreset === "podcast-warm" || rawPreset === "crisp-social" ? rawPreset : "studio-clarity";
    const vocalMixPercent = Math.max(
      0,
      Math.min(100, Math.round(Number(body.vocalMixPercent ?? body.vocal_enhancer_intensity ?? body.vocalEnhancerIntensity ?? 70))),
    );
    const denoiseEnabled = body.denoise_enabled !== false && body.denoiseEnabled !== false;
    const denoiseIntensity = Math.max(0, Math.min(100, Number(body.denoise_intensity ?? body.denoiseIntensity ?? 100)));

    // If processed media exists, render unified composition (video + auto-captions + audio_final_mix.wav)
    if (existsSync(cutVideoPath) && existsSync(transcriptPath)) {
      const diskTranscript = JSON.parse(readFileSync(transcriptPath, "utf8")) as TranscriptData & { media?: string };
      const deletedRanges: TimeRange[] = Array.isArray(body.deletedRanges) ? (body.deletedRanges as TimeRange[]) : [];

      let activeVideoPath =
        diskTranscript.media?.endsWith("edited.mp4") && existsSync(editedVideoPath) ? editedVideoPath : cutVideoPath;
      let activeDuration = Number(diskTranscript.duration || 0);

      if (deletedRanges.length > 0) {
        const cutRes = await cutDeletedRangesFromVideo({
          jobId,
          inputPath: activeVideoPath,
          outputPath: editedVideoPath,
          totalDuration: activeDuration,
          deletedRanges,
        });
        if (cutRes.cutApplied) {
          activeVideoPath = editedVideoPath;
          activeDuration = cutRes.newDuration;
        }
      }

      if (isJobStopped(jobId) || controller.signal.aborted) {
        throw new Error("Stopped by User");
      }

      // Check if a motion/text-motion render already exists for this session & no new cuts were made
      const existingComposition = [
        path.join(rendersDir, `${sessionId}-motion.mp4`),
        path.join(rendersDir, `${sessionId}-reference-style.mp4`),
        path.join(rendersDir, `${sessionId}-talking-head.mp4`),
        path.join(rendersDir, `${sessionId}-locked-split.mp4`),
        path.join(rendersDir, `${sessionId}-text-motion.mp4`),
      ].find((p) => existsSync(p));

      if (existingComposition && deletedRanges.length === 0) {
        copyFileSync(existingComposition, absOutput);
      } else {
        // Auto-build subtitle/caption layer from user-edited captions, captions.json, or transcript.json
        const rawCaptions = Array.isArray(body.captions)
          ? body.captions
          : existsSync(captionsPath)
            ? ((JSON.parse(readFileSync(captionsPath, "utf8")) as { cues?: unknown[] }).cues ?? null)
            : null;

        const segments: TranscriptSegment[] = Array.isArray(rawCaptions) && rawCaptions.length > 0
          ? (rawCaptions as Array<{ id?: number | string; start: number; end: number; text: string; words?: TranscriptWord[] }>).map((c, idx) => ({
              id: typeof c.id === "number" ? c.id : idx + 1,
              start: Number(c.start),
              end: Number(c.end),
              text: String(c.text ?? ""),
              words: Array.isArray(c.words) ? c.words : undefined,
            }))
          : diskTranscript.segments ?? [];

        const words: TranscriptWord[] = [];
        for (const seg of segments) {
          if (Array.isArray(seg.words) && seg.words.length > 0) {
            words.push(...seg.words);
          } else {
            const tokens = String(seg.text ?? "").trim().split(/\s+/).filter(Boolean);
            const span = Math.max(0.1, seg.end - seg.start);
            const step = span / Math.max(1, tokens.length);
            tokens.forEach((tok, idx) => {
              words.push({
                text: tok,
                start: Number((seg.start + idx * step).toFixed(3)),
                end: Number((seg.start + (idx + 1) * step).toFixed(3)),
              });
            });
          }
        }

        const probed = await probeVideoMetadata(activeVideoPath);
        const canvas = resolveCanvasSpec(probed);
        const { width, height, fps } = canvas;

        const finalTranscript: TranscriptData = {
          ...diskTranscript,
          duration: Number((probed.duration || activeDuration).toFixed(3)),
          video: { width, height, fps },
          segments,
          words,
        };

        const textConfig = buildFallbackTextMotion(finalTranscript, "", "auto-caption-render");
        const isReferenceStyle =
          body.textMotionPreset === "glassmorphism" || body.textMotionPreset === "custom-reference-style";
        const theme: "light" | "dark" = body.theme === "dark" ? "dark" : "light";
        const textStyle = body.textStyle === "glassmorphism" ? "glassmorphism" : "minimalist";

        const assContent = isReferenceStyle
          ? buildAssFromReferenceStyle(textConfig, width, height, { theme })
          : textStyle === "glassmorphism"
            ? buildAssFromGlassmorphismText(textConfig, width, height)
            : buildAssFromTextMotion(textConfig, width, height);
        const assPath = path.join(processedDir, "render-captions.ass");
        writeFileSync(assPath, assContent, "utf8");

        await renderAssToVideo({
          jobId,
          inputVideoPath: activeVideoPath,
          assPath,
          outputVideoPath: absOutput,
          width,
          height,
          fps,
        });
      }

      // Generate audio_final_mix.wav (0-100%) and strict-mux (-map 0:v:0 -map 1:a:0)
      await applyAudioProcessingToVideo({
        jobId,
        videoPath: absOutput,
        processedDir,
        hasDeletedRanges: deletedRanges.length > 0,
        denoiseEnabled,
        denoiseIntensity,
        vocalEnhancerEnabled,
        vocalEnhancerPreset,
        vocalEnhancerIntensity: vocalMixPercent,
      });

      return NextResponse.json({
        ok: true,
        sessionId,
        output: relOutput,
        downloadUrl: `/api/media/renders/${encodeURIComponent(sessionId)}.mp4?t=${Date.now()}`,
        duration: activeDuration || null,
      });
    }

    // Fallback to AIVE Engine render if no local processed media exists
    const crf = typeof body.crf === "number" ? body.crf : 20;
    const res = await fetch(`${ENGINE_URL}/sessions/${encodeURIComponent(sessionId)}/tools/render`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ output: absOutput, crf }),
      signal: controller.signal,
    });

    const data = await res.json().catch(() => ({ error: "invalid_response" }));
    if (!res.ok) {
      return NextResponse.json(data, { status: res.status });
    }

    return NextResponse.json({
      ok: true,
      sessionId,
      output: relOutput,
      downloadUrl: `/api/media/renders/${encodeURIComponent(sessionId)}.mp4?t=${Date.now()}`,
      duration: data.duration ?? null,
    });
  } catch (err) {
    if (controller.signal.aborted || (err instanceof Error && err.message === "Stopped by User")) {
      return NextResponse.json(
        { error: "stopped_by_user", message: "Stopped by User" },
        { status: 499 },
      );
    }
    return NextResponse.json(
      { error: "render_error", message: err instanceof Error ? err.message : "Render failed" },
      { status: 500 },
    );
  } finally {
    unregisterAbortController(sessionId, controller);
  }
}
