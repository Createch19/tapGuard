import { NextRequest, NextResponse } from "next/server";
import { requireTenantUser } from "@/lib/auth-utils";
import { prisma } from "@/lib/prisma";
import { tenantAllowsAutoPosts } from "@/lib/auto-posts";
import { getPlacesUsage, PlacesLimitError, PlacesNotConfiguredError } from "@/lib/places";
import {
  checkKeywordRank,
  cleanKeyword,
  getRankingsOverview,
  MAX_KEYWORDS,
  refreshCompetitors,
} from "@/lib/rank-tracking";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const MANUAL_CHECK_GAP_MS = 6 * 60 * 60 * 1000;

function rethrowRedirect(err: unknown) {
  const e = err as { message?: string; digest?: string };
  if (e?.message === "NEXT_REDIRECT" || e?.digest?.startsWith?.("NEXT_REDIRECT")) throw err;
}

function friendly(err: unknown): { message: string; status: number } {
  if (err instanceof PlacesLimitError || err instanceof PlacesNotConfiguredError) {
    return { message: err.message, status: 409 };
  }
  return { message: (err as Error).message || "Something went wrong.", status: 502 };
}

export async function GET() {
  try {
    const { tenantId } = await requireTenantUser();
    const [overview, usage] = await Promise.all([getRankingsOverview(tenantId), getPlacesUsage()]);
    return NextResponse.json({ ...overview, usage });
  } catch (err) {
    rethrowRedirect(err);
    console.error("GET /api/dashboard/google/rankings error:", err);
    return NextResponse.json({ error: "Could not load rankings." }, { status: 500 });
  }
}

/**
 * Actions: add_keyword, remove_keyword, check_keyword, check_all, refresh_competitors, set_competitor_query.
 */
export async function POST(request: NextRequest) {
  try {
    const { tenantId } = await requireTenantUser();
    const body = await request.json().catch(() => ({}));
    const tenant = await prisma.tenant.findUnique({ where: { id: tenantId } });
    if (!tenant || !(await tenantAllowsAutoPosts(tenant))) {
      return NextResponse.json({ error: "Your plan does not include rank tracking." }, { status: 403 });
    }
    const loc = await prisma.googleLocation.findFirst({
      where: { tenantId },
      orderBy: [{ isPrimaryBranch: "desc" }, { createdAt: "asc" }],
    });
    if (!loc) return NextResponse.json({ error: "Connect Google first." }, { status: 400 });

    const action = body.action;

    if (action === "add_keyword") {
      const keyword = cleanKeyword(body.keyword);
      if (!keyword) return NextResponse.json({ error: "Enter a search phrase (2–80 characters)." }, { status: 400 });
      const count = await prisma.trackedKeyword.count({ where: { locationId: loc.id } });
      if (count >= MAX_KEYWORDS) {
        return NextResponse.json({ error: `You can track up to ${MAX_KEYWORDS} phrases. Remove one first.` }, { status: 400 });
      }
      const existing = await prisma.trackedKeyword.findUnique({
        where: { locationId_keyword: { locationId: loc.id, keyword } },
      });
      if (existing) return NextResponse.json({ error: "You're already tracking that phrase." }, { status: 400 });
      const kw = await prisma.trackedKeyword.create({ data: { tenantId, locationId: loc.id, keyword } });
      // Check straight away so the owner sees a position (free: IDs-only search).
      try {
        const r = await checkKeywordRank(kw.id);
        return NextResponse.json({
          success: true,
          message: r.position ? `Added. You're #${r.position} for "${keyword}".` : `Added. You're not in Google's top 20 for "${keyword}" yet.`,
        });
      } catch (err) {
        return NextResponse.json({ success: true, warning: true, message: `Added, but the first check failed: ${friendly(err).message}` });
      }
    }

    if (action === "remove_keyword") {
      const r = await prisma.trackedKeyword.deleteMany({ where: { id: String(body.keywordId || ""), locationId: loc.id } });
      return NextResponse.json(r.count ? { success: true, message: "Phrase removed." } : { error: "Not found" }, { status: r.count ? 200 : 404 });
    }

    if (action === "check_keyword" || action === "check_all") {
      const where =
        action === "check_keyword" ? { id: String(body.keywordId || ""), locationId: loc.id } : { locationId: loc.id };
      const keywords = await prisma.trackedKeyword.findMany({ where });
      if (keywords.length === 0) return NextResponse.json({ error: "No phrases to check." }, { status: 400 });
      const recent = keywords.filter((k) => k.lastCheckedAt && Date.now() - k.lastCheckedAt.getTime() < MANUAL_CHECK_GAP_MS);
      const toCheck = keywords.filter((k) => !recent.includes(k));
      if (toCheck.length === 0) {
        return NextResponse.json(
          { error: "Already checked in the last 6 hours. Positions also update automatically every week." },
          { status: 429 }
        );
      }
      let checked = 0;
      const errors: string[] = [];
      for (const k of toCheck) {
        try {
          await checkKeywordRank(k.id);
          checked++;
        } catch (err) {
          errors.push(friendly(err).message);
        }
      }
      if (checked === 0) return NextResponse.json({ error: errors[0] || "Check failed." }, { status: 502 });
      return NextResponse.json({
        success: true,
        warning: errors.length > 0 || recent.length > 0,
        message: `Checked ${checked} phrase${checked === 1 ? "" : "s"}.${
          recent.length ? ` ${recent.length} skipped (checked in the last 6 hours).` : ""
        }${errors.length ? ` ${errors.length} failed: ${errors[0]}` : ""}`,
      });
    }

    if (action === "set_competitor_query") {
      const q = typeof body.query === "string" ? body.query.replace(/\s+/g, " ").trim().slice(0, 80) : "";
      await prisma.googleLocation.update({ where: { id: loc.id }, data: { competitorQuery: q || null } });
      return NextResponse.json({ success: true, message: "Saved. Click Refresh to load competitors for it." });
    }

    if (action === "refresh_competitors") {
      try {
        const list = await refreshCompetitors(loc.id, { manual: true });
        return NextResponse.json({
          success: true,
          message: `Found ${list.filter((c) => !c.isSelf).length} businesses nearby.`,
        });
      } catch (err) {
        const f = friendly(err);
        return NextResponse.json({ error: f.message }, { status: f.status === 502 && /24 hours/.test(f.message) ? 429 : f.status });
      }
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (err) {
    rethrowRedirect(err);
    console.error("POST /api/dashboard/google/rankings error:", err);
    return NextResponse.json({ error: "Could not complete that action." }, { status: 500 });
  }
}
