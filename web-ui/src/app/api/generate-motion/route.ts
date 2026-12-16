import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import {
  generateFullMotionScenario,
  renderFullMotionVideo,
  type ProcessLogger,
  type UploadedAssetRef,
} from "@/lib/full-motion";
import { generateTalkingHeadScenario, renderTalkingHeadVideo } from "@/lib/talking-head";
import { renderLockedSplitVideo } from "@/lib/locked-split";
import {
  buildAssFromReferenceStyle,
  generateReferenceStyleScenario,
  loadReferenceStyleGuideline,
  REFERENCE_PLAYBOOK_REL_PATH,
} from "@/lib/reference-style";
import { buildAssFromGlassmorphismText } from "@/lib/text-glassmorphism";
import { isJobStopped, resetJob } from "@/lib/job-registry";
import { AIVE_DIR, ENGINE_URL, SHARED_MEDIA_DIR, safeId, toRepoRelative } from "@/lib/paths";
import { scanPlaybooks } from "@/lib/playbooks";
import {
  buildAssFromTextMotion,
  generateTextMotionConfig,
  loadStyleGuidelineText,
  renderAssToVideo,
  type TranscriptData,
  type TranscriptSegment,
  type TranscriptWord,
} from "@/lib/text-motion";
import { cutDeletedRangesFromVideo, type TimeRange } from "@/lib/video-cut";
import { probeVideoMetadata, resolveCanvasSpec } from "@/lib/video-probe";
import { applySfxToRenderedVideo } from "@/lib/sfx";
import { applyAudioProcessingToVideo, type VocalEnhancerPreset } from "@/lib/audio-enhance";

export const dynamic = "force-dynamic";

