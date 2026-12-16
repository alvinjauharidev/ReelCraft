import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { REPO_ROOT } from "./paths";
import { SFX_MASTER_PROMPT_RULE } from "./sfx";

const STOPWORDS = new Set([
  "yang", "dan", "di", "ke", "dari", "ini", "itu", "untuk", "dengan", "pada",
  "adalah", "akan", "bisa", "dapat", "juga", "atau", "karena", "jadi", "kalau",
  "jika", "saat", "ketika", "agar", "supaya", "lebih", "sangat", "sekali", "kita",
  "kami", "saya", "aku", "kamu", "anda", "mereka", "nya", "the", "and", "for",
  "with", "that", "this", "from", "your", "you", "are", "was", "have", "has",
]);

export function loadMasterPromptGuideline(): string {
  const p = path.join(REPO_ROOT, "Style Guideline", "masterprompt.md");
  return existsSync(p) ? readFileSync(p, "utf8") : "";
}

export interface TopicAgnosticCueSummary {
  kind: "metric" | "comparison" | "checklist" | "highlight";
  highlight: string;
  label: string;
  subLabel: string;
  negativeText?: string;
  positiveText?: string;
  items?: string[];
}

export function extractTopicAgnosticCueFromText(rawText: string, index = 0): TopicAgnosticCueSummary {
  const clean = rawText.replace(/\s+/g, " ").trim();
  const words = clean.split(" ").filter(Boolean);

  const significant = words.filter((w) => !STOPWORDS.has(w.toLowerCase().replace(/[^a-z0-9]/gi, "")));
  const labelWords = (significant.length >= 2 ? significant : words).slice(0, 3);
  const label = (labelWords.join(" ") || `POIN ${index + 1}`).toUpperCase();
  const subLabel = words.slice(0, 5).join(" ") || label;

  // 1. Metric / Claim with numbers
  const metricMatch = clean.match(/(?:rp\.?\s*\d[\d.,]*|\d+(?:[.,]\d+)?\s*(?:%|x|kali|jam|menit|detik|hari|bulan|tahun|rb|ribu|jt|juta|miliar|k|m))/i);
  if (metricMatch) {
    return {
      kind: "metric",
      highlight: metricMatch[0].trim(),
      label,
      subLabel,
    };
  }

  // 2. Comparison (Sebelum vs Sesudah / Salah vs Benar)
  const compMatch = clean.match(/(.+?)\s+(?:vs\.?|dibanding(?:kan)?|daripada|bukan|menjadi|ke)\s+(.+)/i);
  if (compMatch) {
    const left = compMatch[1].trim().split(/\s+/).slice(-3).join(" ");
    const right = compMatch[2].trim().split(/\s+/).slice(0, 3).join(" ");
    return {
      kind: "comparison",
      highlight: `${left} → ${right}`,
      label,
      subLabel,
      negativeText: left,
      positiveText: right,
    };
  }

  // 3. Steps / Checklist
  if (/(?:pertama|kedua|ketiga|langkah|cara|tips|poin|\b[1-3]\.)/i.test(clean)) {
    const chunks = clean
      .split(/[,;]+|\s+(?:lalu|kemudian|dan)\s+/i)
      .map((s) => s.trim().split(/\s+/).slice(0, 4).join(" "))
      .filter(Boolean)
      .slice(0, 3);
    return {
      kind: "checklist",
      highlight: `${Math.max(2, chunks.length || 3)} POIN`,
      label,
      subLabel,
      items: chunks.length > 0 ? chunks : [subLabel],
    };
  }

  // 4. General Keyword Highlight
  const keyWord = (significant[0] || words[0] || `POIN ${index + 1}`).replace(/[^\p{L}\p{N}%+-]/gu, "");
  return {
    kind: "highlight",
    highlight: keyWord.toUpperCase() || label,
    label,
    subLabel,
  };
}

export function buildMasterSystemPrompt(params: {
  roleHeader: string;
  playbookContent: string;
  enableSfx: boolean;
  schemaBlock: string;
  extraRules?: string[];
}): string {
  const masterPrompt = loadMasterPromptGuideline();
  const { roleHeader, playbookContent, enableSfx, schemaBlock, extraRules = [] } = params;

  return [
    roleHeader,
    "",
    masterPrompt ? "=== MASTER PROMPT (TOPIC-AGNOSTIC GENERAL MOTION DIRECTOR) ===" : "",
    masterPrompt,
    masterPrompt ? "=== END MASTER PROMPT ===" : "",
    "",
    "=== GENERAL MOTION DIRECTOR RULES (MANDATORY) ===",
    "1) TOPIC-AGNOSTIC: NEVER use hardcoded example strings (e.g., never output '100% AI WORKFLOW', 'Locked 50:50', 'Sync Captions', 'KEY INSIGHT', 'ai_video_edit', or 'HERMES'). Every title, badge, highlight, metric, and checklist item MUST be dynamically derived from the user's `captions`.",
    "2) SENTENCE-TO-COMPONENT MAPPING:",
    "   - Sentence with numbers / percentages / claims -> Metric / Highlight Card (`highlight` = extracted metric, `subLabel` = 2-5 word insight).",
    "   - Sentence with comparison (before vs after / wrong vs right) -> Comparison Cards (`negativeText` with `✕` -> `positiveText` with `✓`).",
    "   - Sentence with steps / list / sequential points -> Staggered Checklist Card (2-3 concise items, 2-5 words each).",
    "3) STRICT 1:1 CAPTION MAPPING: Keep `textMotion.events` synced 1:1 with user `captions` timestamps.",
    enableSfx
      ? `4) MICRO-SFX SCORING (enable_sfx = true):\n${SFX_MASTER_PROMPT_RULE}\nAlso include an optional top-level \`"sfx_events"\` array of \`{ "start": float, "sfx_cue": "whoosh_soft"|"pop_soft"|"click_soft", "pitch": float }\` synced to every animation beat.`
      : "",
    ...extraRules,
    "",
    playbookContent ? "=== PLAYBOOK / STYLE GUIDELINE ===" : "",
    playbookContent,
    playbookContent ? "=== END PLAYBOOK ===" : "",
    "",
    schemaBlock,
  ]
    .filter(Boolean)
    .join("\n");
}
