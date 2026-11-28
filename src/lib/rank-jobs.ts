/**
 * Weekly rank checks (free) and competitor refreshes (paid tier, capped monthly). Run from the 15-minute cron.
 */
import { prisma } from "@/lib/prisma";
import { tenantAllowsAutoPosts } from "@/lib/auto-posts";
import { getPlacesApiKey, PlacesLimitError } from "@/lib/places";
import { checkKeywordRank, refreshCompetitors } from "@/lib/rank-tracking";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export interface RankJobResult {
  skipped?: string;
  ranksChecked: number;
  competitorsRefreshed: number;
  errors: string[];
}

export async function runRankMaintenance(options: { maxChecks?: number; maxCompetitorRefreshes?: number } = {}): Promise<RankJobResult> {
  const result: RankJobResult = { ranksChecked: 0, competitorsRefreshed: 0, errors: [] };
  if (!getPlacesApiKey()) return { ...result, skipped: "GOOGLE_PLACES_API_KEY not set" };

  const weekAgo = new Date(Date.now() - WEEK_MS);
  const planCache = new Map<string, boolean>();
  const allowed = async (tenantId: string) => {
    if (!planCache.has(tenantId)) {
      const t = await prisma.tenant.findUnique({ where: { id: tenantId } });
      planCache.set(tenantId, t ? await tenantAllowsAutoPosts(t) : false);
    }
    return planCache.get(tenantId)!;
  };

  // Free: weekly position check for every tracked phrase.
  const due = await prisma.trackedKeyword.findMany({
    where: { OR: [{ lastCheckedAt: null }, { lastCheckedAt: { lt: weekAgo } }] },
    orderBy: { lastCheckedAt: { sort: "asc", nulls: "first" } },
    take: options.maxChecks ?? 40,
  });
  for (const k of due) {
    try {
      if (!(await allowed(k.tenantId))) {
        await prisma.trackedKeyword.update({ where: { id: k.id }, data: { lastCheckedAt: new Date() } });
        continue;
      }
      await checkKeywordRank(k.id);
      result.ranksChecked++;
    } catch (err) {
      result.errors.push(`keyword ${k.id}: ${(err as Error).message}`);
      // Move it to the back of the queue so one bad phrase can't block the rest.
      await prisma.trackedKeyword.update({ where: { id: k.id }, data: { lastCheckedAt: new Date() } }).catch(() => undefined);
    }
  }

  // Paid tier: weekly competitor refresh, only for businesses that use the feature (track a phrase or
  // already loaded competitors once). Stops for the month when the free allowance is used up.
  const candidates = await prisma.googleLocation.findMany({
    where: {
      OR: [{ trackedKeywords: { some: {} } }, { competitorSnapshots: { some: {} } }],
      competitorSnapshots: { none: { fetchedAt: { gt: weekAgo } } },
      connection: { tenant: { isActive: true } },
    },
    take: options.maxCompetitorRefreshes ?? 5,
    select: { id: true, tenantId: true },
  });
  for (const loc of candidates) {
    if (!(await allowed(loc.tenantId))) continue;
    try {
      await refreshCompetitors(loc.id);
      result.competitorsRefreshed++;
    } catch (err) {
      result.errors.push(`competitors ${loc.id}: ${(err as Error).message}`);
      if (err instanceof PlacesLimitError) break;
    }
  }

  return result;
}
