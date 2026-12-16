import { NextRequest, NextResponse } from "next/server";
import { ENGINE_URL, safeId } from "@/lib/paths";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const id = safeId(req.nextUrl.searchParams.get("id") ?? "default", "default");
  try {
    const res = await fetch(`${ENGINE_URL}/sessions/${encodeURIComponent(id)}`, { cache: "no-store" });
    if (!res.ok) {
      const body = await res.json().catch(() => ({ error: "not_found" }));
      return NextResponse.json(body, { status: res.status });
    }
    return NextResponse.json(await res.json(), { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return NextResponse.json(
      { error: "engine_offline", message: err instanceof Error ? err.message : "Engine offline" },
      { status: 502 },
    );
  }
}
