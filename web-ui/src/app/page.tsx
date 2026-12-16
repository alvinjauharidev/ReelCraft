"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  buildPerCaptionRows,
  insertCaptionAt,
  mergeCaptionWithPrev,
  splitCaptionAt,
  updateCaptionTimestamp,
} from "@/lib/caption-editor";
import { RealtimeAudioPreviewEngine, type VocalEnhancerPreset } from "@/lib/audio-preview";

interface Playbook {
  id: string;
  filename: string;
  format: "json" | "md";
  name: string;
  description: string;
  accent: string;
  tags: string[];
  ratio: string;
  fps: number;
  cameraDefault: string;
  cameraPresets: string[];
  components: string[];
  motionRecipes: string[];
  transitionDefault: string;
  captionsStyle: string;
  gradePreset: string;
  relativePath: string;
}

interface StatusPayload {
  antigravity: {
    connected: boolean;
    conversationId?: string | null;
    mcpConfigured: boolean;
    rulesConfigured: boolean;
  };
  detection: {
    displayName: string;
    catalogId: string;
    vendor: string;
    supportsVideoInput: boolean;
    slot: string;
    source: string;
  } | null;
  pipelinePolicy: {
    mode: string;
    hematTokenLocked: boolean;
    reason: string;
  } | null;
  engine: {
    connected: boolean;
    url: string;
    sessions: number;
    ffmpeg: boolean;
    renderEnabled: boolean;
  };
}

interface PreprocessStatus {
  job: string;
  state: "running" | "done" | "error" | "stopped";
  stage: string;
  progress: number;
  message: string;
  stages: { probe: string; cut: string; transcribe: string };
  outputs: {
    cut?: string;
    transcript?: string;
    srt?: string;
    duration?: number;
    sourceDuration?: number;
    words?: number;
    language?: string;
    raw_audio_url?: string;
    clean_audio_url?: string;
    audio_denoised_url?: string;
    audio_enhanced_url?: string;
    recommended_intensity?: number;
    noise_db?: number;
    noise_category?: string;
    noise_label?: string;
    denoise_engine?: string;
  };
  transcriptPreview?: {
    duration: number;
    sourceDuration: number;
    removedSeconds: number;
    language: string;
    wordCount: number;
    segments: Array<{ id: number; start: number; end: number; text: string }>;
  } | null;
  error?: { message: string } | null;
}

interface UploadedAsset {
  name: string;
  path: string;
  url: string;
  size: number;
  mimeType: string;
}

interface TimelineClip {
  id: string;
  source: string;
  start: number;
  in: number;
  out: number;
  speed?: number;
  label?: string;
}

interface TimelineTrack {
  id: string;
  kind: "video" | "audio" | "overlay" | "caption";
  label?: string;
  clips: TimelineClip[];
}

interface SessionData {
  revision: number;
  updatedAt: string;
  project: {
    format: { ratio: string; width: number; height: number; fps: number };
    tracks: TimelineTrack[];
    captions?: { style?: string; cues?: Array<{ id: string; start: number; end: number; text: string }> };
    grade?: { preset?: string };
    history?: Array<{ index: number; tool: string; timestamp?: string }>;
  };
}

interface LogEntry {
  id: string;
  time: string;
  kind: "info" | "sse" | "success" | "error";
  text: string;
}

interface ModelOption {
  id: string;
  name: string;
  ownedBy?: string;
  source: "antigravity-api" | "catalog-fallback";
}

interface EditableWord {
  text: string;
  start: number;
  end: number;
  probability?: number;
}

interface EditableSegment {
  id: number;
  start: number;
  end: number;
  origStart: number;
  origEnd: number;
  text: string;
  words?: EditableWord[];
}

interface TextMotionSummary {
  source: string;
  model: string;
  eventCount: number;
  motionGraphicCount?: number;
  playbookFilesRead?: string[];
  configPath: string;
  assPath: string;
  style?: {
    font: string;
    fontSize: number;
    primaryColor: string;
    highlightColor: string;
    position: string;
  };
  events?: Array<{ id: string; text: string; start: number; end: number; motionEffect: string }>;
  motionGraphics?: Array<{ id: string; type: string; start: number; end: number; label?: string }>;
}

interface TextMotionPresetOption {
  id: string;
  name: string;
  motionEffect: string;
  font: string;
  fontSize: number;
  primaryColor: string;
  highlightColor: string;
  accent: string;
  safeZoneY: string;
  description: string;
}

