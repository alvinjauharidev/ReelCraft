#!/usr/bin/env bash
# ============================================================================
#  ReelCraft — One-Command Startup
#  1. Loads .env & enforces AI_VIDEO_EDITOR_ALLOW_RENDER=1
#  2. Sources engine/hf-env.sh (RAM-safe workers/heap for VPS & Docker)
#  3. Runs scripts/detect-antigravity.mjs (auto-detect model & Hemat Token mode)
#  4. Starts AIVE Timeline/SSE Engine (:4317)
#  5. Starts Next.js Web UI (:3000)
# ============================================================================
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

if [ -f .env ]; then
  set -a
  # shellcheck disable=SC1091
  source .env
  set +a
fi

export AI_VIDEO_EDITOR_ALLOW_RENDER=1
export AI_VIDEO_EDITOR_PORT="${AI_VIDEO_EDITOR_PORT:-4317}"
export AI_VIDEO_EDITOR_HOST="${AI_VIDEO_EDITOR_HOST:-0.0.0.0}"
export AI_VIDEO_EDITOR_STATE="${AI_VIDEO_EDITOR_STATE:-$ROOT_DIR/engine/editor/.state}"
export AIVE_ENGINE_URL="${AIVE_ENGINE_URL:-http://127.0.0.1:${AI_VIDEO_EDITOR_PORT}}"
export REELCRAFT_ROOT="$ROOT_DIR"

# Load RAM-safe HyperFrames / FFmpeg / Whisper settings
# shellcheck disable=SC1091
source "$ROOT_DIR/engine/hf-env.sh"

echo "== ReelCraft // Antigravity Model Detection =="
node "$ROOT_DIR/scripts/detect-antigravity.mjs" | node -e '
  const d = JSON.parse(require("fs").readFileSync(0, "utf8"));
  console.log(`  Model      : ${d.detection.displayName} (${d.detection.vendor})`);
  console.log(`  Mode       : ${d.pipelinePolicy.mode} (videoInput=${d.detection.supportsVideoInput})`);
  console.log(`  Antigravity: connected=${d.antigravity.connected}, mcp=${d.antigravity.mcpConfigured}`);
'

mkdir -p "$ROOT_DIR/shared-media/uploads" "$ROOT_DIR/shared-media/processed" \
         "$ROOT_DIR/shared-media/assets" "$ROOT_DIR/shared-media/renders" \
         "$ROOT_DIR/.aive" "$AI_VIDEO_EDITOR_STATE"

echo "== ReelCraft // Starting AIVE Engine on :${AI_VIDEO_EDITOR_PORT} =="
node "$ROOT_DIR/engine/editor/src/server.mjs" &
ENGINE_PID=$!

cleanup() {
  echo ""
  echo "== ReelCraft // Shutting down =="
  kill "$ENGINE_PID" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

# Wait briefly for :4317 health
for _ in $(seq 1 20); do
  if curl -fsS "http://127.0.0.1:${AI_VIDEO_EDITOR_PORT}/health" >/dev/null 2>&1; then
    break
  fi
  sleep 0.25
done

echo "== ReelCraft // Starting Web UI on http://localhost:3000 =="
cd "$ROOT_DIR/web-ui"
if [ "${1:-}" = "--prod" ] || [ -d ".next/server" ]; then
  exec npm run start -- -H 0.0.0.0 -p 3000
else
  exec npm run dev -- -H 0.0.0.0 -p 3000
fi
