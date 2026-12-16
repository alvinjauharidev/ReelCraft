import { NextResponse } from "next/server";
import { parseMotionGraphicStyles, parseTextMotionPresets, scanPlaybooks } from "@/lib/playbooks";

export const dynamic = "force-dynamic";

export async function GET() {
  const playbooks = scanPlaybooks();
  const textMotionPresets = parseTextMotionPresets();
  const motionGraphicStyles = parseMotionGraphicStyles();
  return NextResponse.json(
    { ok: true, playbooks, textMotionPresets, motionGraphicStyles },
    { headers: { "Cache-Control": "no-store" } },
  );
}
