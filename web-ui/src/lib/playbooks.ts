import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { PLAYBOOKS_DIR, REPO_ROOT } from "./paths";

export interface PlaybookSummary {
  id: string;
  filename: string;
  format: "json" | "md";
  name: string;
  description: string;
  icon: string;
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
  raw: unknown;
}

function parseFrontmatter(md: string): { meta: Record<string, string | string[]>; body: string } {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(md);
  if (!match) return { meta: {}, body: md };
  const meta: Record<string, string | string[]> = {};
  for (const line of match[1].split(/\r?\n/)) {
    const idx = line.indexOf(":");
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    const val = line.slice(idx + 1).trim();
    if (val.startsWith("[") && val.endsWith("]")) {
      meta[key] = val
        .slice(1, -1)
        .split(",")
        .map((s) => s.trim().replace(/^["']|["']$/g, ""))
        .filter(Boolean);
    } else {
      meta[key] = val.replace(/^["']|["']$/g, "");
    }
  }
  return { meta, body: match[2].trim() };
}

function asArray(v: unknown): string[] {
  if (Array.isArray(v)) return v.map(String);
  if (typeof v === "string" && v.trim()) return [v.trim()];
  return [];
}

export function scanPlaybooks(): PlaybookSummary[] {
  if (!existsSync(PLAYBOOKS_DIR)) return [];
  const files = readdirSync(PLAYBOOKS_DIR)
    .filter((f) => (f.endsWith(".json") || f.endsWith(".md")) && !f.endsWith(".schema.json"))
    .sort();

  const items: PlaybookSummary[] = [];
  for (const filename of files) {
    const full = path.join(PLAYBOOKS_DIR, filename);
    const rawText = readFileSync(full, "utf8");
    const rel = `playbooks/${filename}`;

    if (filename.endsWith(".json")) {
      try {
        const j = JSON.parse(rawText);
        const camPresets = Array.isArray(j.camera?.presets)
          ? j.camera.presets.map((p: { preset?: string } | string) => (typeof p === "string" ? p : p.preset ?? "")).filter(Boolean)
          : [];
        const comps = [
          ...asArray(j.components?.captions),
          ...asArray(j.components?.text),
          ...asArray(j.components?.motion),
          ...asArray(j.components?.blocks),
        ];
        const recipes = Array.isArray(j.motionRecipes)
          ? j.motionRecipes.map((r: { recipe?: string } | string) => (typeof r === "string" ? r : r.recipe ?? "")).filter(Boolean)
          : [];
        items.push({
          id: String(j.id ?? filename.replace(/\.json$/, "")),
          filename,
          format: "json",
          name: String(j.name ?? filename),
          description: String(j.description ?? ""),
          icon: String(j.icon ?? "auto_awesome"),
          accent: String(j.accent ?? "#8ab4f8"),
          tags: asArray(j.tags),
          ratio: String(j.format?.ratio ?? "16:9"),
          fps: Number(j.format?.fps ?? 30),
          cameraDefault: String(j.camera?.default ?? "static"),
          cameraPresets: camPresets,
          components: comps,
          motionRecipes: recipes,
          transitionDefault: j.transitions?.default
            ? `${j.transitions.default.type ?? "crossfade"} ${j.transitions.default.duration ?? 0.3}s`
            : "crossfade 0.3s",
          captionsStyle: String(j.captions?.style ?? "rail"),
          gradePreset: String(j.grade?.preset ?? "clean-studio"),
          relativePath: rel,
          raw: j,
        });
      } catch {
        // skip malformed json
      }
    } else {
      const { meta, body } = parseFrontmatter(rawText);
      const titleMatch = /^#\s+(.+)$/m.exec(body);
      items.push({
        id: String(meta.id ?? filename.replace(/\.md$/, "")),
        filename,
        format: "md",
        name: String(meta.name ?? titleMatch?.[1] ?? filename.replace(/\.md$/, "")),
        description: String(meta.description ?? body.split(/\r?\n\r?\n/)[0]?.slice(0, 180) ?? ""),
        icon: String(meta.icon ?? "description"),
        accent: String(meta.accent ?? "#fdd663"),
        tags: asArray(meta.tags),
        ratio: String(meta.ratio ?? "16:9"),
        fps: Number(meta.fps ?? 30),
        cameraDefault: String(meta.camera_default ?? "static"),
        cameraPresets: asArray(meta.camera_presets),
        components: asArray(meta.components),
        motionRecipes: asArray(meta.motion_recipes),
        transitionDefault: String(meta.transition_default ?? "crossfade 0.2s"),
        captionsStyle: String(meta.captions_style ?? "rail"),
        gradePreset: String(meta.grade ?? "clean-studio"),
        relativePath: rel,
        raw: { frontmatter: meta, markdown: body },
      });
    }
  }
  return items;
}

export interface PlaybookReferenceDoc {
  filename: string;
  relativePath: string;
  content: string;
}

export interface TextMotionPreset {
  id: string;
  name: string;
  motionEffect:
    | "modern-bold"
    | "editorial-mix"
    | "kinetic-highlight"
    | "pop"
    | "fade-slide"
    | "kinetic-type"
    | "highlight-karaoke"
    | "glow-pulse"
    | "blur-reveal"
    | "dual-weight";
  font: string;
  fontSize: number;
  primaryColor: string;
  highlightColor: string;
  outlineColor: string;
  outlineWidth: number;
  accent: string;
  position: "bottom" | "center" | "top";
  safeZoneY: string;
  description: string;
}

/**
 * Parse presets from `playbook/text_motion.md` (`### <Preset Name>` sections with `- key: value` bullets).
 */
export function parseTextMotionPresets(): TextMotionPreset[] {
  const candidates = [
    path.join(REPO_ROOT, "playbook", "caption_styles.md"),
    path.join(REPO_ROOT, "playbook", "text_motion.md"),
    path.join(PLAYBOOKS_DIR, "text_motion.md"),
  ];
  const file = candidates.find((p) => existsSync(p));
  if (!file) return [];

  const raw = readFileSync(file, "utf8");
  const sections = raw.split(/^###\s+/m).slice(1);
  const presets: TextMotionPreset[] = [];

  for (const sec of sections) {
    const lines = sec.split(/\r?\n/);
    const heading = (lines[0] ?? "").trim();
    if (!heading) continue;
    const kv: Record<string, string> = {};
    for (const line of lines.slice(1)) {
      const m = /^-\s*([A-Za-z0-9_]+)\s*:\s*(.+)$/.exec(line.trim());
      if (m) kv[m[1]] = m[2].trim();
    }
    if (!kv.id && !kv.motionEffect) continue;
    const effect = (
      [
        "modern-bold",
        "editorial-mix",
        "kinetic-highlight",
        "pop",
        "fade-slide",
        "kinetic-type",
        "highlight-karaoke",
        "glow-pulse",
        "blur-reveal",
        "dual-weight",
      ].includes(kv.motionEffect ?? "")
        ? kv.motionEffect
        : "modern-bold"
    ) as TextMotionPreset["motionEffect"];
    presets.push({
      id: kv.id || heading.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
      name: kv.name || heading,
      motionEffect: effect,
      font: kv.font || "Inter",
      fontSize: Number(kv.fontSize) || 52,
      primaryColor: kv.primaryColor || "#FFFFFF",
      highlightColor: kv.highlightColor || "#FC9301",
      outlineColor: kv.outlineColor || "#000000",
      outlineWidth: kv.outlineWidth !== undefined ? Number(kv.outlineWidth) : 0,
      accent: kv.accent || kv.highlightColor || "#FC9301",
      position: (["bottom", "center", "top"].includes(kv.position ?? "") ? kv.position : "bottom") as
        | "bottom"
        | "center"
        | "top",
      safeZoneY: kv.safeZoneY || "62%-72%",
      description: kv.description || "",
    });
  }
  return presets;
}

/**
 * Load all styling reference files from `playbook/` (and `playbooks/` if present)
 * for auto-prompting full video text motion + motion graphics.
 */
export interface MotionGraphicStylePreset {
  id: "smooth-split" | "locked-split";
  name: string;
  description: string;
  relativePath: string;
}

export function parseMotionGraphicStyles(): MotionGraphicStylePreset[] {
  return [
    {
      id: "smooth-split",
      name: "Smooth Split",
      description:
        "Panel Split-Demo dinamis (43.75% atas) dengan transisi ease_in_out_cubic, face-anchored camera zoom, dan theme Light/Dark.",
      relativePath: "playbook/motion_graphics/smooth_split.md",
    },
    {
      id: "locked-split",
      name: "Locked Split",
      description:
        "Locked 50:50 Dark Tech Split-Screen (y = 960), obsidian blueprint + ambient glow, persistent footer bar, & static talking-head.",
      relativePath: "playbook/motion_graphics/locked_split.md",
    },
  ];
}

export function loadAllPlaybookReferences(motionGraphicStyle: "smooth-split" | "locked-split" = "smooth-split"): PlaybookReferenceDoc[] {
  const mgFile =
    motionGraphicStyle === "locked-split"
      ? path.join(REPO_ROOT, "playbook", "motion_graphics", "locked_split.md")
      : path.join(REPO_ROOT, "playbook", "motion_graphics", "smooth_split.md");
  const modularCandidates = [
    path.join(REPO_ROOT, "playbook", "shared", "consistent_tactile_motion_guidelines.md"),
    path.join(REPO_ROOT, "playbook", "caption_styles.md"),
    existsSync(mgFile) ? mgFile : path.join(REPO_ROOT, "playbook", "motion_graphics", "default.md"),
    path.join(REPO_ROOT, "playbook", "content_pacing.md"),
  ];
  const hasModular = existsSync(modularCandidates[0]) && existsSync(modularCandidates[1]);
  if (hasModular) {
    return modularCandidates
      .filter((p) => existsSync(p))
      .map((full) => ({
        filename: path.basename(full),
        relativePath: path.relative(REPO_ROOT, full).split(path.sep).join("/"),
        content: readFileSync(full, "utf8"),
      }));
  }

  const dirs = [path.join(REPO_ROOT, "playbook"), path.join(REPO_ROOT, "playbooks")];
  const seen = new Set<string>();
  const docs: PlaybookReferenceDoc[] = [];

  for (const dir of dirs) {
    if (!existsSync(dir)) continue;
    const files = readdirSync(dir)
      .filter((f) => (f.endsWith(".json") || f.endsWith(".md")) && !f.endsWith(".schema.json"))
      .sort();

    for (const filename of files) {
      const full = path.join(dir, filename);
      if (seen.has(full)) continue;
      seen.add(full);
      try {
        docs.push({
          filename,
          relativePath: path.relative(REPO_ROOT, full).split(path.sep).join("/"),
          content: readFileSync(full, "utf8"),
        });
      } catch {
        // skip unreadable file
      }
    }
  }
  return docs;
}
