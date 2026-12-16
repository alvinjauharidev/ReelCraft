FROM node:22-bookworm-slim

ENV DEBIAN_FRONTEND=noninteractive \
    AI_VIDEO_EDITOR_ALLOW_RENDER=1 \
    AI_VIDEO_EDITOR_PORT=4317 \
    AI_VIDEO_EDITOR_HOST=0.0.0.0 \
    REELCRAFT_ROOT=/app \
    WHISPER_MODEL=base \
    WHISPER_COMPUTE_TYPE=int8 \
    WHISPER_DEVICE=cpu \
    WHISPER_MODEL_DIR=/app/.cache/whisper

# System dependencies: Python 3.11+, FFmpeg, and Headless Chromium shared libraries
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 python3-venv python3-pip ffmpeg curl ca-certificates unzip \
    libnss3 libnspr4 libatk1.0-0 libatk-bridge2.0-0 libcups2 libdrm2 \
    libxkbcommon0 libatspi2.0-0 libxcomposite1 libxdamage1 libxfixes3 \
    libxrandr2 libgbm1 libpango-1.0-0 libcairo2 libasound2 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# HyperFrames CLI + Headless Chromium (shared with Remotion)
RUN npm install -g hyperframes --no-fund --no-audit \
    && hyperframes browser ensure

# Python 0-token pipeline (.venv with auto-editor + faster-whisper + DeepFilterNet3 CPU)
RUN python3 -m venv /app/.venv \
    && /app/.venv/bin/pip install --no-cache-dir --upgrade pip \
    && /app/.venv/bin/pip install --no-cache-dir --extra-index-url https://download.pytorch.org/whl/cpu \
       auto-editor faster-whisper torch torchaudio deepfilternet soundfile "numpy<2.0" "scipy==1.14.1" "numba==0.60.0"

# Engine (AIVE + Remotion)
COPY engine/ /app/engine/
RUN cd /app/engine/remotion && npm install --no-fund --no-audit

# Web UI (Next.js)
COPY web-ui/package.json web-ui/package-lock.json* /app/web-ui/
RUN cd /app/web-ui && npm ci --no-fund --no-audit || npm install --no-fund --no-audit
COPY web-ui/ /app/web-ui/
RUN cd /app/web-ui && npm run build

# Pipeline, Playbooks, Scripts, Antigravity Config, Startup
COPY pipeline/ /app/pipeline/
COPY playbooks/ /app/playbooks/
COPY scripts/ /app/scripts/
COPY .antigravity/ /app/.antigravity/
COPY AGENTS.md start.sh .env /app/

RUN chmod +x /app/start.sh && mkdir -p /app/shared-media /app/.aive /app/.cache/whisper

EXPOSE 3000 4317

CMD ["bash", "/app/start.sh", "--prod"]
