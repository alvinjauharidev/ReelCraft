#!/usr/bin/env node
/**
 * ReelCraft — Antigravity Session & Model Auto-Detector
 *
 * Detects the active Antigravity session & AI model from:
 *   1. Explicit env overrides (REELCRAFT_MODEL, ANTIGRAVITY_MODEL, GEMINI_MODEL, ANTHROPIC_MODEL)
 *   2. Local workspace config (.antigravity/session.json, .antigravity/config.json)
 *   3. Antigravity runtime env & local state (~/.gemini/antigravity/antigravity_state.pbtxt)
 *
 * Maps the result through `routeModel()` in `engine/editor/src/catalog.mjs`
 * (backed by `engine/editor/catalog/models.json`) and determines whether the
 * pipeline must be locked to **Hemat Token** mode (non-video / text-coding models).
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { loadCatalog, routeModel } from "../engine/editor/src/catalog.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = resolve(HERE, "..");

/** Map common Antigravity / vendor model names or pbtxt placeholders to catalog IDs & slots. */
const MODEL_ALIASES = [
  { match: /gemini[-_ ]?4[-_ ]?hydrogen|m401|flash|hydrogen/i, catalogId: "gemini-4-hydrogen", displayName: "Gemini 4 Hydrogen", slot: "everyday" },
  { match: /gemini[-_ ]?4[-_ ]?carbon|carbon/i, catalogId: "gemini-4-carbon", displayName: "Gemini 4 Carbon", slot: "reasoning" },
  { match: /gemini[-_ ]?4[-_ ]?neon|neon/i, catalogId: "gemini-4-neon", displayName: "Gemini 4 Neon", slot: "balanced" },
  { match: /gemini[-_ ]?4[-_ ]?argon|argon/i, catalogId: "gemini-4-argon", displayName: "Gemini 4 Argon", slot: "footage_review" },
  { match: /claude[-_ ]?opus[-_ ]?5[-_.]?5|opus/i, catalogId: "claude-opus-5-5", displayName: "Claude Opus 5.5", slot: "reasoning" },
  { match: /claude[-_ ]?sonnet[-_ ]?5[-_.]?5|sonnet/i, catalogId: "claude-sonnet-5-5", displayName: "Claude Sonnet 5.5", slot: "balanced" },
  { match: /claude[-_ ]?fable/i, catalogId: "claude-fable-5-2", displayName: "Claude Fable 5.2", slot: "reasoning" },
  { match: /gpt[-_ ]?6[-_.]?2[-_ ]?astra|astra/i, catalogId: "gpt-6-2-astra", displayName: "GPT-6.2 Astra", slot: "reasoning" },
  { match: /gpt[-_ ]?6[-_.]?2[-_ ]?sol|sol/i, catalogId: "gpt-6-2-sol", displayName: "GPT-6.2 Sol", slot: "everyday" },
  { match: /qwen/i, catalogId: "qwen4-max", displayName: "Qwen 4 Max", slot: "balanced" },
  { match: /grok/i, catalogId: "grok-4-7", displayName: "Grok 4.7", slot: "everyday" },
  { match: /glm/i, catalogId: "glm-5-4", displayName: "GLM 5.4", slot: "balanced" },
];