async function executeGenerateMotion(
  body: Record<string, unknown>,
  onLog: ProcessLogger,
): Promise<Record<string, unknown>> {
  const jobId = safeId(String(body.jobId ?? ""), "job");
  const sessionId = safeId(String(body.sessionId ?? jobId), jobId);
  const mode: "text_only" | "full_motion" = body.mode === "text_only" ? "text_only" : "full_motion";

  const processedDir = path.join(SHARED_MEDIA_DIR, "processed", jobId);
  const transcriptPath = path.join(processedDir, "transcript.json");
  const cutVideoPath = path.join(processedDir, "cut.mp4");
  const editedVideoPath = path.join(processedDir, "edited.mp4");

  if (!existsSync(transcriptPath) || !existsSync(cutVideoPath)) {
    throw Object.assign(new Error("Hasil auto-cut & transkrip Whisper belum tersedia."), {
      status: 400,
      code: "missing_media",
    });
  }

  resetJob(jobId, "text-motion");

  const diskTranscript = JSON.parse(readFileSync(transcriptPath, "utf8")) as TranscriptData & {
    media?: string;
  };

  // 1. Apply user-revised captions/segments & any pending deleted ranges (1:1 strict mapping)
  const rawCaptions = Array.isArray(body.captions)
    ? body.captions
    : Array.isArray(body.segments)
      ? body.segments
      : null;
  const revisedSegments: TranscriptSegment[] = rawCaptions
    ? (rawCaptions as Array<{ id?: number; start: number; end: number; text: string; words?: TranscriptWord[] }>).map((c, idx) => ({
        id: typeof c.id === "number" ? c.id : idx + 1,
        start: Number(c.start),
        end: Number(c.end),
        text: String(c.text ?? ""),
        words: Array.isArray(c.words) ? c.words : undefined,
      }))
    : diskTranscript.segments ?? [];
  const deletedRanges: TimeRange[] = Array.isArray(body.deletedRanges) ? (body.deletedRanges as TimeRange[]) : [];

  const revisedWords: TranscriptWord[] = [];
  for (const seg of revisedSegments) {
    if (Array.isArray(seg.words) && seg.words.length > 0) {
      revisedWords.push(...seg.words);
    } else {
      const tokens = String(seg.text ?? "").trim().split(/\s+/).filter(Boolean);
      const span = Math.max(0.1, seg.end - seg.start);
      const step = span / Math.max(1, tokens.length);
      tokens.forEach((tok, idx) => {
        revisedWords.push({
          text: tok,
          start: Number((seg.start + idx * step).toFixed(3)),
          end: Number((seg.start + (idx + 1) * step).toFixed(3)),
        });
      });
    }
  }

  let activeVideoPath =
    diskTranscript.media?.endsWith("edited.mp4") && existsSync(editedVideoPath) ? editedVideoPath : cutVideoPath;
  let activeDuration = Number(diskTranscript.duration || 0);

  if (deletedRanges.length > 0) {
    onLog("info", `Memotong ${deletedRanges.length} rentang transkrip yang dihapus user...`);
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
  } else if (revisedSegments.length > 0) {
    const maxSegEnd = Math.max(...revisedSegments.map((s) => s.end));
    if (maxSegEnd > activeDuration) activeDuration = maxSegEnd;
  }

  if (isJobStopped(jobId)) {
    throw new Error("Stopped by User");
  }

  // Single Source of Truth: Probe true display dimensions, rotation & SAR via ffprobe
  const probed = await probeVideoMetadata(activeVideoPath);
  const canvas = resolveCanvasSpec(probed);
  const { width, height, fps } = canvas;

  onLog(
    "info",
    `ffprobe: raw=${probed.rawWidth}x${probed.rawHeight} rot=${probed.rotation}° → display=${probed.width}x${probed.height} (${probed.ratio}) → kanvas=${width}x${height} @ ${fps}fps`,
  );

  const finalTranscript: TranscriptData & { media?: string; userEditedAt?: string } = {
    ...diskTranscript,
    media: toRepoRelative(activeVideoPath),
    duration: Number((probed.duration || activeDuration).toFixed(3)),
    video: { width, height, fps },
    segments: revisedSegments,
    words: revisedWords,
    userEditedAt: new Date().toISOString(),
  };
  writeFileSync(transcriptPath, JSON.stringify(finalTranscript, null, 2) + "\n", "utf8");

  const rendersDir = path.join(SHARED_MEDIA_DIR, "renders");
  mkdirSync(rendersDir, { recursive: true });
  const textStyle: "minimalist" | "glassmorphism" =
    body.textStyle === "glassmorphism" ? "glassmorphism" : "minimalist";
  const isReferenceStyle =
    body.textMotionPreset === "glassmorphism" || body.textMotionPreset === "custom-reference-style";
  const theme: "light" | "dark" = body.theme === "dark" ? "dark" : "light";
  const motionGraphicStyle: "smooth-split" | "locked-split" =
    body.motionGraphicStyle === "locked-split" ? "locked-split" : "smooth-split";
  const enableSfx = body.enable_sfx === true || body.enableSfx === true;

  const denoiseEnabled = body.denoise_enabled === true || body.denoiseEnabled === true;
  const denoiseIntensity = Math.max(0, Math.min(100, Number(body.denoise_intensity ?? body.denoiseIntensity ?? 0)));
  const vocalEnhancerEnabled = body.vocal_enhancer_enabled === true || body.vocalEnhancerEnabled === true;
  const rawPreset = String(body.vocal_enhancer_preset ?? body.vocalEnhancerPreset ?? "studio-clarity");
  const vocalEnhancerPreset: VocalEnhancerPreset =
    rawPreset === "podcast-warm" || rawPreset === "crisp-social" ? rawPreset : "studio-clarity";
  const vocalEnhancerIntensity = Math.max(
    0,
    Math.min(100, Math.round(Number(body.vocalMixPercent ?? body.vocal_enhancer_intensity ?? body.vocalEnhancerIntensity ?? 70))),
  );
  const vocalMixPercent = vocalEnhancerEnabled ? vocalEnhancerIntensity : 0;

  // Persist vocalMixPercent into .aive/ACTIVE_TASK.json if present
  try {
    const activeTaskPath = path.join(AIVE_DIR, "ACTIVE_TASK.json");
    if (existsSync(activeTaskPath)) {
      const existingTask = JSON.parse(readFileSync(activeTaskPath, "utf8")) as Record<string, unknown>;
      existingTask.audio = {
        ...(typeof existingTask.audio === "object" && existingTask.audio ? existingTask.audio : {}),
        vocalMixPercent,
        vocalEnhancerEnabled,
        vocalEnhancerPreset,
      };
      writeFileSync(activeTaskPath, JSON.stringify(existingTask, null, 2) + "\n", "utf8");
    }
  } catch {
    // non-fatal
  }
  const audioOpts = {
    jobId,
    processedDir,
    hasDeletedRanges: deletedRanges.length > 0,
    denoiseEnabled,
    denoiseIntensity,
    vocalEnhancerEnabled,
    vocalEnhancerPreset,
    vocalEnhancerIntensity,
    onLog,
  };

  // 2A. Mode: text_only
  if (mode === "text_only") {
    const playbooks = scanPlaybooks();
    const playbookId = typeof body.playbookId === "string" ? body.playbookId : "";
    const playbook = playbooks.find((p) => p.id === playbookId || p.filename === playbookId) ?? playbooks[0] ?? null;
    const customGuideline = typeof body.styleGuidelineText === "string" ? body.styleGuidelineText : "";
    const styleGuideline = isReferenceStyle
      ? loadReferenceStyleGuideline()
      : loadStyleGuidelineText(playbook?.relativePath, customGuideline);

    onLog(
      "info",
      isReferenceStyle
        ? `Text Motion Only (Reference Master Style · ${theme}): Memuat ${REFERENCE_PLAYBOOK_REL_PATH}...`
        : `Text Motion Only (${textStyle}): Menyusun timeline tipografi (${width}x${height} @ ${fps}fps)...`,
    );
    const textConfig = await generateTextMotionConfig({
      jobId,
      transcript: finalTranscript,
      styleGuideline,
      model: typeof body.model === "string" ? body.model : undefined,
      textMotionPresetId: isReferenceStyle
        ? "modern-bold"
        : typeof body.textMotionPreset === "string"
          ? body.textMotionPreset
          : undefined,
    });

    if (isJobStopped(jobId)) {
      throw new Error("Stopped by User");
    }

    const configPath = path.join(processedDir, "text-motion.json");
    writeFileSync(configPath, JSON.stringify(textConfig, null, 2) + "\n", "utf8");

    const assContent = isReferenceStyle
      ? buildAssFromReferenceStyle(textConfig, width, height, { theme })
      : textStyle === "glassmorphism"
        ? buildAssFromGlassmorphismText(textConfig, width, height)
        : buildAssFromTextMotion(textConfig, width, height);
    const assPath = path.join(processedDir, "text-motion.ass");
    writeFileSync(assPath, assContent, "utf8");

    const outFilename = `${sessionId}-text-motion.mp4`;
    const absOut = path.join(rendersDir, outFilename);
    onLog("info", `FFmpeg: Merender Text Motion Only ${width}x${height} @ ${fps}fps...`);
    await renderAssToVideo({
      jobId,
      inputVideoPath: activeVideoPath,
      assPath,
      outputVideoPath: absOut,
      width,
      height,
      fps,
    });

    await applyAudioProcessingToVideo({ ...audioOpts, videoPath: absOut });

    return {
      ok: true,
      mode: "text_only",
      jobId,
      sessionId,
      source: textConfig.source,
      model: textConfig.model,
      playbookFilesRead: isReferenceStyle
        ? [REFERENCE_PLAYBOOK_REL_PATH]
        : playbook
          ? [playbook.relativePath]
          : [],
      textEventCount: textConfig.events.length,
      motionGraphicCount: 0,
      scenarioPath: toRepoRelative(configPath),
      assPath: toRepoRelative(assPath),
      output: toRepoRelative(absOut),
      downloadUrl: `/api/media/renders/${encodeURIComponent(outFilename)}?t=${Date.now()}`,
      mediaUrl: `/api/media/${toRepoRelative(activeVideoPath).replace(/^shared-media\//, "")}?t=${Date.now()}`,
      duration: finalTranscript.duration,
      videoMeta: { ...probed, width, height, fps, ratio: canvas.ratio },
      scenario: { textMotion: textConfig, motionGraphics: [] },
    };
  }

  // 2B-0. Mode: full_motion + Locked Split (Dark Tech 50:50 Split-Screen)
  if (motionGraphicStyle === "locked-split") {
    const outFilename = `${sessionId}-locked-split.mp4`;
    const absOut = path.join(rendersDir, outFilename);
    const { textMotion, chapters } = await renderLockedSplitVideo({
      jobId,
      inputVideoPath: activeVideoPath,
      outputVideoPath: absOut,
      transcript: finalTranscript,
      width,
      height,
      fps,
      theme,
      isGlassmorphismPill: isReferenceStyle,
      textMotionPresetId: typeof body.textMotionPreset === "string" ? body.textMotionPreset : undefined,
      model: typeof body.model === "string" ? body.model : undefined,
      onLog,
    });

    await applyAudioProcessingToVideo({ ...audioOpts, videoPath: absOut });

    if (enableSfx) {
      await applySfxToRenderedVideo({
        jobId,
        videoPath: absOut,
        cues: chapters,
        workDir: processedDir,
        onLog,
      });
    }

    return {
      ok: true,
      mode: "full_motion",
      styleMode: "locked-split",
      enableSfx,
      jobId,
      sessionId,
      output: toRepoRelative(absOut),
      downloadUrl: `/api/media/renders/${encodeURIComponent(outFilename)}?t=${Date.now()}`,
      duration: finalTranscript.duration,
      videoMeta: { ...probed, width, height, fps, ratio: canvas.ratio },
      scenario: { textMotion, motionGraphics: chapters },
    };
  }

  // 2B. Mode: full_motion -> check isolated Reference Master Style first (ignores editingMode & textStyle)
  if (isReferenceStyle) {
    const scenario = await generateReferenceStyleScenario({
      jobId,
      transcript: finalTranscript,
      theme,
      customPrompt: typeof body.prompt === "string" ? body.prompt : "",
      assets: Array.isArray(body.assets) ? (body.assets as UploadedAssetRef[]) : [],
      model: typeof body.model === "string" ? body.model : undefined,
      enableSfx,
      onLog,
    });

    if (isJobStopped(jobId)) {
      throw new Error("Stopped by User");
    }

    const scenarioPath = path.join(processedDir, "reference-style.json");
    writeFileSync(scenarioPath, JSON.stringify(scenario, null, 2) + "\n", "utf8");

    const assPath = path.join(processedDir, "reference-style.ass");
    const outFilename = `${sessionId}-reference-style.mp4`;
    const absOut = path.join(rendersDir, outFilename);

    await renderFullMotionVideo({
      jobId,
      inputVideoPath: activeVideoPath,
      scenario,
      theme: theme === "dark" ? "reference-dark" : "reference-light",
      textStyle: "reference-pill",
      assOutputPath: assPath,
      outputVideoPath: absOut,
      width,
      height,
      fps,
      onLog,
    });

    await applyAudioProcessingToVideo({ ...audioOpts, videoPath: absOut });

    if (enableSfx) {
      await applySfxToRenderedVideo({
        jobId,
        videoPath: absOut,
        cues: scenario.motionGraphics,
        workDir: processedDir,
        onLog,
      });
    }

    return {
      ok: true,
      mode: "full_motion",
      styleMode: "custom-reference-style",
      enableSfx,
      theme,
      jobId,
      sessionId,
      source: scenario.source,
      model: scenario.model,
      playbookFilesRead: [REFERENCE_PLAYBOOK_REL_PATH],
      textEventCount: scenario.textMotion.events.length,
      motionGraphicCount: scenario.motionGraphics.length,
      scenarioPath: toRepoRelative(scenarioPath),
      assPath: toRepoRelative(assPath),
      output: toRepoRelative(absOut),
      downloadUrl: `/api/media/renders/${encodeURIComponent(outFilename)}?t=${Date.now()}`,
      mediaUrl: `/api/media/${toRepoRelative(activeVideoPath).replace(/^shared-media\//, "")}?t=${Date.now()}`,
      duration: finalTranscript.duration,
      videoMeta: { ...probed, width, height, fps, ratio: canvas.ratio },
      scenario,
    };
  }

  // 2C. Standard Full Motion -> route cleanly between Dual Video (default) and Talking Head
  const editingMode: "dual_video" | "talking_head" = body.editingMode === "talking_head" ? "talking_head" : "dual_video";

  if (editingMode === "talking_head") {
    const thScenario = await generateTalkingHeadScenario({
      jobId,
      transcript: finalTranscript,
      textMotionPresetId: typeof body.textMotionPreset === "string" ? body.textMotionPreset : undefined,
      textStyle,
      customStyleGuideline: typeof body.styleGuidelineText === "string" ? body.styleGuidelineText : "",
      customPrompt: typeof body.prompt === "string" ? body.prompt : "",
      assets: Array.isArray(body.assets) ? (body.assets as UploadedAssetRef[]) : [],
      model: typeof body.model === "string" ? body.model : undefined,
      enableSfx,
      onLog,
    });

    if (isJobStopped(jobId)) {
      throw new Error("Stopped by User");
    }

    const scenarioPath = path.join(processedDir, "talking-head.json");
    writeFileSync(scenarioPath, JSON.stringify(thScenario, null, 2) + "\n", "utf8");

    const assPath = path.join(processedDir, "talking-head.ass");
    const outFilename = `${sessionId}-talking-head.mp4`;
    const absOut = path.join(rendersDir, outFilename);

    await renderTalkingHeadVideo({
      jobId,
      inputVideoPath: activeVideoPath,
      scenario: thScenario,
      assOutputPath: assPath,
      outputVideoPath: absOut,
      width,
      height,
      fps,
      onLog,
    });

    await applyAudioProcessingToVideo({ ...audioOpts, videoPath: absOut });

    if (enableSfx) {
      await applySfxToRenderedVideo({
        jobId,
        videoPath: absOut,
        cues: thScenario.motionGraphics,
        workDir: processedDir,
        onLog,
      });
    }

    return {
      ok: true,
      mode: "full_motion",
      editingMode: "talking_head",
      enableSfx,
      jobId,
      sessionId,
      source: thScenario.source,
      model: thScenario.model,
      playbookFilesRead: thScenario.playbookFilesRead,
      textEventCount: thScenario.textMotion.events.length,
      motionGraphicCount: thScenario.motionGraphics.length,
      scenarioPath: toRepoRelative(scenarioPath),
      assPath: toRepoRelative(assPath),
      output: toRepoRelative(absOut),
      downloadUrl: `/api/media/renders/${encodeURIComponent(outFilename)}?t=${Date.now()}`,
      mediaUrl: `/api/media/${toRepoRelative(activeVideoPath).replace(/^shared-media\//, "")}?t=${Date.now()}`,
      duration: finalTranscript.duration,
      videoMeta: { ...probed, width, height, fps, ratio: canvas.ratio },
      scenario: thScenario,
    };
  }

  // 2D. Standard Dual Video mode (theme already resolved above)
  // 2D. Standard Dual Video mode (theme already resolved above)
  const scenario = await generateFullMotionScenario({
    jobId,
    transcript: finalTranscript,
    selectedPlaybookId: typeof body.playbookId === "string" ? body.playbookId : undefined,
    textMotionPresetId: typeof body.textMotionPreset === "string" ? body.textMotionPreset : undefined,
    theme,
    customStyleGuideline: typeof body.styleGuidelineText === "string" ? body.styleGuidelineText : "",
    customPrompt: typeof body.prompt === "string" ? body.prompt : "",
    assets: Array.isArray(body.assets) ? (body.assets as UploadedAssetRef[]) : [],
    model: typeof body.model === "string" ? body.model : undefined,
    enableSfx,
    onLog,
  });

  if (isJobStopped(jobId)) {
    throw new Error("Stopped by User");
  }

  const scenarioPath = path.join(processedDir, "full-motion.json");
  writeFileSync(scenarioPath, JSON.stringify(scenario, null, 2) + "\n", "utf8");

  const assPath = path.join(processedDir, "full-motion.ass");
  const outFilename = `${sessionId}-motion.mp4`;
  const absOut = path.join(rendersDir, outFilename);

  await renderFullMotionVideo({
    jobId,
    inputVideoPath: activeVideoPath,
    scenario,
    theme,
    textStyle,
    assOutputPath: assPath,
    outputVideoPath: absOut,
    width,
    height,
    fps,
    onLog,
  });

  await applyAudioProcessingToVideo({ ...audioOpts, videoPath: absOut });

  if (enableSfx) {
    await applySfxToRenderedVideo({
      jobId,
      videoPath: absOut,
      cues: scenario.motionGraphics,
      workDir: processedDir,
      onLog,
    });
  }

  // Best-effort sync to AIVE Engine timeline using probed ratio
  try {
    await fetch(`${ENGINE_URL}/sessions/${encodeURIComponent(sessionId)}/tools/create_project`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: `ReelCraft · ${sessionId}`, ratio: canvas.ratio, fps }),
    });
    await fetch(`${ENGINE_URL}/sessions/${encodeURIComponent(sessionId)}/tools/add_clip`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        track: "V1",
        source: toRepoRelative(activeVideoPath),
        start: 0,
        in: 0,
        out: finalTranscript.duration || 10,
        label: "Edited Cut",
      }),
    });
    for (const mg of scenario.motionGraphics.slice(0, 12)) {
      await fetch(`${ENGINE_URL}/sessions/${encodeURIComponent(sessionId)}/tools/add_motion`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recipe: mg.type,
          start: mg.start,
          duration: Math.max(0.5, mg.end - mg.start),
          params: {
            label: mg.label,
            highlight: mg.highlight,
            subLabel: mg.subLabel,
            text: mg.text,
            scale: mg.scale,
          },
        }),
      });
    }
    await fetch(`${ENGINE_URL}/sessions/${encodeURIComponent(sessionId)}/tools/set_captions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        style: "embed",
        cues: scenario.textMotion.events.slice(0, 40).map((ev) => ({
          id: ev.id,
          start: ev.start,
          end: ev.end,
          text: ev.text,
        })),
      }),
    });
  } catch {
    // AIVE engine optional
  }

  return {
    ok: true,
    mode: "full_motion",
    enableSfx,
    jobId,
    sessionId,
    source: scenario.source,
    model: scenario.model,
    playbookFilesRead: scenario.playbookFilesRead,
    textEventCount: scenario.textMotion.events.length,
    motionGraphicCount: scenario.motionGraphics.length,
    scenarioPath: toRepoRelative(scenarioPath),
    assPath: toRepoRelative(assPath),
    output: toRepoRelative(absOut),
    downloadUrl: `/api/media/renders/${encodeURIComponent(outFilename)}?t=${Date.now()}`,
    mediaUrl: `/api/media/${toRepoRelative(activeVideoPath).replace(/^shared-media\//, "")}?t=${Date.now()}`,
    duration: finalTranscript.duration,
    videoMeta: { ...probed, width, height, fps, ratio: canvas.ratio },
    scenario,
  };
}

export async function POST(req: NextRequest) {
  let jobId = "job";
  try {
    const body = (await req.json()) as Record<string, unknown>;
    jobId = safeId(String(body.jobId ?? ""), "job");

    if (body.transcriptConfirmed !== true) {
      return NextResponse.json(
        { error: "transcript_not_confirmed", message: "Centang konfirmasi transkrip terlebih dahulu." },
        { status: 400 },
      );
    }

    if (body.stream === true) {
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        async start(controller) {
          const send = (obj: unknown) => {
            controller.enqueue(encoder.encode(JSON.stringify(obj) + "\n"));
          };
          const onLog: ProcessLogger = (level, message) => {
            send({ type: "log", level, message });
          };
          try {
            const result = await executeGenerateMotion(body, onLog);
            send({ type: "result", data: result });
          } catch (err) {
            const msg = err instanceof Error ? err.message : "Full motion generation failed";
            const status =
              msg === "Stopped by User" || isJobStopped(jobId)
                ? 499
                : ((err as { status?: number })?.status ?? 500);
            const code =
              status === 499 ? "stopped_by_user" : ((err as { code?: string })?.code ?? "generate_motion_error");
            send({ type: "error", status, error: code, message: msg });
          } finally {
            controller.close();
          }
        },
      });
      return new Response(stream, {
        headers: {
          "Content-Type": "application/x-ndjson; charset=utf-8",
          "Cache-Control": "no-store",
        },
      });
    }

    const result = await executeGenerateMotion(body, () => {});
    return NextResponse.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Full motion generation failed";
    if (msg === "Stopped by User" || isJobStopped(jobId)) {
      return NextResponse.json({ error: "stopped_by_user", message: "Stopped by User" }, { status: 499 });
    }
    const status = (err as { status?: number })?.status ?? 500;
    const code = (err as { code?: string })?.code ?? "generate_motion_error";
    return NextResponse.json({ error: code, message: msg }, { status });
  }
}
