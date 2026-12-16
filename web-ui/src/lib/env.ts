import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { REPO_ROOT } from "./paths";

let cachedDotEnv: Record<string, string> | null = null;

function readRootDotEnv(): Record<string, string> {
  if (cachedDotEnv) return cachedDotEnv;
  const result: Record<string, string> = {};
  const envPath = path.join(REPO_ROOT, ".env");
  if (existsSync(envPath)) {
    try {
      const raw = readFileSync(envPath, "utf8");
      for (const line of raw.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith("#")) continue;
        const eq = trimmed.indexOf("=");
        if (eq === -1) continue;
        const k = trimmed.slice(0, eq).trim();
        const v = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
        result[k] = v;
      }
    } catch {
      // ignore
    }
  }
  cachedDotEnv = result;
  return result;
}

export function getEnvVar(keys: string[], fallback = ""): string {
  for (const key of keys) {
    const val = process.env[key];
    if (val && val.trim()) return val.trim();
  }
  const dotEnv = readRootDotEnv();
  for (const key of keys) {
    const val = dotEnv[key];
    if (val && val.trim()) return val.trim();
  }
  return fallback;
}

export function getAntigravityConfig() {
  const rawBase = getEnvVar(
    ["ANTIGRAVITY_API_BASE_URL", "ANTIGRAVITY_BASE_URL", "ANTIGRAVITY_API_URL", "OPENAI_BASE_URL"],
    "https://api.antigravity.ai",
  );
  // Normalize so we never double-append /v1
  const baseUrl = rawBase.replace(/\/+$/, "").replace(/\/v1(\/models|\/chat\/completions)?$/, "");
  const apiKey = getEnvVar(["ANTIGRAVITY_API_KEY", "OPENAI_API_KEY", "GEMINI_API_KEY"], "");
  const defaultModel = getEnvVar(["REELCRAFT_MODEL", "ANTIGRAVITY_MODEL"], "gemini-4-hydrogen");
  return { baseUrl, apiKey, defaultModel };
}
