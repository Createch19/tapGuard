import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { runAutoPostCycle } from "@/lib/auto-posts";

export const dynamic = "force-dynamic";
// Writing drafts calls Gemini for several locations, which can take a while.
export const maxDuration = 300;

/**
 * Called by a scheduler (e.g. a Coolify Scheduled Task) every 15 minutes.
 * Publishes due Google posts and writes weekly drafts.
 * Requires CRON_SECRET (16+ characters) in the x-cron-secret header or as a Bearer token.
 */
function isAuthorized(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) return false;
  const header =
    req.headers.get("x-cron-secret") ||
    req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ||
    "";
  const provided = Buffer.from(header);
  const expected = Buffer.from(secret);
  return provided.length === expected.length && timingSafeEqual(provided, expected);
}

export async function POST(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const result = await runAutoPostCycle();
    return NextResponse.json({ success: true, ...result });
  } catch (err) {
    console.error("[cron/posts] failed:", err);
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
