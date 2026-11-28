/**
 * Background jobs that keep the growth report fresh. Run from the same 15-minute cron as Google posts.
 *
 * - Daily Google sync: pulls reviews, photos, posts and performance metrics for each live Google connection
 *   once a day (a few connections per run, so one run never takes too long).
 * - Weekly profile score: records a profile audit score at least once a week for every location, so the
 *   "Growth in score" chart has a point for every week even when nobody opens the dashboard.
 */
import { prisma } from "@/lib/prisma";
import { syncGoogleBusinessData } from "@/lib/google-sync";
import { computeProfileAuditScore } from "@/lib/profile-audit";
import { tenantAllowsAutoPosts } from "@/lib/auto-posts";

const SYNC_EVERY_MS = 20 * 60 * 60 * 1000;
const SCORE_EVERY_MS = 7 * 24 * 60 * 60 * 1000;

export interface MaintenanceResult {
  synced: number;
  syncErrors: string[];
  scored: number;
}

export async function runGrowthMaintenance(options: { maxSyncs?: number; maxScores?: number } = {}): Promise<MaintenanceResult> {
  const result: MaintenanceResult = { synced: 0, syncErrors: [], scored: 0 };
  const now = Date.now();

  // ── Daily Google sync (live connections only) ──
  const due = await prisma.googleProfileConnection.findMany({
    where: {
      NOT: { accessToken: { startsWith: "ya29.simulated" } },
      OR: [{ lastSyncedAt: null }, { lastSyncedAt: { lt: new Date(now - SYNC_EVERY_MS) } }],
      tenant: { isActive: true },
    },
    orderBy: { lastSyncedAt: { sort: "asc", nulls: "first" } },
    take: options.maxSyncs ?? 3,
    include: { tenant: { select: { id: true, plan: true, isActive: true } } },
  });

  for (const conn of due) {
    try {
      if (!(await tenantAllowsAutoPosts(conn.tenant))) {
        // Plan without Google Hub: mark as checked so it isn't retried every 15 minutes.
        await prisma.googleProfileConnection.update({ where: { id: conn.id }, data: { lastSyncedAt: new Date() } });
        continue;
      }
      await syncGoogleBusinessData(conn.tenantId);
      result.synced++;
    } catch (err) {
      result.syncErrors.push(`tenant ${conn.tenantId}: ${(err as Error).message}`);
      // Still move it to the back of the queue, so one broken connection can't block the others.
      await prisma.googleProfileConnection
        .update({ where: { id: conn.id }, data: { lastSyncedAt: new Date() } })
        .catch(() => undefined);
    }
  }

  // ── Weekly profile score ──
  const locations = await prisma.googleLocation.findMany({
    where: {
      connection: { tenant: { isActive: true } },
      auditScores: { none: { auditedAt: { gt: new Date(now - SCORE_EVERY_MS) } } },
    },
    take: options.maxScores ?? 10,
    select: { id: true, tenantId: true },
  });
  for (const loc of locations) {
    try {
      await computeProfileAuditScore(loc.id, loc.tenantId);
      result.scored++;
    } catch (err) {
      console.warn(`[growth] profile score failed for location ${loc.id}:`, err);
    }
  }

  return result;
}
