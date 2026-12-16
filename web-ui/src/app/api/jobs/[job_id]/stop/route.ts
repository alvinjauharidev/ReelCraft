import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { stopJob } from "@/lib/job-registry";
import { AIVE_DIR, ENGINE_URL, safeId } from "@/lib/paths";

export const dynamic = "force-dynamic";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ job_id: string }> },
) {
  try {
    const { job_id } = await context.params;
    const jobId = safeId(decodeURIComponent(job_id));
    const summary = stopJob(jobId);

    // Also ask AIVE engine to stop any active render for this session
    let engineStopped = false;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 1500);
      const res = await fetch(`${ENGINE_URL}/sessions/${encodeURIComponent(jobId)}/stop`, {
        method: "POST",
        signal: controller.signal,
      });
      clearTimeout(timer);
      engineStopped = res.ok;
    } catch {
      // engine offline or no active render
    }

    // Update ACTIVE_TASK.json if it belongs to this job
    const taskPath = path.join(AIVE_DIR, "ACTIVE_TASK.json");
    if (existsSync(taskPath)) {
      try {
        const task = JSON.parse(readFileSync(taskPath, "utf8"));
        if (task.jobId === jobId || task.sessionId === jobId) {
          task.status = "stopped_by_user";
          task.stoppedAt = new Date().toISOString();
          writeFileSync(taskPath, JSON.stringify(task, null, 2) + "\n", "utf8");
        }
      } catch {
        // ignore
      }
    }

    return NextResponse.json({
      ok: true,
      status: "Stopped by User",
      engineStopped,
      ...summary,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to stop job" },
      { status: 500 },
    );
  }
}
