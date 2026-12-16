import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { getAntigravityConfig } from "@/lib/env";
import { REPO_ROOT } from "@/lib/paths";

export const dynamic = "force-dynamic";

export interface ModelItem {
  id: string;
  name: string;
  ownedBy?: string;
  slot?: string[];
  source: "antigravity-api" | "catalog-fallback";
}

function loadFallbackCatalog(): ModelItem[] {
  const catalogPath = path.join(REPO_ROOT, "engine", "editor", "catalog", "models.json");
  if (!existsSync(catalogPath)) {
    return [{ id: "gemini-4-hydrogen", name: "Gemini 4 Hydrogen", ownedBy: "Google", source: "catalog-fallback" }];
  }
  try {
    const raw = JSON.parse(readFileSync(catalogPath, "utf8"));
    const models = Array.isArray(raw.models) ? raw.models : [];
    return models.map((m: { id: string; name?: string; vendor?: string; slot?: string[] }) => ({
      id: String(m.id),
      name: String(m.name ?? m.id),
      ownedBy: m.vendor ? String(m.vendor) : undefined,
      slot: Array.isArray(m.slot) ? m.slot : undefined,
      source: "catalog-fallback" as const,
    }));
  } catch {
    return [{ id: "gemini-4-hydrogen", name: "Gemini 4 Hydrogen", ownedBy: "Google", source: "catalog-fallback" }];
  }
}

export async function GET() {
  const { baseUrl, apiKey, defaultModel } = getAntigravityConfig();
  const endpoint = `${baseUrl}/v1/models`;

  if (apiKey) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    try {
      const res = await fetch(endpoint, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Accept: "application/json",
        },
        signal: controller.signal,
        cache: "no-store",
      });
      clearTimeout(timer);

      if (res.ok) {
        const payload = await res.json();
        const rawList = Array.isArray(payload?.data)
          ? payload.data
          : Array.isArray(payload?.models)
            ? payload.models
            : [];

        const models: ModelItem[] = rawList
          .filter((item: unknown) => Boolean(item && typeof item === "object" && "id" in item))
          .map((item: { id: string; name?: string; owned_by?: string }) => ({
            id: String(item.id),
            name: String(item.name ?? item.id),
            ownedBy: item.owned_by ? String(item.owned_by) : undefined,
            source: "antigravity-api" as const,
          }))
          .sort((a: ModelItem, b: ModelItem) => a.id.localeCompare(b.id));

        if (models.length > 0) {
          return NextResponse.json(
            {
              ok: true,
              live: true,
              configured: true,
              endpoint,
              defaultModel,
              models,
            },
            { headers: { "Cache-Control": "no-store" } },
          );
        }
      }

      const fallback = loadFallbackCatalog();
      return NextResponse.json(
        {
          ok: true,
          live: false,
          configured: true,
          endpoint,
          defaultModel,
          error: `Antigravity /v1/models returned HTTP ${res.status}`,
          models: fallback,
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    } catch (err) {
      clearTimeout(timer);
      const fallback = loadFallbackCatalog();
      return NextResponse.json(
        {
          ok: true,
          live: false,
          configured: true,
          endpoint,
          defaultModel,
          error: err instanceof Error ? err.message : "Failed to reach Antigravity /v1/models",
          models: fallback,
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    }
  }

  // No API key configured: return catalog fallback with clear status
  const fallback = loadFallbackCatalog();
  return NextResponse.json(
    {
      ok: true,
      live: false,
      configured: false,
      endpoint,
      defaultModel,
      note: "ANTIGRAVITY_API_KEY / OPENAI_API_KEY not configured; showing local catalog models.",
      models: fallback,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
