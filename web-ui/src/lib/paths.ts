import { existsSync } from "node:fs";
import path from "node:path";

function resolveRepoRoot(): string {
  if (
    process.env.REELCRAFT_ROOT &&
    (existsSync(path.join(process.env.REELCRAFT_ROOT, "playbook")) ||
      existsSync(path.join(process.env.REELCRAFT_ROOT, "playbooks")))
  ) {
    return path.resolve(process.env.REELCRAFT_ROOT);
  }
  const cwd = process.cwd();
  if (existsSync(path.join(cwd, "playbook")) || existsSync(path.join(cwd, "playbooks"))) return cwd;
  const parent = path.resolve(cwd, "..");
  if (existsSync(path.join(parent, "playbook")) || existsSync(path.join(parent, "playbooks"))) return parent;
  return parent;
}

export const REPO_ROOT = resolveRepoRoot();
export const SHARED_MEDIA_DIR = path.join(REPO_ROOT, "shared-media");
export const PLAYBOOKS_DIR = existsSync(path.join(REPO_ROOT, "playbook"))
  ? path.join(REPO_ROOT, "playbook")
  : path.join(REPO_ROOT, "playbooks");
export const AIVE_DIR = path.join(REPO_ROOT, ".aive");
export const ENGINE_URL = process.env.AIVE_ENGINE_URL ?? "http://127.0.0.1:4317";

export function resolvePythonBin(): string {
  const venvPy = path.join(REPO_ROOT, ".venv", "bin", "python");
  if (existsSync(venvPy)) return venvPy;
  return "python3";
}

export function toRepoRelative(absPath: string): string {
  return path.relative(REPO_ROOT, absPath).split(path.sep).join("/");
}

export function safeId(raw: string, fallback = "job"): string {
  const cleaned = raw.replace(/[^A-Za-z0-9._-]/g, "-").replace(/^\.+/, "").slice(0, 64);
  return cleaned || fallback;
}
