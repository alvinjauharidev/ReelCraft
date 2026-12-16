import type { ChildProcess } from "node:child_process";
import { existsSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { SHARED_MEDIA_DIR, safeId } from "./paths";

export type JobProcessType = "preprocess" | "text-motion" | "render" | "generate";

export interface TrackedJob {
  jobId: string;
  type: JobProcessType;
  processes: Set<ChildProcess>;
  pids: Set<number>;
  abortControllers: Set<AbortController>;
  tempFiles: Set<string>;
  outDir?: string;
  stopped: boolean;
  startedAt: number;
}

const globalForJobs = globalThis as unknown as {
  __reelcraftJobRegistry?: Map<string, TrackedJob>;
};

function getRegistry(): Map<string, TrackedJob> {
  if (!globalForJobs.__reelcraftJobRegistry) {
    globalForJobs.__reelcraftJobRegistry = new Map<string, TrackedJob>();
  }
  return globalForJobs.__reelcraftJobRegistry;
}

function ensureJob(rawJobId: string, type: JobProcessType = "preprocess"): TrackedJob {
  const jobId = safeId(rawJobId);
  const reg = getRegistry();
  let job = reg.get(jobId);
  if (!job) {
    job = {
      jobId,
      type,
      processes: new Set(),
      pids: new Set(),
      abortControllers: new Set(),
      tempFiles: new Set(),
      stopped: false,
      startedAt: Date.now(),
    };
    reg.set(jobId, job);
  }
  return job;
}

export function resetJob(rawJobId: string, type: JobProcessType): TrackedJob {
  const jobId = safeId(rawJobId);
  const reg = getRegistry();
  const job: TrackedJob = {
    jobId,
    type,
    processes: new Set(),
    pids: new Set(),
    abortControllers: new Set(),
    tempFiles: new Set(),
    stopped: false,
    startedAt: Date.now(),
  };
  reg.set(jobId, job);
  return job;
}

export function registerProcess(rawJobId: string, child: ChildProcess, type: JobProcessType = "preprocess"): void {
  const job = ensureJob(rawJobId, type);
  job.processes.add(child);
  if (typeof child.pid === "number") {
    job.pids.add(child.pid);
  }
  child.once("exit", () => {
    job.processes.delete(child);
    if (typeof child.pid === "number") {
      job.pids.delete(child.pid);
    }
  });
}

export function registerAbortController(
  rawJobId: string,
  controller: AbortController,
  type: JobProcessType = "text-motion",
): void {
  const job = ensureJob(rawJobId, type);
  job.abortControllers.add(controller);
}

export function unregisterAbortController(rawJobId: string, controller: AbortController): void {
  const job = getRegistry().get(safeId(rawJobId));
  job?.abortControllers.delete(controller);
}

export function registerTempFile(rawJobId: string, filePath: string): void {
  const job = ensureJob(rawJobId);
  job.tempFiles.add(filePath);
}

export function registerOutDir(rawJobId: string, outDir: string): void {
  const job = ensureJob(rawJobId);
  job.outDir = outDir;
}

export function isJobStopped(rawJobId: string): boolean {
  const job = getRegistry().get(safeId(rawJobId));
  return Boolean(job?.stopped);
}

function isPidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function killPidTree(pid: number, signal: NodeJS.Signals): boolean {
  let sent = false;
  try {
    // Negative PID kills the entire process group (e.g. detached preprocess.py + auto-editor/ffmpeg)
    process.kill(-pid, signal);
    sent = true;
  } catch {
    // Fallback to single PID if not a process group leader
    try {
      process.kill(pid, signal);
      sent = true;
    } catch {
      // already exited
    }
  }
  return sent;
}

export function stopJob(rawJobId: string): {
  jobId: string;
  killedProcesses: number;
  abortedRequests: number;
  cleanedFiles: number;
  statusUpdated: boolean;
} {
  const jobId = safeId(rawJobId);
  const job = ensureJob(jobId);
  job.stopped = true;

  let abortedRequests = 0;
  for (const ctrl of job.abortControllers) {
    if (!ctrl.signal.aborted) {
      ctrl.abort(new Error("Stopped by User"));
      abortedRequests += 1;
    }
  }
  job.abortControllers.clear();

  let killedProcesses = 0;
  const pidsToForceKill: number[] = [];

  for (const proc of job.processes) {
    if (typeof proc.pid === "number") {
      if (killPidTree(proc.pid, "SIGTERM")) {
        killedProcesses += 1;
        pidsToForceKill.push(proc.pid);
      }
    } else {
      try {
        if (proc.kill("SIGTERM")) killedProcesses += 1;
      } catch {
        // ignore
      }
    }
  }
  for (const pid of job.pids) {
    if (!pidsToForceKill.includes(pid)) {
      if (killPidTree(pid, "SIGTERM")) {
        killedProcesses += 1;
        pidsToForceKill.push(pid);
      }
    }
  }

  if (pidsToForceKill.length > 0) {
    setTimeout(() => {
      for (const pid of pidsToForceKill) {
        if (isPidAlive(pid)) {
          killPidTree(pid, "SIGKILL");
        }
      }
    }, 450);
  }
  job.processes.clear();
  job.pids.clear();

  // Clean up registered temporary files + any *.tmp in processed/<jobId>
  let cleanedFiles = 0;
  for (const tmp of job.tempFiles) {
    try {
      if (existsSync(tmp)) {
        unlinkSync(tmp);
        cleanedFiles += 1;
      }
    } catch {
      // ignore
    }
  }
  job.tempFiles.clear();

  const processedDir = job.outDir ?? path.join(SHARED_MEDIA_DIR, "processed", jobId);
  if (existsSync(processedDir)) {
    try {
      for (const name of readdirSync(processedDir)) {
        if (name.endsWith(".tmp") || name.includes(".part.")) {
          try {
            unlinkSync(path.join(processedDir, name));
            cleanedFiles += 1;
          } catch {
            // ignore
          }
        }
      }
    } catch {
      // ignore
    }
  }

  // Update status.json if it exists
  let statusUpdated = false;
  const statusFile = path.join(processedDir, "status.json");
  if (existsSync(statusFile)) {
    try {
      const current = JSON.parse(readFileSync(statusFile, "utf8"));
      const updated = {
        ...current,
        state: "stopped",
        stage: "stopped",
        message: "Stopped by User",
        stoppedByUser: true,
        updatedAt: new Date().toISOString(),
        error: null,
      };
      writeFileSync(statusFile, JSON.stringify(updated, null, 2), "utf8");
      statusUpdated = true;
    } catch {
      // ignore
    }
  }

  return {
    jobId,
    killedProcesses,
    abortedRequests,
    cleanedFiles,
    statusUpdated,
  };
}
