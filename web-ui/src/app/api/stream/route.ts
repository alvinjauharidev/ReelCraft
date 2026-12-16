import { NextRequest } from "next/server";
import { ENGINE_URL, safeId } from "@/lib/paths";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const session = safeId(req.nextUrl.searchParams.get("session") ?? "default", "default");
  const upstreamUrl = `${ENGINE_URL}/sessions/${encodeURIComponent(session)}/events`;

  const controller = new AbortController();
  req.signal.addEventListener("abort", () => controller.abort());

  try {
    const upstream = await fetch(upstreamUrl, {
      headers: { Accept: "text/event-stream" },
      signal: controller.signal,
      cache: "no-store",
    });

    if (!upstream.ok || !upstream.body) {
      return new Response(
        `event: error\ndata: ${JSON.stringify({ message: `AIVE engine returned ${upstream.status}` })}\n\n`,
        {
          status: 200,
          headers: {
            "Content-Type": "text/event-stream; charset=utf-8",
            "Cache-Control": "no-store, no-transform",
            Connection: "keep-alive",
            "X-Accel-Buffering": "no",
          },
        },
      );
    }

    return new Response(upstream.body, {
      status: 200,
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-store, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (err) {
    return new Response(
      `event: error\ndata: ${JSON.stringify({ message: err instanceof Error ? err.message : "SSE proxy unreachable" })}\n\n`,
      {
        status: 200,
        headers: {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-store, no-transform",
        },
      },
    );
  }
}