function readJsonSafe(path) {
  try {
    if (!existsSync(path)) return null;
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

function readAntigravityPbtxt() {
  const pbtxtPath = join(process.env.ANTIGRAVITY_APP_DATA_DIR ?? join(homedir(), ".gemini", "antigravity"), "antigravity_state.pbtxt");
  try {
    if (!existsSync(pbtxtPath)) return null;
    const raw = readFileSync(pbtxtPath, "utf8");
    const m = /last_selected_agent_model:\s*([A-Za-z0-9_.-]+)/.exec(raw);
    return m ? { raw: m[1], path: pbtxtPath } : null;
  } catch {
    return null;
  }
}

function resolveAlias(hint) {
  if (!hint) return null;
  const text = String(hint).trim();
  for (const entry of MODEL_ALIASES) {
    if (entry.match.test(text)) return entry;
  }
  return null;
}

export function detectAntigravity({ persist = true } = {}) {
  const catalog = loadCatalog();
  const localConfig = readJsonSafe(join(REPO_ROOT, ".antigravity", "session.json"))
    ?? readJsonSafe(join(REPO_ROOT, ".antigravity", "config.json"));
  const pbtxt = readAntigravityPbtxt();

  // 1. Determine raw model hint + source
  let source = "default";
  let rawHint = null;

  const envCandidates = [
    ["REELCRAFT_MODEL", process.env.REELCRAFT_MODEL],
    ["ANTIGRAVITY_MODEL", process.env.ANTIGRAVITY_MODEL],
    ["GEMINI_MODEL", process.env.GEMINI_MODEL],
    ["ANTHROPIC_MODEL", process.env.ANTHROPIC_MODEL],
    ["OPENAI_MODEL", process.env.OPENAI_MODEL],
  ];

  for (const [key, val] of envCandidates) {
    if (val && String(val).trim()) {
      rawHint = String(val).trim();
      source = `env:${key}`;
      break;
    }
  }

  if (!rawHint && localConfig?.model) {
    rawHint = String(localConfig.model);
    source = "workspace:.antigravity";
  }

  if (!rawHint && pbtxt?.raw) {
    rawHint = pbtxt.raw;
    source = "antigravity:state.pbtxt";
  }

  if (!rawHint && process.env.ANTHROPIC_BASE_URL) {
    rawHint = "claude-opus-5-5";
    source = "env:ANTHROPIC_BASE_URL";
  }

  // 2. Match against catalog + routeModel()
  const exactCatalogModel = rawHint ? catalog.models.find((m) => m.id === rawHint) : null;
  const alias = exactCatalogModel ? null : resolveAlias(rawHint);
  const matchedCatalogId = exactCatalogModel?.id ?? alias?.catalogId ?? null;
  const matchedModel = matchedCatalogId
    ? catalog.models.find((m) => m.id === matchedCatalogId)
    : null;

  const targetSlot = localConfig?.slot
    ?? (matchedModel?.slot?.[0])
    ?? alias?.slot
    ?? "everyday";

  let routed;
  try {
    routed = routeModel({ slot: targetSlot }, catalog);
  } catch {
    routed = routeModel({ slot: "reasoning" }, catalog);
  }

  const activeCatalogModel = matchedModel ?? routed.model;
  const inputs = activeCatalogModel.inputs ?? ["text"];
  const supportsVideoInput = inputs.includes("video");

  // Lock Hemat Token mode whenever the model lacks video input (text/coding-only),
  // or by default in ReelCraft unless explicitly unlocked for footage review.
  const hematTokenLocked = !supportsVideoInput || process.env.REELCRAFT_HEMAT_TOKEN !== "0";

  const antigravityConnected = Boolean(
    process.env.ANTIGRAVITY_AGENT === "1"
    || process.env.ANTIGRAVITY_CONVERSATION_ID
    || process.env.ANTIGRAVITY_LS_ADDRESS
    || pbtxt
    || existsSync(join(REPO_ROOT, ".antigravity", "mcp.json")),
  );

  const result = {
    schema: "reelcraft/model-detection@1",
    detectedAt: new Date().toISOString(),
    antigravity: {
      connected: antigravityConnected,
      conversationId: process.env.ANTIGRAVITY_CONVERSATION_ID ?? null,
      lsAddress: process.env.ANTIGRAVITY_LS_ADDRESS ?? null,
      mcpConfigured: existsSync(join(REPO_ROOT, ".antigravity", "mcp.json")),
      rulesConfigured: existsSync(join(REPO_ROOT, ".antigravity", "rules.md")),
    },
    detection: {
      source,
      rawHint: rawHint ?? activeCatalogModel.id,
      displayName: alias?.displayName ?? activeCatalogModel.id,
      catalogId: activeCatalogModel.id,
      vendor: activeCatalogModel.vendor,
      inputs,
      supportsVideoInput,
      slot: targetSlot,
      routedModel: routed.model.id,
      routedRationale: routed.rationale,
      priceOutputPer1M: activeCatalogModel.price?.output ?? null,
    },
    pipelinePolicy: {
      mode: hematTokenLocked ? "hemat-token" : "multimodal",
      hematTokenLocked,
      reason: !supportsVideoInput
        ? `Model '${activeCatalogModel.id}' is text/coding-only (inputs: ${inputs.join(", ")}). Raw video inspection is disabled.`
        : "Hemat Token mode enabled by default: pre-processed transcript.json + registry components save >90% tokens.",
      allowRawVideoInspection: !hematTokenLocked,
      allowedInputs: ["transcript.json", "playbook", "user-assets-metadata"],
      requireRegistryComponents: true,
      registryPath: "engine/registry/",
    },
  };

  if (persist) {
    const aiveDir = join(REPO_ROOT, ".aive");
    mkdirSync(aiveDir, { recursive: true });
    writeFileSync(join(aiveDir, "DETECTED_MODEL.json"), JSON.stringify(result, null, 2) + "\n", "utf8");
  }

  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const res = detectAntigravity({ persist: true });
  process.stdout.write(JSON.stringify(res, null, 2) + "\n");
}
