import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { AIVE_DIR, ENGINE_URL, REPO_ROOT, safeId } from "@/lib/paths";
import { scanPlaybooks } from "@/lib/playbooks";

export const dynamic = "force-dynamic";

const CLIPBOARD_COMMAND = "Eksekusi task di .aive/ACTIVE_TASK.json sesuai .antigravity/rules.md";

function probeCliAgent(): { available: boolean; binary: string | null; note: string } {
  for (const bin of ["agy", "claude", "gemini"]) {
    try {
      const out = execFileSync("which", [bin], { encoding: "utf8", timeout: 1000 }).trim();
      if (out) {
        return {
          available: true,
          binary: out,
          note: `CLI binary '${bin}' detected (${out}). Command copied to clipboard for active Antigravity session.`,
        };
      }
    } catch {
      // try next
    }
  }
  return {
    available: false,
    binary: null,
    note: "No headless CLI agent in PATH; paste the copied command into your active Antigravity chat.",
  };
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const jobId = safeId(String(body.jobId ?? `rc-${Date.now().toString(36)}`));
    const sessionId = safeId(String(body.sessionId ?? jobId));
    const playbookId = String(body.playbookId ?? "");
    const isReferenceStyle =
      body.textMotionPreset === "glassmorphism" || body.textMotionPreset === "custom-reference-style";
    const theme = body.theme === "dark" ? "dark" : "light";
    const cutVideoPath = String(body.cutVideoPath ?? `shared-media/processed/${jobId}/cut.mp4`);
    const transcriptPath = String(body.transcriptPath ?? `shared-media/processed/${jobId}/transcript.json`);
    const prompt = String(body.prompt ?? "").trim();
    const assets = Array.isArray(body.assets) ? body.assets : [];
    const requestedModel = typeof body.model === "string" && body.model.trim() ? body.model.trim() : null;

    const playbooks = scanPlaybooks();
    const playbook = playbooks.find((p) => p.id === playbookId || p.filename === playbookId) ?? playbooks[0] ?? null;

    let detected = null;
    const detectedPath = path.join(AIVE_DIR, "DETECTED_MODEL.json");
    if (existsSync(detectedPath)) {
      try {
        detected = JSON.parse(readFileSync(detectedPath, "utf8"));
      } catch {
        // ignore
      }
    }

    mkdirSync(AIVE_DIR, { recursive: true });
    const activeTask = {
      schema: "reelcraft/active-task@1",
      createdAt: new Date().toISOString(),
      status: "pending_agent_execution",
      jobId,
      sessionId,
      hematTokenMode: true,
      allowRawVideoInspection: false,
      model: requestedModel ?? detected?.detection?.catalogId ?? "gemini-4-hydrogen",
      media: {
        cut: cutVideoPath,
        transcript: transcriptPath,
        renderOutput: `shared-media/renders/${sessionId}.mp4`,
      },
      theme,
      playbook: isReferenceStyle
        ? {
            id: "glassmorphism",
            name: "Glassmorphism",
            path: "playbook/custom_reference_style/style_guideline.md",
            ratio: "9:16",
            fps: 30,
          }
        : playbook
          ? {
              id: playbook.id,
              name: playbook.name,
              path: playbook.relativePath,
              ratio: playbook.ratio,
              fps: playbook.fps,
              cameraDefault: playbook.cameraDefault,
              cameraPresets: playbook.cameraPresets,
              components: playbook.components,
              motionRecipes: playbook.motionRecipes,
              transitionDefault: playbook.transitionDefault,
              captionsStyle: playbook.captionsStyle,
              gradePreset: playbook.gradePreset,
            }
          : null,
      assets: assets.map((a: { name?: string; path?: string; mimeType?: string }) => ({
        name: a.name,
        path: a.path,
        mimeType: a.mimeType,
      })),
      prompt,
      audio: {
        vocalMixPercent: Math.max(0, Math.min(100, Math.round(Number(body.vocalMixPercent ?? body.vocal_enhancer_intensity ?? 0)))),
        vocalEnhancerEnabled: body.vocalEnhancerEnabled === true || body.vocal_enhancer_enabled === true,
        vocalEnhancerPreset: String(body.vocalEnhancerPreset ?? body.vocal_enhancer_preset ?? "studio-clarity"),
      },
      instructions: CLIPBOARD_COMMAND,
    };

    const taskPath = path.join(AIVE_DIR, "ACTIVE_TASK.json");
    writeFileSync(taskPath, JSON.stringify(activeTask, null, 2) + "\n", "utf8");

    // Initialize or inspect session on AIVE HTTP server (:4317) so SSE & timeline preview attach cleanly
    let engineSessionReady = false;
    try {
      const res = await fetch(`${ENGINE_URL}/sessions/${encodeURIComponent(sessionId)}/tools/create_project`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: `ReelCraft · ${playbook?.name ?? jobId}`,
          ratio: ["16:9", "9:16", "1:1", "4:5", "21:9", "4k-16:9"].includes(playbook?.ratio ?? "")
            ? playbook?.ratio
            : "16:9",
          fps: playbook?.fps ?? 30,
        }),
      });
      engineSessionReady = res.ok;
    } catch {
      // engine may be offline in standalone test
    }

    const cliBridge = probeCliAgent();

    return NextResponse.json({
      ok: true,
      jobId,
      sessionId,
      taskPath: ".aive/ACTIVE_TASK.json",
      clipboardCommand: CLIPBOARD_COMMAND,
      engineSessionReady,
      cliBridge,
      activeTask,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create ACTIVE_TASK.json" },
      { status: 500 },
    );
  }
}

export async function GET() {
  const taskPath = path.join(REPO_ROOT, ".aive", "ACTIVE_TASK.json");
  if (!existsSync(taskPath)) {
    return NextResponse.json({ activeTask: null });
  }
  try {
    return NextResponse.json({ activeTask: JSON.parse(readFileSync(taskPath, "utf8")) });
  } catch {
    return NextResponse.json({ activeTask: null });
  }
}
