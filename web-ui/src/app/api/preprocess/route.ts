import { spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { ENGINE_URL, REPO_ROOT, SHARED_MEDIA_DIR, resolvePythonBin, safeId, toRepoRelative } from "@/lib/paths";
import { registerOutDir, registerProcess, resetJob } from "@/lib/job-registry";

export const dynamic = "force-dynamic";

function spawnPreprocess(
  jobId: string,
  relInput: string,
  relOutDir: string,
  absOutDir: string,
  enableStabilizer = false,
  stabilizerSmoothness = 50,
) {
  resetJob(jobId, "preprocess");
  registerOutDir(jobId, absOutDir);
  const py = resolvePythonBin();
  const script = path.join(REPO_ROOT, "pipeline", "preprocess.py");
  const args = [script, "--job", jobId, "--input", relInput, "--out-dir", relOutDir];
  if (enableStabilizer) {
    args.push("--stabilize", "--smoothness", String(Math.max(10, Math.min(100, stabilizerSmoothness))));
  }
  const child = spawn(
    py,
    args,
    {
      cwd: REPO_ROOT,
      env: {
        ...process.env,
        WHISPER_MODEL_DIR: process.env.WHISPER_MODEL_DIR ?? path.join(REPO_ROOT, ".cache", "whisper"),
      },
      detached: true,
      stdio: "ignore",
    },
  );
  registerProcess(jobId, child, "preprocess");
  child.unref();
}

export async function POST(req: NextRequest) {
  try {
    const contentType = req.headers.get("content-type") ?? "";
    const jobId = safeId(`rc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`);
    const uploadDir = path.join(SHARED_MEDIA_DIR, "uploads", jobId);
    const outDir = path.join(SHARED_MEDIA_DIR, "processed", jobId);
    mkdirSync(uploadDir, { recursive: true });
    mkdirSync(outDir, { recursive: true });

    let destPath: string;
    let originalName: string;
    let enableStabilizer = false;
    let stabilizerSmoothness = 50;

    if (contentType.includes("application/json")) {
      const body = await req.json();
      if (!body?.sample) {
        return NextResponse.json({ error: "No video file provided." }, { status: 400 });
      }
      enableStabilizer = body?.enableStabilizer === true;
      stabilizerSmoothness = Number(body?.stabilizerSmoothness ?? 50) || 50;
      const samplePath = path.join(SHARED_MEDIA_DIR, "samples", "dummy-12s.mp4");
      if (!existsSync(samplePath)) {
        return NextResponse.json({ error: "Sample video not found." }, { status: 404 });
      }
      originalName = "dummy-12s.mp4";
      destPath = path.join(uploadDir, originalName);
      copyFileSync(samplePath, destPath);
    } else {
      const formData = await req.formData();
      const file = formData.get("file");
      if (!(file instanceof File)) {
        return NextResponse.json({ error: "Missing 'file' field in multipart form." }, { status: 400 });
      }
      enableStabilizer = String(formData.get("enableStabilizer") ?? "false") === "true";
      stabilizerSmoothness = Number(formData.get("stabilizerSmoothness") ?? 50) || 50;
      originalName = safeId(file.name, "video.mp4");
      destPath = path.join(uploadDir, originalName);
      const buf = Buffer.from(await file.arrayBuffer());
      writeFileSync(destPath, buf);
    }

    const relInput = toRepoRelative(destPath);
    const relOutDir = toRepoRelative(outDir);

    writeFileSync(
      path.join(outDir, "status.json"),
      JSON.stringify({
        job: jobId,
        state: "running",
        stage: "queued",
        progress: 1,
        message: enableStabilizer
          ? "Menganalisis & menstabilkan guncangan video (Smooth Stabilizer)..."
          : "Starting 0-token pipeline (auto-editor + faster-whisper)…",
        source: relInput,
        stages: { probe: "pending", cut: "pending", transcribe: "pending" },
        outputs: {},
        error: null,
      }, null, 2),
      "utf8",
    );

    spawnPreprocess(jobId, relInput, relOutDir, outDir, enableStabilizer, stabilizerSmoothness);

    return NextResponse.json({
      ok: true,
      jobId,
      filename: originalName,
      input: relInput,
      outDir: relOutDir,
      statusUrl: `/api/preprocess?job=${encodeURIComponent(jobId)}`,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Upload failed" },
      { status: 500 },
    );
  }
}

export async function GET(req: NextRequest) {
  const job = req.nextUrl.searchParams.get("job");
  if (!job) {
    return NextResponse.json({ error: "Missing job query parameter" }, { status: 400 });
  }
  const jobId = safeId(job);
  const outDir = path.join(SHARED_MEDIA_DIR, "processed", jobId);
  const statusFile = path.join(outDir, "status.json");
  if (!existsSync(statusFile)) {
    return NextResponse.json({ error: "Job not found" }, { status: 404 });
  }
  try {
    const status = JSON.parse(readFileSync(statusFile, "utf8"));
    let transcriptPreview = null;
    const transcriptFile = path.join(outDir, "transcript.json");
    if (status.state === "done" && existsSync(transcriptFile)) {
      const t = JSON.parse(readFileSync(transcriptFile, "utf8"));
      transcriptPreview = {
        duration: t.duration,
        sourceDuration: t.sourceDuration,
        removedSeconds: t.removedSeconds,
        language: t.language,
        wordCount: Array.isArray(t.words) ? t.words.length : 0,
        segments: Array.isArray(t.segments) ? t.segments.slice(0, 12) : [],
      };

      // Auto-initialize default project timeline in AIVE Engine (:4317) once per job
      const engineFlag = path.join(outDir, ".engine_initialized");
      if (!existsSync(engineFlag)) {
        try {
          const w = Number(t.video?.width || 1080);
          const h = Number(t.video?.height || 1920);
          const fps = Number(t.video?.fps || 30);
          const ratio = w > h ? "16:9" : w === h ? "1:1" : "9:16";
          const dur = Math.max(1, Number(t.duration || 10));

          const captionsFile = path.join(outDir, "captions.json");
          const capJson = existsSync(captionsFile)
            ? (JSON.parse(readFileSync(captionsFile, "utf8")) as { cues?: Array<{ id: string; start: number; end: number; text: string }> })
            : { cues: [] };

          await fetch(`${ENGINE_URL}/sessions/${encodeURIComponent(jobId)}/tools/create_project`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ title: `ReelCraft · ${jobId}`, ratio, fps }),
          });
          await fetch(`${ENGINE_URL}/sessions/${encodeURIComponent(jobId)}/tools/add_clip`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              track: "V1",
              source: toRepoRelative(path.join(outDir, "cut.mp4")),
              start: 0,
              in: 0,
              out: dur,
              volume: 0,
              label: "Auto-Cut Video (Muted)",
            }),
          });
          const denoisedPath = path.join(outDir, "audio_denoised.wav");
          if (existsSync(denoisedPath)) {
            await fetch(`${ENGINE_URL}/sessions/${encodeURIComponent(jobId)}/tools/add_clip`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                track: "A1",
                source: toRepoRelative(denoisedPath),
                start: 0,
                in: 0,
                out: dur,
                volume: 1,
                label: "Clean Audio (DeepFilterNet3)",
              }),
            });
          }
          if (Array.isArray(capJson.cues) && capJson.cues.length > 0) {
            await fetch(`${ENGINE_URL}/sessions/${encodeURIComponent(jobId)}/tools/set_captions`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                style: "embed",
                cues: capJson.cues.slice(0, 60).map((c, idx) => ({
                  id: c.id || `cap-${idx + 1}`,
                  start: Number(c.start),
                  end: Number(c.end),
                  text: String(c.text ?? ""),
                })),
              }),
            });
          }
          writeFileSync(engineFlag, new Date().toISOString(), "utf8");
        } catch {
          // AIVE Engine optional if not running yet
        }
      }
    }
    return NextResponse.json({ ...status, transcriptPreview }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ job: jobId, state: "running", stage: "queued", progress: 1, message: "Reading status…" });
  }
}
