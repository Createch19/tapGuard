import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { runAutoPostCycle } from "@/lib/auto-posts";
import { runGrowthMaintenance } from "@/lib/growth-jobs";
import { runRankMaintenance } from "@/lib/rank-jobs";

export const dynamic = "force-dynamic";
// Writing drafts calls Gemini for several locations, which can take a while.
export const maxDuration = 300;

/**
 * Called by a scheduler (e.g. a Coolify Scheduled Task) every 15 minutes.
 * Publishes due Google posts, writes weekly drafts, syncs Google data daily, records weekly profile scores,
 * and checks keyword ranks / competitors weekly.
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
  // Each job runs on its own, so a problem in one never stops the other.
  let posts: Awaited<ReturnType<typeof runAutoPostCycle>> | null = null;
  let growth: Awaited<ReturnType<typeof runGrowthMaintenance>> | null = null;
  const errors: string[] = [];
  try {
    posts = await runAutoPostCycle();
  } catch (err) {
    console.error("[cron/posts] post cycle failed:", err);
    errors.push(`posts: ${(err as Error).message}`);
  }
  try {
    growth = await runGrowthMaintenance();
  } catch (err) {
    console.error("[cron/posts] growth maintenance failed:", err);
    errors.push(`growth: ${(err as Error).message}`);
  }
  let ranks: Awaited<ReturnType<typeof runRankMaintenance>> | null = null;
  try {
    ranks = await runRankMaintenance();
  } catch (err) {
    console.error("[cron/posts] rank maintenance failed:", err);
    errors.push(`ranks: ${(err as Error).message}`);
  }
  return NextResponse.json(
    { success: errors.length === 0, ...(posts || {}), growth, ranks, jobErrors: errors },
    { status: errors.length === 0 ? 200 : 500 }
  );
}
