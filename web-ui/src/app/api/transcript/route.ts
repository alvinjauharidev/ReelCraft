import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { isJobStopped, resetJob } from "@/lib/job-registry";
import { SHARED_MEDIA_DIR, safeId, toRepoRelative } from "@/lib/paths";
import { cutDeletedRangesFromVideo, type TimeRange } from "@/lib/video-cut";

export const dynamic = "force-dynamic";

interface WordItem {
  text: string;
  start: number;
  end: number;
  probability?: number;
}

interface SegmentItem {
  id: number;
  start: number;
  end: number;
  text: string;
  words?: WordItem[];
}

export async function GET(req: NextRequest) {
  const job = req.nextUrl.searchParams.get("job");
  if (!job) {
    return NextResponse.json({ error: "Missing job query parameter" }, { status: 400 });
  }
  const jobId = safeId(job);
  const processedDir = path.join(SHARED_MEDIA_DIR, "processed", jobId);
  const transcriptPath = path.join(processedDir, "transcript.json");
  if (!existsSync(transcriptPath)) {
    return NextResponse.json({ error: "Transcript not found" }, { status: 404 });
  }
  try {
    const data = JSON.parse(readFileSync(transcriptPath, "utf8"));
    return NextResponse.json({ ok: true, transcript: data }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to read transcript" },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  let jobId = "job";
  try {
    const body = await req.json();
    jobId = safeId(String(body.jobId ?? ""), "job");
    const processedDir = path.join(SHARED_MEDIA_DIR, "processed", jobId);
    const transcriptPath = path.join(processedDir, "transcript.json");
    const origBackupPath = path.join(processedDir, "transcript.orig.json");
    const cutVideoPath = path.join(processedDir, "cut.mp4");
    const editedVideoPath = path.join(processedDir, "edited.mp4");

    if (!existsSync(transcriptPath)) {
      return NextResponse.json({ error: "Transcript not found" }, { status: 404 });
    }

    const current = JSON.parse(readFileSync(transcriptPath, "utf8"));
    if (!existsSync(origBackupPath)) {
      copyFileSync(transcriptPath, origBackupPath);
    }

    if (body.reset === true && existsSync(origBackupPath)) {
      const orig = JSON.parse(readFileSync(origBackupPath, "utf8"));
      writeFileSync(transcriptPath, JSON.stringify(orig, null, 2) + "\n", "utf8");
      return NextResponse.json({ ok: true, reset: true, transcript: orig });
    }

    const segments: SegmentItem[] = Array.isArray(body.segments) ? body.segments : current.segments ?? [];
    const deletedRanges: TimeRange[] = Array.isArray(body.deletedRanges) ? body.deletedRanges : [];

    // Rebuild flat words list from segments
    const words: WordItem[] = [];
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

    let mediaRel = current.media ?? toRepoRelative(cutVideoPath);
    let newDuration = current.duration ?? 0;

    if (deletedRanges.length > 0 && existsSync(cutVideoPath)) {
      resetJob(jobId, "text-motion");
      const sourceInput = existsSync(editedVideoPath) && current.media?.endsWith("edited.mp4")
        ? editedVideoPath
        : cutVideoPath;
      const result = await cutDeletedRangesFromVideo({
        jobId,
        inputPath: sourceInput,
        outputPath: editedVideoPath,
        totalDuration: Number(current.duration || 0),
        deletedRanges,
      });
      if (result.cutApplied) {
        mediaRel = toRepoRelative(editedVideoPath);
        newDuration = result.newDuration;
      }
    } else if (segments.length > 0) {
      const lastEnd = Math.max(...segments.map((s) => s.end));
      if (lastEnd > 0) newDuration = Math.max(newDuration, lastEnd);
    }

    const updated = {
      ...current,
      media: mediaRel,
      duration: Number(newDuration.toFixed(3)),
      segments,
      words,
      userEditedAt: new Date().toISOString(),
    };
    writeFileSync(transcriptPath, JSON.stringify(updated, null, 2) + "\n", "utf8");

    return NextResponse.json({
      ok: true,
      transcript: updated,
      mediaUrl: `/api/media/${mediaRel.replace(/^shared-media\//, "")}?t=${Date.now()}`,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to update transcript";
    if (msg === "Stopped by User" || isJobStopped(jobId)) {
      return NextResponse.json({ error: "stopped_by_user", message: "Stopped by User" }, { status: 499 });
    }
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