function nowTime() {
  return new Date().toLocaleTimeString([], { hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export default function ReelCraftPage() {
  const [status, setStatus] = useState<StatusPayload | null>(null);
  const [playbooks, setPlaybooks] = useState<Playbook[]>([]);
  const [selectedPlaybook, setSelectedPlaybook] = useState<string>("");
  const [textMotionPresets, setTextMotionPresets] = useState<TextMotionPresetOption[]>([]);
  const [selectedTextPreset, setSelectedTextPreset] = useState<string>("modern-bold");
  const [motionGraphicStyles, setMotionGraphicStyles] = useState<Array<{ id: "smooth-split" | "locked-split"; name: string; description: string }>>([
    {
      id: "smooth-split",
      name: "Smooth Split",
      description: "Panel Split-Demo dinamis (43.75% atas) dengan transisi ease_in_out_cubic & face-anchored camera zoom.",
    },
    {
      id: "locked-split",
      name: "Locked Split",
      description: "Locked 50:50 Dark Tech Split-Screen (y = 960), obsidian blueprint + ambient glow, & static talking-head.",
    },
  ]);
  const [selectedMotionGraphicStyle, setSelectedMotionGraphicStyle] = useState<"smooth-split" | "locked-split">("smooth-split");
  const [editingMode, setEditingMode] = useState<"dual_video" | "talking_head">("dual_video");
  const [textStyle, setTextStyle] = useState<"minimalist" | "glassmorphism">("minimalist");
  const [motionTheme, setMotionTheme] = useState<"light" | "dark">("light");
  const [enableSfx, setEnableSfx] = useState<boolean>(false);
  const [loadingPlaybooks, setLoadingPlaybooks] = useState(false);

  // Audio Panel 1: AI Noise Remover (Pre-denoise + Real-time Wet/Dry)
  const [denoiseEnabled, setDenoiseEnabled] = useState<boolean>(true);
  const [denoiseIntensity, setDenoiseIntensity] = useState<number>(70);
  const [recommendedIntensity, setRecommendedIntensity] = useState<number>(70);
  const [noiseLabel, setNoiseLabel] = useState<string>("");
  const [noiseDb, setNoiseDb] = useState<number | null>(null);
  const [audioPreviewReady, setAudioPreviewReady] = useState<boolean>(false);
  const audioEngineRef = useRef<RealtimeAudioPreviewEngine | null>(null);

  // Audio Panel 2: Vocal Enhancer (Studio EQ)
  const [previewAudioMode, setPreviewAudioMode] = useState<"clean" | "original">("clean");
  const [vocalEnhancerEnabled, setVocalEnhancerEnabled] = useState<boolean>(false);
  const [vocalEnhancerPreset, setVocalEnhancerPreset] = useState<VocalEnhancerPreset>("studio-clarity");
  const [vocalEnhancerIntensity, setVocalEnhancerIntensity] = useState<number>(70);

  // Step 1: Upload & Preprocess
  const [enableStabilizer, setEnableStabilizer] = useState<boolean>(false);
  const [stabilizerSmoothness, setStabilizerSmoothness] = useState<number>(50);
  const [jobId, setJobId] = useState<string>("");
  const [uploadedName, setUploadedName] = useState<string>("");
  const [isDraggingVideo, setIsDraggingVideo] = useState(false);
  const [prep, setPrep] = useState<PreprocessStatus | null>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);

  // Real-time Antigravity Model Selector
  const [models, setModels] = useState<ModelOption[]>([]);
  const [selectedModel, setSelectedModel] = useState<string>("");
  const [loadingModels, setLoadingModels] = useState(false);
  const [modelsLive, setModelsLive] = useState(false);

  // Step 1.5: Interactive Caption Editor (Batch Edit ala CapCut)
  const [transcriptSegments, setTranscriptSegments] = useState<EditableSegment[]>([]);
  const [transcriptDuration, setTranscriptDuration] = useState<number>(60);
  const [deletedRanges, setDeletedRanges] = useState<Array<{ start: number; end: number }>>([]);
  const [transcriptConfirmed, setTranscriptConfirmed] = useState(false);
  const [syncingTranscript, setSyncingTranscript] = useState(false);
  const [editedMediaUrl, setEditedMediaUrl] = useState<string | null>(null);
  const previewVideoRef = useRef<HTMLVideoElement>(null);
  const [previewCurrentTime, setPreviewCurrentTime] = useState<number>(0);
  const [isPreviewPlaying, setIsPreviewPlaying] = useState<boolean>(false);

  useEffect(() => {
    if (!isPreviewPlaying) return;
    let rafId = 0;
    const tick = () => {
      const vid = previewVideoRef.current;
      if (vid) setPreviewCurrentTime(vid.currentTime);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPreviewPlaying]);

  const activeCaptionIndex = useMemo(
    () => transcriptSegments.findIndex((seg) => previewCurrentTime >= seg.start && previewCurrentTime <= seg.end),
    [transcriptSegments, previewCurrentTime],
  );
  const activeCaption = activeCaptionIndex >= 0 ? transcriptSegments[activeCaptionIndex] : null;

  const handleSeekToCaption = useCallback((startTime: number) => {
    const t = Math.max(0, Number(startTime) || 0);
    setPreviewCurrentTime(t);
    const vid = previewVideoRef.current;
    if (vid) {
      vid.currentTime = t;
    }
  }, []);

  // Step 3: Execution, SSE Logs, Timeline, Render
  const [sessionId, setSessionId] = useState<string>("");
  const [sessionData, setSessionData] = useState<SessionData | null>(null);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [generating, setGenerating] = useState(false);
  const [generatingTextMotion, setGeneratingTextMotion] = useState(false);
  const [generatingMode, setGeneratingMode] = useState<"text_only" | "full_motion" | null>(null);
  const [textMotionSummary, setTextMotionSummary] = useState<TextMotionSummary | null>(null);
  const [rendering, setRendering] = useState(false);
  const [renderResult, setRenderResult] = useState<{ output: string; downloadUrl: string; duration: number | null } | null>(null);
  const [toast, setToast] = useState<{ message: string; command?: string } | null>(null);

  const pushLog = useCallback((kind: LogEntry["kind"], text: string) => {
    setLogs((prev) => [...prev.slice(-80), { id: `${Date.now()}-${Math.random()}`, time: nowTime(), kind, text }]);
  }, []);

  const showToast = useCallback((message: string, command?: string) => {
    setToast({ message, command });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 6500);
    return () => clearTimeout(t);
  }, [toast]);

  // Initial load: Status & Playbooks
  const refreshStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/status", { cache: "no-store" });
      if (res.ok) setStatus(await res.json());
    } catch {
      // ignore
    }
  }, []);

  const refreshPlaybooks = useCallback(async () => {
    setLoadingPlaybooks(true);
    try {
      const res = await fetch("/api/playbooks", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        const list: Playbook[] = data.playbooks ?? [];
        const presets: TextMotionPresetOption[] = data.textMotionPresets ?? [];
        setPlaybooks(list);
        setTextMotionPresets(presets);
        if (Array.isArray(data.motionGraphicStyles) && data.motionGraphicStyles.length > 0) {
          setMotionGraphicStyles(data.motionGraphicStyles);
        }
        setSelectedPlaybook((prev) => (prev && list.some((p) => p.id === prev) ? prev : list[0]?.id ?? ""));
        setSelectedTextPreset((prev) => (prev && presets.some((p) => p.id === prev) ? prev : presets[0]?.id ?? "smooth-pop"));
      }
    } finally {
      setLoadingPlaybooks(false);
    }
  }, []);

  const refreshModels = useCallback(async () => {
    setLoadingModels(true);
    try {
      const res = await fetch("/api/models", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        const list: ModelOption[] = data.models ?? [];
        setModels(list);
        setModelsLive(Boolean(data.live));
        setSelectedModel((prev) => {
          if (prev && list.some((m) => m.id === prev)) return prev;
          return data.defaultModel && list.some((m) => m.id === data.defaultModel)
            ? data.defaultModel
            : list[0]?.id ?? "";
        });
      }
    } finally {
      setLoadingModels(false);
    }
  }, []);

  useEffect(() => {
    const boot = setTimeout(() => {
      void refreshStatus();
      void refreshPlaybooks();
      void refreshModels();
    }, 0);
    const interval = setInterval(() => void refreshStatus(), 10000);
    return () => {
      clearTimeout(boot);
      clearInterval(interval);
    };
  }, [refreshStatus, refreshPlaybooks, refreshModels]);

  // Real-time Web Audio API parameter updates (Denoise Wet/Dry + Vocal Enhancer Dry/Wet Mix)
  useEffect(() => {
    audioEngineRef.current?.updateParams({
      previewMode: previewAudioMode,
      denoiseEnabled,
      denoiseIntensity,
      vocalEnhancerEnabled,
      vocalEnhancerPreset,
      vocalEnhancerIntensity,
    });
  }, [previewAudioMode, denoiseEnabled, denoiseIntensity, vocalEnhancerEnabled, vocalEnhancerPreset, vocalEnhancerIntensity]);

  useEffect(() => {
    const vid = previewVideoRef.current;
    if (!vid) return;
    const shouldMute = previewAudioMode === "clean" && (audioPreviewReady || Boolean(prep?.outputs?.audio_denoised_url || prep?.outputs?.clean_audio_url));
    vid.muted = shouldMute;
    vid.volume = shouldMute ? 0 : 1;
  }, [previewAudioMode, audioPreviewReady, prep?.outputs?.audio_denoised_url, prep?.outputs?.clean_audio_url]);

  useEffect(() => {
    return () => {
      audioEngineRef.current?.dispose();
      audioEngineRef.current = null;
    };
  }, []);

  const loadTranscript = useCallback(async (targetJob: string) => {
    if (!targetJob) return;
    try {
      const res = await fetch(`/api/transcript?job=${encodeURIComponent(targetJob)}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      const rows = buildPerCaptionRows(data.transcript ?? {});
      setTranscriptDuration(Number(data.transcript?.duration || 60));
      setTranscriptSegments(rows);
      setDeletedRanges([]);
      setTranscriptConfirmed(false);
    } catch {
      // ignore
    }
  }, []);

  // Poll preprocessing progress while running
  useEffect(() => {
    if (!jobId || prep?.state === "done" || prep?.state === "error" || prep?.state === "stopped") return;
    let active = true;
    const poll = async () => {
      try {
        const res = await fetch(`/api/preprocess?job=${encodeURIComponent(jobId)}`, { cache: "no-store" });
        if (!res.ok || !active) return;
        const data: PreprocessStatus = await res.json();
        setPrep(data);
        if (data.state === "done") {
          pushLog("success", `0-token pipeline done: ${data.outputs?.duration ?? "?"}s (${data.outputs?.words ?? 0} words)`);
          void loadTranscript(jobId);

          const rawUrl = data.outputs?.audio_denoised_url ?? data.outputs?.raw_audio_url;
          const cleanUrl = data.outputs?.audio_enhanced_url ?? data.outputs?.clean_audio_url;
          const recInt = Number(data.outputs?.recommended_intensity ?? 70);
          const nLabel = String(data.outputs?.noise_label ?? "");
          const nDb = typeof data.outputs?.noise_db === "number" ? data.outputs.noise_db : null;
          setRecommendedIntensity(recInt);
          setDenoiseIntensity(recInt);
          setDenoiseEnabled(true);
          setNoiseLabel(nLabel);
          setNoiseDb(nDb);
          if (nLabel) {
            pushLog("info", `AI Noise Remover: Terdeteksi ${nLabel} (${nDb ?? "?"} dB) • Rekomendasi ${recInt}%`);
          }
          if (rawUrl && cleanUrl) {
            if (!audioEngineRef.current) {
              audioEngineRef.current = new RealtimeAudioPreviewEngine();
            }
            void audioEngineRef.current.loadTracks(rawUrl, cleanUrl).then((ok) => {
              if (ok && active) {
                setAudioPreviewReady(true);
                audioEngineRef.current?.updateParams({
                  previewMode: previewAudioMode,
                  denoiseEnabled: true,
                  denoiseIntensity: recInt,
                  vocalEnhancerEnabled,
                  vocalEnhancerPreset,
                  vocalEnhancerIntensity,
                });
              }
            });
          }
        } else if (data.state === "error") {
          pushLog("error", `Preprocess error: ${data.error?.message ?? data.message}`);
        } else if (data.state === "stopped") {
          pushLog("error", "Stopped by User");
        }
      } catch {
        // retry
      }
    };
    void poll();
    const timer = setInterval(poll, 700);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [jobId, prep?.state, pushLog, loadTranscript]);

  // Fetch session timeline JSON
  const fetchSession = useCallback(async (sid: string) => {
    if (!sid) return;
    try {
      const res = await fetch(`/api/session?id=${encodeURIComponent(sid)}`, { cache: "no-store" });
      if (res.ok) {
        setSessionData(await res.json());
      }
    } catch {
      // ignore
    }
  }, []);

  // SSE stream proxy (/api/stream -> localhost:4317)
  useEffect(() => {
    if (!sessionId) return;
    const es = new EventSource(`/api/stream?session=${encodeURIComponent(sessionId)}`);
    es.addEventListener("open", (ev) => {
      const msg = (ev as MessageEvent).data;
      pushLog("sse", `SSE connected to :4317 (${msg ?? sessionId})`);
      void fetchSession(sessionId);
    });
    es.addEventListener("revision", (ev) => {
      try {
        const payload = JSON.parse((ev as MessageEvent).data);
        pushLog("sse", `Timeline updated → revision r${payload.revision}`);
      } catch {
        pushLog("sse", "Timeline revision updated");
      }
      void fetchSession(sessionId);
    });
    es.addEventListener("error", () => {
      pushLog("info", "SSE stream waiting for AIVE Engine (:4317)…");
    });
    return () => es.close();
  }, [sessionId, fetchSession, pushLog]);

  // Upload handlers
  async function handleVideoUpload(file: File) {
    setUploadedName(file.name);
    setRenderResult(null);
    setEditedMediaUrl(null);
    setTranscriptSegments([]);
    setDeletedRanges([]);
    setTranscriptConfirmed(false);
    setTextMotionSummary(null);
    setPrep(null);
    pushLog("info", `Uploading ${file.name} (${(file.size / 1024 / 1024).toFixed(1)} MB)…`);
    const fd = new FormData();
    fd.append("file", file);
    fd.append("enableStabilizer", String(enableStabilizer));
    fd.append("stabilizerSmoothness", String(stabilizerSmoothness));
    if (enableStabilizer) {
      pushLog("info", `Smooth Video Stabilizer aktif (Smoothness ${stabilizerSmoothness}%) — akan dijalankan sebelum Auto-Cut.`);
    }
    const res = await fetch("/api/preprocess", { method: "POST", body: fd });
    const data = await res.json();
    if (!res.ok) {
      pushLog("error", data.error ?? "Upload failed");
      return;
    }
    setJobId(data.jobId);
    setSessionId(data.jobId);
    pushLog("info", `Job ${data.jobId} queued → auto-editor + faster-whisper`);
  }

  async function handleUseSample() {
    setUploadedName("dummy-12s.mp4");
    setRenderResult(null);
    setEditedMediaUrl(null);
    setTranscriptSegments([]);
    setDeletedRanges([]);
    setTranscriptConfirmed(false);
    setTextMotionSummary(null);
    setPrep(null);
    pushLog("info", "Loading sample video (12s) into 0-token pipeline…");
    const res = await fetch("/api/preprocess", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sample: true, enableStabilizer, stabilizerSmoothness }),
    });
    const data = await res.json();
    if (!res.ok) {
      pushLog("error", data.error ?? "Sample failed");
      return;
    }
    setJobId(data.jobId);
    setSessionId(data.jobId);
    pushLog("info", `Job ${data.jobId} started`);
  }

  function handleEditSegmentText(index: number, newText: string) {
    setTranscriptConfirmed(false);
    setTranscriptSegments((prev) =>
      prev.map((seg, idx) => {
        if (idx !== index) return seg;
        const tokens = newText.trim().split(/\s+/).filter(Boolean);
        const oldWords = seg.words ?? [];
        let updatedWords: EditableWord[] = [];
        if (tokens.length === oldWords.length && oldWords.length > 0) {
          updatedWords = oldWords.map((w, wIdx) => ({ ...w, text: tokens[wIdx] }));
        } else if (tokens.length > 0) {
          const span = Math.max(0.1, seg.end - seg.start);
          const step = span / tokens.length;
          updatedWords = tokens.map((tok, wIdx) => ({
            text: tok,
            start: Number((seg.start + wIdx * step).toFixed(3)),
            end: Number((seg.start + (wIdx + 1) * step).toFixed(3)),
          }));
        }
        return { ...seg, text: newText, words: updatedWords };
      }),
    );
  }

  function handleTimestampChange(index: number, field: "start" | "end", rawStr: string) {
    const val = Number(rawStr);
    if (!Number.isFinite(val)) return;
    setTranscriptConfirmed(false);
    setTranscriptSegments((prev) => updateCaptionTimestamp(prev, index, field, val));
  }

  function handleSplitSegment(index: number, cursorPos?: number | null) {
    setTranscriptConfirmed(false);
    setTranscriptSegments((prev) => splitCaptionAt(prev, index, cursorPos));
    pushLog("info", `Caption #${index + 1} dipecah menjadi 2 baris dengan pembagian timestamp otomatis.`);
  }

  function handleMergeSegment(index: number) {
    setTranscriptConfirmed(false);
    setTranscriptSegments((prev) => mergeCaptionWithPrev(prev, index));
    pushLog("info", `Caption #${index + 1} digabung ke baris sebelumnya.`);
  }

  function handleInsertSegment(insertIndex: number) {
    setTranscriptConfirmed(false);
    setTranscriptSegments((prev) => insertCaptionAt(prev, insertIndex, transcriptDuration));
    pushLog(
      "info",
      insertIndex >= transcriptSegments.length
        ? "Caption baru ditambahkan di akhir daftar."
        : `Caption baru disisipkan di posisi #${insertIndex + 1}; timestamp berikutnya digeser otomatis.`,
    );
  }

  function handleDeleteSegment(index: number) {
    const target = transcriptSegments[index];
    if (!target) return;
    const removedDur = Math.max(0, target.end - target.start);
    setTranscriptConfirmed(false);
    setDeletedRanges((prev) => [...prev, { start: target.origStart, end: target.origEnd }]);
    setTranscriptSegments((prev) =>
      prev
        .filter((_, idx) => idx !== index)
        .map((seg, idx) => {
          if (idx < index) return seg;
          const shiftedStart = Number(Math.max(0, seg.start - removedDur).toFixed(3));
          const shiftedEnd = Number(Math.max(shiftedStart + 0.05, seg.end - removedDur).toFixed(3));
          const shiftedWords = (seg.words ?? []).map((w) => ({
            ...w,
            start: Number(Math.max(0, w.start - removedDur).toFixed(3)),
            end: Number(Math.max(0, w.end - removedDur).toFixed(3)),
          }));
          return { ...seg, start: shiftedStart, end: shiftedEnd, words: shiftedWords };
        }),
    );
    pushLog(
      "info",
      `Segmen #${index + 1} (${target.start.toFixed(2)}s–${target.end.toFixed(2)}s) dihapus; timestamp berikutnya digeser -${removedDur.toFixed(2)}s`,
    );
  }

  async function handleSyncVideoCut() {
    if (!jobId) return;
    setSyncingTranscript(true);
    pushLog("info", `Menyimpan revisi transkrip & memotong ${deletedRanges.length} segmen video…`);
    try {
      const res = await fetch("/api/transcript", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobId,
          segments: transcriptSegments,
          deletedRanges,
        }),
      });
      const data = await res.json();
      if (res.status === 499 || data.error === "stopped_by_user") {
        pushLog("error", "Stopped by User");
        return;
      }
      if (!res.ok) {
        pushLog("error", data.error ?? "Gagal menyinkronkan transkrip");
        return;
      }
      const segs = Array.isArray(data.transcript?.segments) ? data.transcript.segments : [];
      setTranscriptSegments(
        segs.map((s: { id: number; start: number; end: number; text: string; words?: EditableWord[] }) => ({
          ...s,
          origStart: s.start,
          origEnd: s.end,
        })),
      );
      setDeletedRanges([]);
      if (data.mediaUrl) setEditedMediaUrl(data.mediaUrl);
      pushLog("success", `Video & transkrip tersinkronisasi (${data.transcript?.duration ?? "?"}s)`);
    } finally {
      setSyncingTranscript(false);
    }
  }

  async function handleResetTranscript() {
    if (!jobId) return;
    const res = await fetch("/api/transcript", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jobId, reset: true }),
    });
    if (res.ok) {
      await loadTranscript(jobId);
      setEditedMediaUrl(null);
      pushLog("info", "Transkrip dikembalikan ke hasil Whisper awal.");
    }
  }

  async function handleGenerateEdit() {
    setGenerating(true);
    const sid = sessionId || jobId || `rc-${Date.now().toString(36)}`;
    setSessionId(sid);
    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobId: jobId || sid,
          sessionId: sid,
          playbookId: selectedPlaybook,
          textMotionPreset: selectedTextPreset,
          theme: motionTheme,
          model: selectedModel || undefined,
          cutVideoPath: prep?.outputs?.cut ?? `shared-media/processed/${jobId || sid}/cut.mp4`,
          transcriptPath: prep?.outputs?.transcript ?? `shared-media/processed/${jobId || sid}/transcript.json`,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        pushLog("error", data.error ?? "Failed to write ACTIVE_TASK.json");
        return;
      }
      const cmd: string = data.clipboardCommand;
      try {
        await navigator.clipboard.writeText(cmd);
        showToast("ACTIVE_TASK.json siap & perintah eksekusi disalin ke clipboard!", cmd);
      } catch {
        showToast("ACTIVE_TASK.json siap. Salin perintah di bawah ke Antigravity:", cmd);
      }
      pushLog("success", `Wrote ${data.taskPath} (session: ${sid}, playbook: ${selectedPlaybook})`);
      if (data.engineSessionReady) {
        pushLog("sse", `Initialized AIVE session '${sid}' on :4317`);
        void fetchSession(sid);
      }
    } finally {
      setGenerating(false);
    }
  }

  async function handleGenerateTextMotion(mode: "text_only" | "full_motion" = "full_motion") {
    const targetJob = jobId || sessionId;
    if (!targetJob) {
      pushLog("error", "Upload dan proses video di Step 1 terlebih dahulu.");
      return;
    }
    if (!transcriptConfirmed) {
      pushLog("error", "Centang konfirmasi transkrip terlebih dahulu sebelum Generate Motion.");
      return;
    }
    const sid = sessionId || targetJob;
    setSessionId(sid);
    setGeneratingTextMotion(true);
    setGeneratingMode(mode);
    setTextMotionSummary(null);
    pushLog(
      "info",
      mode === "text_only"
        ? `Generating Text Motion Only (${selectedModel || "default"}) sesuai style guideline…`
        : `Auto-prompting Antigravity (${selectedModel || "default"}) dengan transkrip revisi + semua playbook/…`,
    );
    try {
      const res = await fetch("/api/generate-motion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobId: targetJob,
          sessionId: sid,
          mode,
          playbookId: selectedPlaybook,
          textMotionPreset: selectedTextPreset,
          motionGraphicStyle: selectedMotionGraphicStyle,
          editingMode,
          textStyle,
          theme: motionTheme,
          enable_sfx: mode === "full_motion" && enableSfx,
          denoise_enabled: denoiseEnabled,
          denoise_intensity: denoiseIntensity,
          vocal_enhancer_enabled: vocalEnhancerEnabled,
          vocal_enhancer_preset: vocalEnhancerPreset,
          vocal_enhancer_intensity: vocalEnhancerIntensity,
          vocalMixPercent: vocalEnhancerEnabled ? vocalEnhancerIntensity : 0,
          model: selectedModel || undefined,
          transcriptConfirmed: true,
          captions: transcriptSegments.map((s) => ({ id: s.id, start: s.start, end: s.end, text: s.text, words: s.words })),
          segments: transcriptSegments,
          deletedRanges,
          stream: true,
        }),
      });

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let data: any = null;
      const ctype = res.headers.get("content-type") ?? "";
      if (ctype.includes("application/x-ndjson") && res.body) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buf = "";
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          const lines = buf.split("\n");
          buf = lines.pop() ?? "";
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed) continue;
            try {
              const evt = JSON.parse(trimmed);
              if (evt.type === "log") {
                const lvl = evt.level === "success" ? "success" : evt.level === "warn" ? "info" : "info";
                pushLog(lvl, evt.message);
              } else if (evt.type === "result") {
                data = evt.data;
              } else if (evt.type === "error") {
                if (evt.status === 499 || evt.error === "stopped_by_user") {
                  pushLog("error", "Stopped by User");
                  return;
                }
                pushLog("error", `Generate Motion failed: ${evt.message ?? evt.error ?? "Unknown error"}`);
                showToast(`Generate Motion gagal: ${evt.message ?? evt.error ?? "cek log"}`);
                return;
              }
            } catch {
              // ignore malformed chunk
            }
          }
        }
      } else {
        data = await res.json();
      }

      if (res.status === 499 || data?.error === "stopped_by_user") {
        pushLog("error", "Stopped by User");
        return;
      }
      if (!res.ok || !data) {
        pushLog("error", `Generate Motion failed: ${data?.message ?? data?.error ?? "Unknown error"}`);
        showToast(`Generate Motion gagal: ${data?.message ?? data?.error ?? "cek log"}`);
        return;
      }
      setDeletedRanges([]);
      if (data.mediaUrl) setEditedMediaUrl(data.mediaUrl);
      setTextMotionSummary({
        source: data.source,
        model: data.model,
        eventCount: data.textEventCount ?? 0,
        motionGraphicCount: data.motionGraphicCount ?? 0,
        playbookFilesRead: data.playbookFilesRead ?? [],
        configPath: data.scenarioPath,
        assPath: data.assPath,
        style: data.scenario?.textMotion?.style,
        events: data.scenario?.textMotion?.events?.slice(0, 8),
        motionGraphics: data.scenario?.motionGraphics?.slice(0, 8),
      });
      if (data.output && data.downloadUrl) {
        setRenderResult({ output: data.output, downloadUrl: data.downloadUrl, duration: data.duration ?? null });
      }
      const resLabel =
        data.videoMeta ? ` [${data.videoMeta.width}x${data.videoMeta.height} ${data.videoMeta.ratio}]` : "";
      pushLog(
        "success",
        mode === "text_only"
          ? `Text Motion Only rendered${resLabel} (${data.textEventCount} teks via ${data.source}) → ${data.output}`
          : `Full Video rendered${resLabel} (${data.textEventCount} teks, ${data.motionGraphicCount} motion graphic via ${data.source}) → ${data.output}`,
      );
      showToast(
        mode === "text_only"
          ? `Text Motion Only selesai (${data.textEventCount} animasi teks)`
          : `Full Video selesai (${data.textEventCount} teks + ${data.motionGraphicCount} motion graphic)`,
      );
      void fetchSession(sid);
    } finally {
      setGeneratingTextMotion(false);
      setGeneratingMode(null);
    }
  }

  async function handleStopProcess() {
    const targetJob = jobId || sessionId;
    if (!targetJob) return;
    pushLog("info", `Menghentikan proses untuk job '${targetJob}'…`);
    try {
      const res = await fetch(`/api/jobs/${encodeURIComponent(targetJob)}/stop`, {
        method: "POST",
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setGenerating(false);
        setGeneratingTextMotion(false);
        setRendering(false);
        setPrep((prev) =>
          prev && prev.state === "running"
            ? { ...prev, state: "stopped", stage: "stopped", message: "Stopped by User" }
            : prev,
        );
        pushLog("error", "Stopped by User");
        showToast(
          `Stopped by User (${data.killedProcesses ?? 0} subprocess, ${data.cleanedFiles ?? 0} temp files cleaned)`,
        );
      } else {
        pushLog("error", data.error ?? "Gagal menghentikan proses");
      }
    } catch (err) {
      pushLog("error", err instanceof Error ? err.message : "Stop request failed");
    }
  }

  async function handleRender() {
    const targetSession = sessionId || jobId;
    if (!targetSession) return;
    setRendering(true);
    pushLog("info", `Rendering Final MP4 (video + auto-captions + audio mix ${vocalEnhancerEnabled ? `${vocalEnhancerIntensity}%` : "0%"})…`);
    try {
      const res = await fetch("/api/render", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: targetSession,
          jobId: jobId || targetSession,
          captions: transcriptSegments.map((s) => ({ id: s.id, start: s.start, end: s.end, text: s.text, words: s.words })),
          deletedRanges,
          textMotionPreset: selectedTextPreset,
          textStyle,
          theme: motionTheme,
          denoiseEnabled,
          denoiseIntensity,
          vocalEnhancerEnabled,
          vocalEnhancerPreset,
          vocalMixPercent: vocalEnhancerEnabled ? vocalEnhancerIntensity : 0,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        pushLog("error", `Render failed: ${data.message ?? data.error ?? "Unknown error"}`);
        showToast(`Render gagal: ${data.message ?? data.error ?? "cek log"}`);
        return;
      }
      setRenderResult({ output: data.output, downloadUrl: data.downloadUrl, duration: data.duration });
      pushLog("success", `Final MP4 rendered → ${data.output}`);
      showToast(`Render selesai: ${data.output}`);
    } finally {
      setRendering(false);
    }
  }

  const isProcessing = prep?.state === "running" || generating || generatingTextMotion || syncingTranscript || rendering;

  const activePlaybookObj = useMemo(
    () => playbooks.find((p) => p.id === selectedPlaybook) ?? null,
    [playbooks, selectedPlaybook],
  );

  const timelineDuration = useMemo(() => {
    const tracks = sessionData?.project?.tracks ?? [];
    let maxEnd = prep?.outputs?.duration ?? 10;
    for (const t of tracks) {
      for (const c of t.clips) {
        const end = c.start + (c.out - c.in) / (c.speed ?? 1);
        if (end > maxEnd) maxEnd = end;
      }
    }
    return Math.max(maxEnd, 1);
  }, [sessionData, prep]);

  const cutVideoUrl = editedMediaUrl
    ? editedMediaUrl
    : prep?.outputs?.cut
      ? `/api/media/${prep.outputs.cut.replace(/^shared-media\//, "")}`
      : null;

  return (
    <div className="min-h-screen bg-[#131314] text-[#e3e3e3]">
      {/* Header Status Bar */}
      <header className="sticky top-0 z-30 border-b border-[#3c4043]/60 bg-[#131314]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-6 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#8ab4f8]/15 text-[#8ab4f8]">
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <rect x="3" y="5" width="18" height="14" rx="2.5" />
                <path d="M10 9.5l5 2.5-5 2.5V9.5z" fill="currentColor" stroke="none" />
              </svg>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-medium tracking-tight text-[#e3e3e3]">ReelCraft</h1>
                <span className="rounded-full bg-[#282a2c] px-2 py-0.5 text-[11px] font-medium text-[#9aa0a6]">
                  AIVE + HyperFrames
                </span>
              </div>
              <p className="text-xs text-[#9aa0a6]">Automated video editing · 0-token pre-processing</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {/* Antigravity Connection */}
            <div className="flex items-center gap-2 rounded-full border border-[#3c4043]/70 bg-[#1e1f20] px-3 py-1.5">
              <span
                className={`h-2 w-2 rounded-full ${
                  status?.antigravity?.connected ? "bg-[#81c995]" : "bg-[#fdd663]"
                }`}
              />
              <span className="text-[#9aa0a6]">Antigravity</span>
              <span className="font-medium text-[#e3e3e3]">
                {status?.antigravity?.connected ? "Connected" : "Standby"}
              </span>
            </div>

            {/* Real-Time Antigravity Model Selector */}
            <div className="flex items-center gap-1.5 rounded-full border border-[#8ab4f8]/35 bg-[#8ab4f8]/10 px-2.5 py-1 text-[#8ab4f8]">
              <span
                title={modelsLive ? "Live from Antigravity /v1/models" : "Catalog fallback (API key not configured)"}
                className={`h-2 w-2 shrink-0 rounded-full ${modelsLive ? "bg-[#81c995]" : "bg-[#fdd663]"}`}
              />
              <select
                aria-label="Select AI Model"
                value={selectedModel}
                onChange={(e) => {
                  setSelectedModel(e.target.value);
                  pushLog("info", `Model AI dipilih: ${e.target.value}`);
                }}
                className="max-w-[190px] cursor-pointer bg-transparent pr-1 text-xs font-medium text-[#e3e3e3] focus:outline-none"
              >
                {models.length === 0 ? (
                  <option value="" className="bg-[#1e1f20] text-[#e3e3e3]">
                    {status?.detection?.displayName ?? "Detecting model…"}
                  </option>
                ) : (
                  models.map((m) => (
                    <option key={m.id} value={m.id} className="bg-[#1e1f20] text-[#e3e3e3]">
                      {m.name || m.id}
                    </option>
                  ))
                )}
              </select>
              <button
                type="button"
                onClick={() => void refreshModels()}
                disabled={loadingModels}
                title="Refresh models from Antigravity /v1/models"
                className="flex h-5 w-5 items-center justify-center rounded-full text-[#8ab4f8] transition hover:bg-[#8ab4f8]/20 disabled:opacity-50"
              >
                <svg
                  className={`h-3.5 w-3.5 ${loadingModels ? "animate-spin" : ""}`}
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M21 12a9 9 0 1 1-2.64-6.36" strokeLinecap="round" />
                  <path d="M21 3v6h-6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            </div>

            {/* Hemat Token Mode */}
            {status?.pipelinePolicy?.hematTokenLocked && (
              <div
                title={status.pipelinePolicy.reason}
                className="flex items-center gap-1.5 rounded-full border border-[#81c995]/30 bg-[#81c995]/10 px-3 py-1.5 text-[#81c995]"
              >
                <span className="font-medium">Hemat Token</span>
              </div>
            )}

            {/* Engine :4317 Status */}
            <div className="flex items-center gap-2 rounded-full border border-[#3c4043]/70 bg-[#1e1f20] px-3 py-1.5">
              <span
                className={`h-2 w-2 rounded-full ${
                  status?.engine?.connected ? "bg-[#81c995]" : "bg-[#f28b82]"
                }`}
              />
              <span className="text-[#9aa0a6]">Engine :4317</span>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-6 py-8">
        {/* Step 1: Upload & 0-Token Pipeline */}
        <section className="rounded-2xl border border-[#3c4043]/60 bg-[#1e1f20] p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-[11px] font-medium uppercase tracking-wider text-[#8ab4f8]">Step 1</span>
              <h2 className="text-lg font-medium text-[#e3e3e3]">Upload Raw Video</h2>
              <p className="text-sm text-[#9aa0a6]">
                Runs <code className="text-[#e3e3e3]">auto-editor</code> (silence cut) &amp;{" "}
                <code className="text-[#e3e3e3]">faster-whisper</code> (word timestamps) locally with 0 LLM tokens.
              </p>
            </div>
            <button
              type="button"
              onClick={handleUseSample}
              className="rounded-full border border-[#3c4043] bg-[#282a2c] px-4 py-1.5 text-xs font-medium text-[#e3e3e3] transition hover:border-[#8ab4f8]/60 hover:text-[#8ab4f8]"
            >
              Use sample video (12s)
            </button>
          </div>

          {/* Pre-Upload Option: Smooth Video Stabilizer */}
          <div className="mb-4 rounded-xl border border-[#3c4043]/70 bg-[#131314]/80 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-medium text-[#e3e3e3]">Smooth Video Stabilizer</h3>
                  <span className="rounded-full bg-[#282a2c] px-2 py-0.5 text-[10px] font-medium text-[#9aa0a6]">
                    Pre-Upload · 2-Pass libvidstab
                  </span>
                </div>
                <p className="text-[11px] text-[#9aa0a6]">
                  Aktifkan sebelum upload untuk meredam guncangan video handheld dengan adaptive auto-zoom (tanpa border hitam).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEnableStabilizer((prev) => !prev)}
                className={`rounded-full border px-4 py-1.5 text-xs font-semibold transition ${
                  enableStabilizer
                    ? "border-[#8ab4f8]/70 bg-[#8ab4f8]/20 text-[#8ab4f8]"
                    : "border-[#3c4043] bg-[#282a2c] text-[#9aa0a6] hover:text-[#e3e3e3]"
                }`}
              >
                {enableStabilizer ? "Stabilizer: ON" : "Stabilizer: OFF"}
              </button>
            </div>

            {enableStabilizer && (
              <div className="mt-3 space-y-1.5 border-t border-[#3c4043]/50 pt-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#9aa0a6]">Smoothness Level</span>
                  <span className="font-mono font-medium text-[#8ab4f8]">
                    {stabilizerSmoothness}% ·{" "}
                    {stabilizerSmoothness <= 30
                      ? "Light"
                      : stabilizerSmoothness <= 70
                        ? "Smooth Gimbal"
                        : "Ultra Cinema"}
                  </span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={100}
                  step={5}
                  value={stabilizerSmoothness}
                  onChange={(e) => setStabilizerSmoothness(Number(e.target.value))}
                  className="h-1.5 w-full cursor-pointer accent-[#8ab4f8]"
                />
                <div className="flex justify-between text-[10px] text-[#5f6368]">
                  <span>10% (Light)</span>
                  <span>50% (Smooth Gimbal)</span>
                  <span>100% (Ultra Cinema)</span>
                </div>
              </div>
            )}
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDraggingVideo(true);
            }}
            onDragLeave={() => setIsDraggingVideo(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDraggingVideo(false);
              const f = e.dataTransfer.files?.[0];
              if (f) void handleVideoUpload(f);
            }}
            onClick={() => videoInputRef.current?.click()}
            className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-6 py-8 text-center transition ${
              isDraggingVideo
                ? "border-[#8ab4f8] bg-[#8ab4f8]/10"
                : "border-[#3c4043] bg-[#131314]/50 hover:border-[#5f6368]"
            }`}
          >
            <input
              ref={videoInputRef}
              type="file"
              accept="video/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleVideoUpload(f);
              }}
            />
            <svg className="mb-2 h-8 w-8 text-[#8ab4f8]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
              <path d="M12 16V4m0 0l-4 4m4-4l4 4" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2" strokeLinecap="round" />
            </svg>
            <p className="text-sm font-medium text-[#e3e3e3]">
              {uploadedName ? `Selected: ${uploadedName}` : "Drop raw video here, or click to browse"}
            </p>
            <p className="mt-1 text-xs text-[#9aa0a6]">MP4, MOV, WebM, MKV · saved to ./shared-media/</p>
          </div>

          {prep && (
            <div className="mt-5 rounded-xl border border-[#3c4043]/60 bg-[#131314]/70 p-4">
              <div className="mb-2 flex items-center justify-between gap-2 text-xs">
                <span className="font-medium text-[#e3e3e3]">{prep.message}</span>
                <div className="flex items-center gap-2">
                  {prep.state === "running" && (
                    <button
                      type="button"
                      onClick={() => void handleStopProcess()}
                      className="rounded-full border border-[#f28b82]/60 bg-[#f28b82]/15 px-2.5 py-0.5 text-[11px] font-medium text-[#f28b82] transition hover:bg-[#f28b82]/25"
                    >
                      Stop Proses
                    </button>
                  )}
                  <span className="font-mono text-[#8ab4f8]">{Math.round(prep.progress)}%</span>
                </div>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#282a2c]">
                <div
                  className={`h-full transition-all duration-300 ${
                    prep.state === "error" || prep.state === "stopped"
                      ? "bg-[#f28b82]"
                      : prep.state === "done"
                        ? "bg-[#81c995]"
                        : "bg-[#8ab4f8]"
                  }`}
                  style={{ width: `${Math.max(2, Math.min(100, prep.progress))}%` }}
                />
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px]">
                {(["probe", "cut", "transcribe"] as const).map((st) => {
                  const val = prep.stages?.[st] ?? "pending";
                  return (
                    <span
                      key={st}
                      className={`rounded-full px-2.5 py-0.5 capitalize ${
                        val === "done" || val === "skipped"
                          ? "bg-[#81c995]/15 text-[#81c995]"
                          : val === "running"
                            ? "bg-[#8ab4f8]/15 text-[#8ab4f8]"
                            : "bg-[#282a2c] text-[#9aa0a6]"
                      }`}
                    >
                      {st}: {val}
                    </span>
                  );
                })}
                {prep.state === "done" && prep.transcriptPreview && (
                  <span className="ml-auto font-mono text-[#9aa0a6]">
                    {prep.transcriptPreview.sourceDuration.toFixed(1)}s → {prep.transcriptPreview.duration.toFixed(1)}s
                    {" · "}-{prep.transcriptPreview.removedSeconds.toFixed(1)}s silence{" · "}
                    {prep.transcriptPreview.wordCount} words ({prep.transcriptPreview.language ?? "auto"})
                  </span>
                )}
              </div>
            </div>
          )}
        </section>

        {/* Step 1.5: Interactive Caption Editor (Batch Edit ala CapCut) */}
        {prep?.state === "done" && (
          <section className="rounded-2xl border border-[#3c4043]/60 bg-[#1e1f20] p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="text-[11px] font-medium uppercase tracking-wider text-[#8ab4f8]">
                  Batch Edit Auto-Caption
                </span>
                <div className="flex items-center gap-2.5">
                  <h2 className="text-lg font-medium text-[#e3e3e3]">Caption Editor</h2>
                  <span className="rounded-full bg-[#282a2c] px-2.5 py-0.5 font-mono text-[11px] text-[#9aa0a6]">
                    {transcriptSegments.length} baris
                  </span>
                </div>
                <p className="text-sm text-[#9aa0a6]">
                  Edit frasa per-tampilan (2–4 kata), atur Start/End detik, tekan{" "}
                  <kbd className="rounded bg-[#282a2c] px-1.5 py-0.5 font-mono text-[11px] text-[#e3e3e3]">Enter</kbd> untuk
                  Split, atau sisip baris baru (auto-shift timestamp).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {deletedRanges.length > 0 && (
                  <button
                    type="button"
                    disabled={syncingTranscript}
                    onClick={() => void handleSyncVideoCut()}
                    className="rounded-full border border-[#fdd663]/50 bg-[#fdd663]/15 px-3.5 py-1.5 text-xs font-medium text-[#fdd663] transition hover:bg-[#fdd663]/25 disabled:opacity-50"
                  >
                    {syncingTranscript
                      ? "Memotong Video…"
                      : `Potong & Sinkronkan Video (${deletedRanges.length} segmen)`}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleResetTranscript()}
                  className="rounded-full border border-[#3c4043] bg-[#282a2c] px-3.5 py-1.5 text-xs font-medium text-[#9aa0a6] transition hover:border-[#5f6368] hover:text-[#e3e3e3]"
                >
                  Reset Transkrip
                </button>
              </div>
            </div>

            {transcriptSegments.length === 0 ? (
              <p className="rounded-xl border border-[#3c4043]/60 bg-[#131314]/50 p-4 text-xs text-[#9aa0a6]">
                Tidak ada segmen ucapan terdeteksi pada video ini. Anda tetap bisa menambahkan caption manual atau
                mencentang konfirmasi di bawah untuk melanjutkan.
              </p>
            ) : (
              <div className="max-h-96 space-y-1 overflow-y-auto pr-1">
                {transcriptSegments.map((seg, idx) => {
                  const isActiveRow = idx === activeCaptionIndex;
                  return (
                  <React.Fragment key={`${seg.id}-${idx}`}>
                    <div
                      className={`group flex flex-wrap items-center gap-2 rounded-xl border px-3 py-2 transition ${
                        isActiveRow
                          ? "border-[#8ab4f8] bg-[#8ab4f8]/15 ring-1 ring-[#8ab4f8]/40"
                          : "border-[#3c4043]/60 bg-[#131314]/80 hover:border-[#5f6368]/80"
                      }`}
                    >
                      <span className="w-6 shrink-0 text-center font-mono text-[11px] text-[#9aa0a6]">
                        {idx + 1}
                      </span>

                      <button
                        type="button"
                        onClick={() => handleSeekToCaption(seg.start)}
                        title={`Lompat ke ${seg.start.toFixed(2)}s di video preview`}
                        aria-label={`Putar caption ${idx + 1}`}
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[10px] transition ${
                          isActiveRow
                            ? "border-[#8ab4f8] bg-[#8ab4f8] text-[#131314]"
                            : "border-[#3c4043] bg-[#1e1f20] text-[#8ab4f8] hover:border-[#8ab4f8] hover:bg-[#8ab4f8]/15"
                        }`}
                      >
                        ▶
                      </button>

                      <div className="flex shrink-0 items-center gap-1 rounded-lg border border-[#3c4043]/60 bg-[#1e1f20] px-2 py-1">
                        <input
                          type="number"
                          step="0.05"
                          min="0"
                          value={Number(seg.start.toFixed(2))}
                          onChange={(e) => handleTimestampChange(idx, "start", e.target.value)}
                          aria-label={`Start caption ${idx + 1}`}
                          className="w-14 bg-transparent text-right font-mono text-[11px] tabular-nums text-[#8ab4f8] focus:outline-none"
                        />
                        <span className="text-[10px] text-[#5f6368]">s–</span>
                        <input
                          type="number"
                          step="0.05"
                          min="0"
                          value={Number(seg.end.toFixed(2))}
                          onChange={(e) => handleTimestampChange(idx, "end", e.target.value)}
                          aria-label={`End caption ${idx + 1}`}
                          className="w-14 bg-transparent text-right font-mono text-[11px] tabular-nums text-[#8ab4f8] focus:outline-none"
                        />
                        <span className="text-[10px] text-[#5f6368]">s</span>
                      </div>

                      <input
                        type="text"
                        value={seg.text}
                        onChange={(e) => handleEditSegmentText(idx, e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            handleSplitSegment(idx, e.currentTarget.selectionStart);
                          }
                        }}
                        aria-label={`Edit caption ${idx + 1}`}
                        className="min-w-[180px] flex-1 rounded-lg border border-transparent bg-transparent px-2.5 py-1 text-sm text-[#e3e3e3] transition focus:border-[#8ab4f8]/60 focus:bg-[#1e1f20] focus:outline-none"
                      />

                      <div className="flex shrink-0 items-center gap-1">
                        {seg.text.trim().split(/\s+/).filter(Boolean).length >= 2 && (
                          <button
                            type="button"
                            onClick={() => handleSplitSegment(idx)}
                            title="Pecah menjadi 2 caption (atau tekan Enter di teks)"
                            className="rounded-full border border-[#3c4043] bg-[#282a2c] px-2.5 py-1 text-[11px] font-medium text-[#8ab4f8] transition hover:border-[#8ab4f8]/60 hover:bg-[#8ab4f8]/10"
                          >
                            Split
                          </button>
                        )}
                        {idx > 0 && (
                          <button
                            type="button"
                            onClick={() => handleMergeSegment(idx)}
                            title="Gabung dengan baris di atasnya"
                            className="rounded-full border border-[#3c4043] bg-[#282a2c] px-2 py-1 text-[11px] font-medium text-[#9aa0a6] transition hover:border-[#5f6368] hover:text-[#e3e3e3]"
                          >
                            ↑ Gabung
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDeleteSegment(idx)}
                          title="Hapus baris ini & geser timestamp berikutnya"
                          className="rounded-full border border-[#f28b82]/40 bg-[#f28b82]/10 px-2.5 py-1 text-[11px] font-medium text-[#f28b82] transition hover:bg-[#f28b82]/25"
                        >
                          Hapus
                        </button>
                      </div>
                    </div>

                    {idx < transcriptSegments.length - 1 && (
                      <div className="flex justify-center py-0.5 opacity-0 transition-opacity hover:opacity-100 focus-within:opacity-100">
                        <button
                          type="button"
                          onClick={() => handleInsertSegment(idx + 1)}
                          title="Sisip caption baru di sini (auto-shift timestamp berikutnya)"
                          className="rounded-full border border-[#3c4043]/80 bg-[#1e1f20] px-2.5 py-0.5 text-[10px] font-medium text-[#8ab4f8] transition hover:border-[#8ab4f8] hover:bg-[#8ab4f8]/15"
                        >
                          + Sisip di sini
                        </button>
                      </div>
                    )}
                  </React.Fragment>
                  );
                })}
              </div>
            )}

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => handleInsertSegment(transcriptSegments.length)}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#8ab4f8]/40 bg-[#8ab4f8]/10 px-4 py-1.5 text-xs font-medium text-[#8ab4f8] transition hover:bg-[#8ab4f8]/20"
              >
                <span>+ Tambah Caption</span>
              </button>
              <span className="text-[11px] text-[#9aa0a6]">
                Semua perubahan baris &amp; detik dikirim 1:1 ke renderer saat Generate.
              </span>
            </div>

            <label className="mt-4 flex cursor-pointer items-center gap-3 rounded-xl border border-[#81c995]/30 bg-[#81c995]/5 px-4 py-3 text-sm text-[#e3e3e3]">
              <input
                type="checkbox"
                checked={transcriptConfirmed}
                onChange={(e) => setTranscriptConfirmed(e.target.checked)}
                className="h-4 w-4 accent-[#81c995]"
              />
              <span>Transkrip sudah benar &amp; siap di-generate</span>
              {deletedRanges.length > 0 && (
                <span className="ml-auto text-xs text-[#fdd663]">
                  {deletedRanges.length} segmen akan dipotong otomatis saat Generate Motion
                </span>
              )}
            </label>
          </section>
        )}

        {/* Audio Enhancement Suite: 2 Separate Panels (AI Noise Remover + Vocal Enhancer) */}
        <section className="rounded-2xl border border-[#3c4043]/60 bg-[#1e1f20] p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-[11px] font-medium uppercase tracking-wider text-[#8ab4f8]">
                Audio Studio · Real-Time Preview
              </span>
              <h2 className="text-lg font-medium text-[#e3e3e3]">AI Noise Remover &amp; Vocal Enhancer</h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-full border border-[#3c4043] bg-[#131314] p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setPreviewAudioMode("clean")}
                  className={`rounded-full px-3 py-1 font-medium transition ${
                    previewAudioMode === "clean"
                      ? "bg-[#81c995]/20 text-[#81c995]"
                      : "text-[#9aa0a6] hover:text-[#e3e3e3]"
                  }`}
                >
                  Clean / Studio
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewAudioMode("original")}
                  className={`rounded-full px-3 py-1 font-medium transition ${
                    previewAudioMode === "original"
                      ? "bg-[#fdd663]/20 text-[#fdd663]"
                      : "text-[#9aa0a6] hover:text-[#e3e3e3]"
                  }`}
                >
                  Original
                </button>
              </div>
              {!audioPreviewReady && (
                <span className="rounded-full border border-[#3c4043] bg-[#131314] px-3 py-1 text-[11px] text-[#9aa0a6]">
                  Upload &amp; proses video untuk mengaktifkan Live Audio Preview
                </span>
              )}
            </div>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
              {/* Panel 1: AI Noise Remover */}
              <div className="rounded-xl border border-[#3c4043]/70 bg-[#131314]/80 p-4">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-medium text-[#e3e3e3]">AI Noise Remover</h3>
                      {audioPreviewReady && (
                        <span className="rounded-full bg-[#81c995]/15 px-2 py-0.5 text-[10px] font-medium text-[#81c995]">
                          Live Preview
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[#9aa0a6]">
                      {noiseLabel
                        ? `Terdeteksi: ${noiseLabel}${noiseDb !== null ? ` (${noiseDb} dB)` : ""} • Rekomendasi ${recommendedIntensity}%`
                        : `Auto-Detect Noise Floor • Rekomendasi ${recommendedIntensity}%`}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setDenoiseEnabled(true);
                        setDenoiseIntensity(recommendedIntensity);
                      }}
                      className="rounded-full border border-[#3c4043] bg-[#282a2c] px-2.5 py-1 text-[10px] font-medium text-[#8ab4f8] transition hover:border-[#8ab4f8]"
                    >
                      Reset Auto
                    </button>
                    <button
                      type="button"
                      onClick={() => setDenoiseEnabled((prev) => !prev)}
                      className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                        denoiseEnabled
                          ? "border-[#81c995]/70 bg-[#81c995]/20 text-[#81c995]"
                          : "border-[#3c4043] bg-[#282a2c] text-[#9aa0a6]"
                      }`}
                    >
                      {denoiseEnabled ? "ON" : "OFF"}
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#9aa0a6]">Intensitas DeNoise</span>
                    <span className="font-mono font-medium text-[#e3e3e3]">
                      {denoiseEnabled ? `${denoiseIntensity}%` : "Bypass (0%)"}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    disabled={!denoiseEnabled}
                    value={denoiseIntensity}
                    onChange={(e) => setDenoiseIntensity(Number(e.target.value))}
                    className="h-1.5 w-full cursor-pointer accent-[#81c995] disabled:cursor-not-allowed disabled:opacity-40"
                  />
                  <div className="flex justify-between text-[10px] text-[#5f6368]">
                    <span>0% (Dry)</span>
                    <span>50%</span>
                    <span>100% (Clean)</span>
                  </div>
                </div>
              </div>

              {/* Panel 2: Vocal Enhancer (Studio EQ) */}
              <div className="rounded-xl border border-[#3c4043]/70 bg-[#131314]/80 p-4">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-medium text-[#e3e3e3]">Vocal Enhancer (Studio EQ)</h3>
                      {vocalEnhancerEnabled && audioPreviewReady && (
                        <span className="rounded-full bg-[#8ab4f8]/15 px-2 py-0.5 text-[10px] font-medium text-[#8ab4f8]">
                          Live EQ
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[#9aa0a6]">
                      Warmth 180Hz +4.5dB · Boxiness Cut 450Hz · De-Esser · Comp 4.5:1
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setVocalEnhancerEnabled((prev) => {
                        const next = !prev;
                        if (next && vocalEnhancerIntensity === 0) {
                          setVocalEnhancerIntensity(70);
                        }
                        return next;
                      });
                    }}
                    className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                      vocalEnhancerEnabled
                        ? "border-[#8ab4f8]/70 bg-[#8ab4f8]/20 text-[#8ab4f8]"
                        : "border-[#3c4043] bg-[#282a2c] text-[#9aa0a6]"
                    }`}
                  >
                    {vocalEnhancerEnabled ? "ON" : "OFF"}
                  </button>
                </div>

                <div className="mb-3 grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: "studio-clarity", label: "Studio Clarity" },
                      { id: "podcast-warm", label: "Podcast Warm" },
                      { id: "crisp-social", label: "Crisp Social" },
                    ] as const
                  ).map((p) => {
                    const active = vocalEnhancerPreset === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        disabled={!vocalEnhancerEnabled}
                        onClick={() => setVocalEnhancerPreset(p.id)}
                        className={`rounded-lg border px-2 py-1.5 text-[11px] font-medium transition disabled:cursor-not-allowed disabled:opacity-40 ${
                          active
                            ? "border-[#8ab4f8] bg-[#8ab4f8]/20 text-[#8ab4f8]"
                            : "border-[#3c4043] bg-[#1e1f20] text-[#9aa0a6] hover:text-[#e3e3e3]"
                        }`}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#9aa0a6]">Dry / Wet Mix (0%–100%)</span>
                    <span className="font-mono font-medium text-[#e3e3e3]">
                      {vocalEnhancerEnabled ? `${vocalEnhancerIntensity}%` : "Bypass (0%)"}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    disabled={!vocalEnhancerEnabled}
                    value={vocalEnhancerIntensity}
                    onChange={(e) => setVocalEnhancerIntensity(Number(e.target.value))}
                    className="h-1.5 w-full cursor-pointer accent-[#8ab4f8] disabled:cursor-not-allowed disabled:opacity-40"
                  />
                  <div className="flex justify-between text-[10px] text-[#5f6368]">
                    <span>0% (Flat)</span>
                    <span>70%</span>
                    <span>100% (Studio)</span>
                  </div>
                </div>
              </div>
            </div>
          </section>

        {/* Step 2: Pilih Style Text Motion (dari playbook/text_motion.md) */}
        <section className="rounded-2xl border border-[#3c4043]/60 bg-[#1e1f20] p-6">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <span className="text-[11px] font-medium uppercase tracking-wider text-[#8ab4f8]">Step 2</span>
              <h2 className="text-lg font-medium text-[#e3e3e3]">Pilih Style Text Motion</h2>
              <p className="text-sm text-[#9aa0a6]">
                Preset dibaca dari <code className="text-[#e3e3e3]">playbook/caption_styles.md</code> ·
                Motion graphic &amp; pacing otomatis mengikuti <code className="text-[#e3e3e3]">playbook/motion_graphics/default.md</code> &amp;{" "}
                <code className="text-[#e3e3e3]">content_pacing.md</code>.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void refreshPlaybooks()}
              className="rounded-full border border-[#3c4043] bg-[#282a2c] px-3.5 py-1.5 text-xs font-medium text-[#e3e3e3] transition hover:border-[#8ab4f8]/60 hover:text-[#8ab4f8]"
            >
              {loadingPlaybooks ? "Scanning…" : "Refresh"}
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {textMotionPresets.map((preset) => {
              const active = preset.id === selectedTextPreset;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setSelectedTextPreset(preset.id);
                    pushLog("info", `Text Motion style dipilih: ${preset.name} (${preset.motionEffect})`);
                  }}
                  className={`group flex flex-col justify-between rounded-xl border p-4 text-left transition ${
                    active
                      ? "border-[#8ab4f8] bg-[#8ab4f8]/10"
                      : "border-[#3c4043]/70 bg-[#131314]/50 hover:border-[#5f6368] hover:bg-[#282a2c]/60"
                  }`}
                >
                  <div>
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className="h-3 w-3 shrink-0 rounded-full ring-1 ring-white/20"
                          style={{ backgroundColor: preset.accent || preset.highlightColor }}
                        />
                        <span className="text-sm font-medium text-[#e3e3e3]">{preset.name}</span>
                      </div>
                      <span className="rounded-md bg-[#282a2c] px-2 py-0.5 font-mono text-[10px] text-[#9aa0a6]">
                        {preset.motionEffect}
                      </span>
                    </div>
                    <p className="line-clamp-2 text-xs leading-relaxed text-[#9aa0a6]">{preset.description}</p>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    <span className="rounded-full bg-[#282a2c] px-2 py-0.5 text-[10px] text-[#e3e3e3]">
                      {preset.font}
                    </span>
                    <span className="rounded-full bg-[#282a2c] px-2 py-0.5 text-[10px] text-[#9aa0a6]">
                      zone: {preset.safeZoneY}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="mt-5 space-y-3">
            {/* Motion Graphic Style Menu */}
            <div className="rounded-xl border border-[#3c4043]/60 bg-[#131314]/70 px-4 py-3">
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-medium text-[#e3e3e3]">Motion Graphic Style</p>
                  <p className="text-[11px] text-[#9aa0a6]">
                    Pilih arsitektur split-screen untuk panel motion graphic &amp; posisi teks.
                  </p>
                </div>
                <span className="rounded-md bg-[#282a2c] px-2 py-0.5 font-mono text-[10px] text-[#9aa0a6]">
                  playbook/motion_graphics/
                </span>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {motionGraphicStyles.map((mg) => {
                  const active = mg.id === selectedMotionGraphicStyle;
                  return (
                    <button
                      key={mg.id}
                      type="button"
                      onClick={() => {
                        setSelectedMotionGraphicStyle(mg.id);
                        pushLog("info", `Motion Graphic style dipilih: ${mg.name}`);
                      }}
                      className={`rounded-xl border p-3 text-left transition ${
                        active
                          ? "border-[#8ab4f8] bg-[#8ab4f8]/10"
                          : "border-[#3c4043]/60 bg-[#1e1f20]/70 hover:border-[#5f6368]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#e3e3e3]">{mg.name}</span>
                        <span className="rounded-md bg-[#282a2c] px-1.5 py-0.5 font-mono text-[10px] text-[#8ab4f8]">
                          {mg.id}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-[#9aa0a6]">{mg.description}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#3c4043]/60 bg-[#131314]/70 px-4 py-3">
              <div>
                <p className="text-xs font-medium text-[#e3e3e3]">Motion Graphic Theme</p>
                <p className="text-[11px] text-[#9aa0a6]">
                  Seluruh segmen Split-Demo &amp; Motion Graphic di dalam satu video akan mengikuti tema ini secara konsisten.
                </p>
              </div>
              <div className="inline-flex rounded-full border border-[#3c4043] bg-[#1e1f20] p-1">
                <button
                  type="button"
                  onClick={() => setMotionTheme("light")}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                    motionTheme === "light"
                      ? "bg-[#f5f9fc] text-[#0f172a] shadow-sm"
                      : "text-[#9aa0a6] hover:text-[#e3e3e3]"
                  }`}
                >
                  Light Mode (Clean Apple / Fluent OS)
                </button>
                <button
                  type="button"
                  onClick={() => setMotionTheme("dark")}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                    motionTheme === "dark"
                      ? "bg-[#0b0e14] text-[#38bdf8] ring-1 ring-[#38bdf8]/50 shadow-sm"
                      : "text-[#9aa0a6] hover:text-[#e3e3e3]"
                  }`}
                >
                  Dark Mode (Obsidian Studio)
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Step 3: Live AI Execution, Timeline & Render */}
        <section className="rounded-2xl border border-[#3c4043]/60 bg-[#1e1f20] p-6">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <span className="text-[11px] font-medium uppercase tracking-wider text-[#8ab4f8]">Step 3</span>
              <h2 className="text-lg font-medium text-[#e3e3e3]">Generate Edit &amp; Live Preview</h2>
              <p className="text-sm text-[#9aa0a6]">
                Writes <code className="text-[#e3e3e3]">.aive/ACTIVE_TASK.json</code> and streams live MCP timeline edits
                from <code className="text-[#e3e3e3]">:4317</code>.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={generating || !selectedPlaybook}
                onClick={handleGenerateEdit}
                className="rounded-full bg-[#8ab4f8] px-5 py-2.5 text-sm font-medium text-[#041e49] transition hover:bg-[#aecbfa] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {generating ? "Preparing Task…" : "Generate Edit"}
              </button>

              <button
                type="button"
                disabled={generatingTextMotion || !transcriptConfirmed || !(jobId || sessionId)}
                onClick={() => void handleGenerateTextMotion("text_only")}
                title={
                  transcriptConfirmed
                    ? "Render hanya animasi teks/subtitle sesuai style guideline (tanpa motion graphic/B-roll)"
                    : "Centang konfirmasi transkrip terlebih dahulu"
                }
                className="rounded-full border border-[#8ab4f8]/60 bg-[#8ab4f8]/15 px-4 py-2.5 text-sm font-medium text-[#8ab4f8] transition hover:bg-[#8ab4f8]/25 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {generatingTextMotion && generatingMode === "text_only"
                  ? "Generating Text Only…"
                  : "Generate Text Motion Only"}
              </button>

              <button
                type="button"
                disabled={generatingTextMotion}
                onClick={() => setEnableSfx((prev) => !prev)}
                title="Aktifkan Auto Sound Effect (earshot CPU) yang sinkron dengan setiap animasi motion graphic"
                className={`rounded-full border px-4 py-2.5 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-40 ${
                  enableSfx
                    ? "border-[#81c995]/70 bg-[#81c995]/20 text-[#81c995]"
                    : "border-[#3c4043] bg-[#282a2c] text-[#9aa0a6] hover:text-[#e3e3e3]"
                }`}
              >
                {enableSfx ? "SFX: ON" : "SFX: OFF"}
              </button>

              <button
                type="button"
                disabled={generatingTextMotion || !transcriptConfirmed || !(jobId || sessionId)}
                onClick={() => void handleGenerateTextMotion("full_motion")}
                title={
                  transcriptConfirmed
                    ? "Auto-prompt Antigravity (Transkrip + Semua Playbook + Custom Prompt) lalu render teks & motion graphic"
                    : "Centang konfirmasi transkrip terlebih dahulu"
                }
                className="rounded-full border border-[#fdd663]/60 bg-[#fdd663]/20 px-5 py-2.5 text-sm font-medium text-[#fdd663] transition hover:bg-[#fdd663]/30 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {generatingTextMotion && generatingMode === "full_motion"
                  ? "Generating Full Video…"
                  : enableSfx
                    ? "Generate Video + Motion Graphic + SFX"
                    : "Generate Full Video + Motion Graphic"}
              </button>

              <button
                type="button"
                disabled={rendering || !sessionId}
                onClick={handleRender}
                className="rounded-full border border-[#81c995]/50 bg-[#81c995]/15 px-5 py-2.5 text-sm font-medium text-[#81c995] transition hover:bg-[#81c995]/25 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {rendering ? "Rendering MP4…" : "Render Final MP4"}
              </button>

              <button
                type="button"
                disabled={!isProcessing || !(jobId || sessionId)}
                onClick={() => void handleStopProcess()}
                className="rounded-full border border-[#f28b82]/70 bg-[#d93025]/85 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-[#d93025] disabled:cursor-not-allowed disabled:border-[#3c4043] disabled:bg-[#282a2c] disabled:text-[#9aa0a6]/50"
              >
                Stop Proses
              </button>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-5">
            {/* Embedded Preview & Timeline (3 cols) */}
            <div className="space-y-4 lg:col-span-3">
              {/* Video Preview */}
              <div className="overflow-hidden rounded-xl border border-[#3c4043]/60 bg-[#131314]">
                {renderResult ? (
                  <div>
                    <video
                      src={renderResult.downloadUrl}
                      controls
                      style={{ objectFit: "contain" }}
                      className="mx-auto max-h-[520px] w-full bg-black object-contain"
                    />
                    <div className="flex items-center justify-between border-t border-[#3c4043]/60 px-4 py-2.5 text-xs">
                      <span className="text-[#81c995]">Final Render Ready · {renderResult.output}</span>
                      <a
                        href={renderResult.downloadUrl}
                        download
                        className="font-medium text-[#8ab4f8] hover:underline"
                      >
                        Download MP4
                      </a>
                    </div>
                  </div>
                ) : cutVideoUrl ? (
                  <div>
                    <div className="flex w-full justify-center bg-black">
                      <div className="relative aspect-[9/16] h-[520px] max-w-full overflow-hidden bg-black">
                        <video
                          ref={previewVideoRef}
                          src={cutVideoUrl}
                          controls
                          muted={previewAudioMode === "clean" && (audioPreviewReady || Boolean(prep?.outputs?.audio_denoised_url || prep?.outputs?.clean_audio_url))}
                          onTimeUpdate={(e) => setPreviewCurrentTime(e.currentTarget.currentTime)}
                          onSeeked={(e) => {
                            const t = e.currentTarget.currentTime;
                            setPreviewCurrentTime(t);
                            const useClean = previewAudioMode === "clean" && (audioPreviewReady || Boolean(prep?.outputs?.audio_denoised_url || prep?.outputs?.clean_audio_url));
                            e.currentTarget.muted = useClean;
                            e.currentTarget.volume = useClean ? 0 : 1;
                            if (!e.currentTarget.paused) {
                              audioEngineRef.current?.playAt(t, e.currentTarget.playbackRate);
                            }
                          }}
                          onPlay={(e) => {
                            setIsPreviewPlaying(true);
                            const useClean = previewAudioMode === "clean" && (audioPreviewReady || Boolean(prep?.outputs?.audio_denoised_url || prep?.outputs?.clean_audio_url));
                            e.currentTarget.muted = useClean;
                            e.currentTarget.volume = useClean ? 0 : 1;
                            audioEngineRef.current?.playAt(e.currentTarget.currentTime, e.currentTarget.playbackRate);
                          }}
                          onPause={() => {
                            setIsPreviewPlaying(false);
                            audioEngineRef.current?.pause();
                          }}
                          onEnded={() => {
                            setIsPreviewPlaying(false);
                            audioEngineRef.current?.pause();
                          }}
                          onRateChange={(e) => {
                            if (!e.currentTarget.paused) {
                              audioEngineRef.current?.playAt(e.currentTarget.currentTime, e.currentTarget.playbackRate);
                            }
                          }}
                          style={{ objectFit: "contain" }}
                          className="h-full w-full bg-black object-contain"
                        />
                        {activeCaption && activeCaption.text.trim() && (
                          <div
                            className={`pointer-events-none absolute inset-x-0 flex justify-center px-4 ${
                              selectedMotionGraphicStyle === "locked-split"
                                ? "top-1/2 -translate-y-1/2"
                                : "bottom-[19%]"
                            }`}
                          >
                            <span
                              className={
                                selectedTextPreset === "glassmorphism" || selectedTextPreset === "custom-reference-style"
                                  ? `max-w-[90%] rounded-xl border border-white/25 px-2.5 py-1 text-center text-sm font-extrabold leading-snug text-white shadow-lg backdrop-blur-md ${
                                      motionTheme === "dark" ? "bg-[#0B0D18]/55" : "bg-[#141622]/55"
                                    }`
                                  : textStyle === "glassmorphism"
                                    ? `max-w-[90%] rounded-xl border border-white/20 px-3.5 py-1.5 text-center text-sm font-bold leading-snug text-white shadow-md backdrop-blur-md ${
                                        motionTheme === "dark" ? "bg-black/55" : "bg-slate-900/55"
                                      }`
                                    : selectedTextPreset === "editorial-mix"
                                      ? "max-w-[90%] text-center text-base font-bold italic leading-snug text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)]"
                                      : "max-w-[90%] text-center text-base font-extrabold tracking-tight leading-snug text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)]"
                              }
                            >
                              {activeCaption.text}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center justify-between border-t border-[#3c4043]/60 px-4 py-2 text-xs text-[#9aa0a6]">
                      <span>Pre-cut Preview ({prep?.outputs?.cut})</span>
                      {activePlaybookObj && <span>Style: {activePlaybookObj.name}</span>}
                    </div>
                  </div>
                ) : (
                  <div className="flex aspect-video items-center justify-center text-xs text-[#9aa0a6]">
                    Upload a video in Step 1 to preview cut footage &amp; rendered output
                  </div>
                )}
              </div>

              {/* Embedded Multi-Track Timeline */}
              <div className="rounded-xl border border-[#3c4043]/60 bg-[#131314]/80 p-4">
                <div className="mb-3 flex items-center justify-between text-xs">
                  <span className="font-medium text-[#e3e3e3]">
                    Timeline {sessionId ? `· ${sessionId}` : ""}
                    {sessionData ? ` (r${sessionData.revision})` : ""}
                  </span>
                  <span className="font-mono text-[#9aa0a6]">{timelineDuration.toFixed(1)}s</span>
                </div>

                {sessionData?.project?.tracks?.length ? (
                  <div className="space-y-2">
                    {sessionData.project.tracks.map((track) => (
                      <div key={track.id} className="flex items-center gap-2">
                        <span className="w-10 shrink-0 font-mono text-[11px] text-[#9aa0a6]">{track.id}</span>
                        <div className="relative h-7 flex-1 overflow-hidden rounded-md bg-[#1e1f20]">
                          {track.clips.map((clip) => {
                            const left = (clip.start / timelineDuration) * 100;
                            const dur = (clip.out - clip.in) / (clip.speed ?? 1);
                            const width = Math.max((dur / timelineDuration) * 100, 2);
                            const isMotion = clip.source.startsWith("motion://");
                            return (
                              <div
                                key={clip.id}
                                title={`${clip.label ?? clip.source} (${clip.start.toFixed(1)}s)`}
                                style={{ left: `${left}%`, width: `${width}%` }}
                                className={`absolute top-1 bottom-1 truncate rounded px-1.5 text-[10px] leading-5 ${
                                  isMotion
                                    ? "bg-[#fdd663]/25 text-[#fdd663] ring-1 ring-[#fdd663]/40"
                                    : "bg-[#8ab4f8]/25 text-[#8ab4f8] ring-1 ring-[#8ab4f8]/40"
                                }`}
                              >
                                {clip.label ?? clip.source.split("/").pop()}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                    {Boolean(sessionData.project.captions?.cues?.length) && (
                      <div className="flex items-center gap-2">
                        <span className="w-10 shrink-0 font-mono text-[11px] text-[#9aa0a6]">CAP</span>
                        <div className="relative h-6 flex-1 overflow-hidden rounded-md bg-[#1e1f20]">
                          {sessionData.project.captions!.cues!.map((cue) => {
                            const left = (cue.start / timelineDuration) * 100;
                            const width = Math.max(((cue.end - cue.start) / timelineDuration) * 100, 2);
                            return (
                              <div
                                key={cue.id}
                                title={cue.text}
                                style={{ left: `${left}%`, width: `${width}%` }}
                                className="absolute top-1 bottom-1 truncate rounded bg-[#81c995]/20 px-1 text-[10px] leading-4 text-[#81c995]"
                              >
                                {cue.text}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-[#9aa0a6]">
                    Waiting for MCP edits (<code>add_clip</code>, <code>add_motion</code>, <code>add_caption</code>)…
                  </p>
                )}
              </div>

              {textMotionSummary && (
                <div className="rounded-xl border border-[#fdd663]/35 bg-[#131314]/80 p-4">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-[#fdd663]">
                      Full Motion Scenario · {textMotionSummary.eventCount} teks ·{" "}
                      {textMotionSummary.motionGraphicCount ?? 0} motion graphic
                    </span>
                    <span className="font-mono text-[11px] text-[#9aa0a6]">
                      {textMotionSummary.model} ({textMotionSummary.source})
                    </span>
                  </div>
                  {Boolean(textMotionSummary.playbookFilesRead?.length) && (
                    <p className="mb-2 text-[11px] text-[#9aa0a6]">
                      Referensi playbook: {textMotionSummary.playbookFilesRead!.join(", ")}
                    </p>
                  )}
                  {textMotionSummary.style && (
                    <div className="mb-2 flex flex-wrap gap-1.5 text-[11px]">
                      <span className="rounded-full bg-[#282a2c] px-2.5 py-0.5 text-[#e3e3e3]">
                        font: {textMotionSummary.style.font}
                      </span>
                      <span className="rounded-full bg-[#282a2c] px-2.5 py-0.5 text-[#e3e3e3]">
                        pos: {textMotionSummary.style.position}
                      </span>
                      <span className="rounded-full bg-[#282a2c] px-2.5 py-0.5 text-[#fdd663]">
                        accent: {textMotionSummary.style.highlightColor}
                      </span>
                    </div>
                  )}
                  {Boolean(textMotionSummary.motionGraphics?.length) && (
                    <div className="mb-2 flex flex-wrap gap-1.5">
                      {textMotionSummary.motionGraphics!.map((mg) => (
                        <span
                          key={mg.id}
                          title={`${mg.start.toFixed(2)}s - ${mg.end.toFixed(2)}s`}
                          className="rounded-md border border-[#8ab4f8]/40 bg-[#8ab4f8]/10 px-2 py-0.5 text-[11px] text-[#8ab4f8]"
                        >
                          {mg.type} ({mg.start.toFixed(1)}s–{mg.end.toFixed(1)}s)
                        </span>
                      ))}
                    </div>
                  )}
                  {Boolean(textMotionSummary.events?.length) && (
                    <div className="flex flex-wrap gap-1.5">
                      {textMotionSummary.events!.map((ev) => (
                        <span
                          key={ev.id}
                          title={`${ev.start.toFixed(2)}s - ${ev.end.toFixed(2)}s`}
                          className="rounded-md border border-[#3c4043]/70 bg-[#1e1f20] px-2 py-1 text-[11px] text-[#e3e3e3]"
                        >
                          <span className="text-[#fdd663]">{ev.motionEffect}</span> · {ev.text}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Live Agent Logs (2 cols) */}
            <div className="flex flex-col rounded-xl border border-[#3c4043]/60 bg-[#131314]/80 p-4 lg:col-span-2">
              <div className="mb-2.5 flex items-center justify-between text-xs">
                <span className="font-medium text-[#e3e3e3]">Live Agent Logs</span>
                <span className="font-mono text-[11px] text-[#9aa0a6]">SSE /api/stream</span>
              </div>
              <div className="h-72 flex-1 space-y-1.5 overflow-y-auto font-mono text-[11px]">
                {logs.length === 0 ? (
                  <p className="text-[#9aa0a6]">Ready. Upload a video or click Generate Edit.</p>
                ) : (
                  logs.map((entry) => (
                    <div key={entry.id} className="leading-relaxed">
                      <span className="text-[#9aa0a6]">{entry.time} </span>
                      <span
                        className={
                          entry.kind === "error"
                            ? "text-[#f28b82]"
                            : entry.kind === "success"
                              ? "text-[#81c995]"
                              : entry.kind === "sse"
                                ? "text-[#8ab4f8]"
                                : "text-[#e3e3e3]"
                        }
                      >
                        {entry.text}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Material Snackbar Toast */}
      {toast && (
        <div className="fixed right-6 bottom-6 z-50 max-w-md rounded-2xl border border-[#3c4043] bg-[#282a2c] p-4 shadow-2xl">
          <p className="text-xs font-medium text-[#e3e3e3]">{toast.message}</p>
          {toast.command && (
            <div className="mt-2 flex items-center gap-2 rounded-lg bg-[#131314] px-2.5 py-1.5">
              <code className="flex-1 truncate font-mono text-[11px] text-[#8ab4f8]">{toast.command}</code>
              <button
                type="button"
                onClick={() => void navigator.clipboard?.writeText(toast.command!)}
                className="shrink-0 rounded px-2 py-0.5 text-[11px] font-medium text-[#e3e3e3] hover:bg-[#3c4043]"
              >
                Copy
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
