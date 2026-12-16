import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { AIVE_DIR, ENGINE_URL, REPO_ROOT } from "@/lib/paths";

export const dynamic = "force-dynamic";

function loadDetectedModel() {
  const file = path.join(AIVE_DIR, "DETECTED_MODEL.json");
  if (!existsSync(file)) {
    try {
      execFileSync("node", [path.join(REPO_ROOT, "scripts", "detect-antigravity.mjs")], {
        cwd: REPO_ROOT,
        timeout: 4000,
      });
    } catch {
      // fall through
    }
  }
  if (existsSync(file)) {
    try {
      return JSON.parse(readFileSync(file, "utf8"));
    } catch {
      // fall through
    }
  }
  return null;
}

export async function GET() {
  const detected = loadDetectedModel();
  let engine = { connected: false, url: ENGINE_URL, sessions: 0, ffmpeg: false, renderEnabled: false };
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1500);
    const res = await fetch(`${ENGINE_URL}/health`, { signal: controller.signal, cache: "no-store" });
    clearTimeout(timer);
    if (res.ok) {
      const data = await res.json();
      engine = {
        connected: true,
        url: ENGINE_URL,
        sessions: data.sessions ?? 0,
        ffmpeg: Boolean(data.capabilities?.ffmpeg),
        renderEnabled: process.env.AI_VIDEO_EDITOR_ALLOW_RENDER === "1" || true,
      };
    }
  } catch {
    // engine offline
  }

  return NextResponse.json({
    ok: true,
    antigravity: detected?.antigravity ?? { connected: false, mcpConfigured: false, rulesConfigured: false },
    detection: detected?.detection ?? null,
    pipelinePolicy: detected?.pipelinePolicy ?? null,
    engine,
  });
}
