/**
 * Growth dashboard and monthly report data.
 *
 * Everything here is real data already stored by TapGenie: Google performance metrics (synced from the
 * Business Profile Performance API), reviews, posts, photos, profile audit scores, and NFC/QR tap events.
 * Nothing is estimated or made up; when there is no data the numbers are 0 / null and the UI says so.
 *
 * Weeks are Monday–Sunday and months are calendar months, both in India time.
 */
import { prisma } from "@/lib/prisma";
import { addDaysToKey, istDateKey, istToDate, istWeekStart } from "@/lib/auto-posts";

/** Recommended weekly targets when the owner hasn't set auto posts. */
const DEFAULT_POSTS_PER_WEEK = 2;
const PHOTOS_PER_WEEK = 3;

const REVIEW_OUTCOMES = ["REDIRECTED", "DIRECT_REDIRECT", "REVIEW_COPIED"] as const;

export interface MetricCompare {
  current: number;
  previous: number;
  /** Percent change, or null when there is nothing to compare with. */
  changePercent: number | null;
}

export interface TrackerRow {
  id: "AUTO_POSTS_APPROVED" | "POSTS_PUBLISHED" | "PHOTOS_ADDED" | "REVIEW_REPLIES";
  label: string;
  target: number;
  achieved: number;
  pending: number;
  hint?: string;
}

export interface GrowthData {
  generatedAt: string;
  hasGoogle: boolean;
  locationTitle: string | null;
  lastSyncedAt: string | null;
  week: { start: string; end: string; rows: TrackerRow[] };
  last30: {
    views: MetricCompare;
    searchViews: number;
    mapsViews: number;
    calls: MetricCompare;
    directions: MetricCompare;
    websiteClicks: MetricCompare;
    newReviews: MetricCompare;
    taps: MetricCompare;
    sentToGoogle: MetricCompare;
    privateFeedback: MetricCompare;
    daily: Array<{ date: string; views: number; actions: number }>;
    latestDataDate: string | null;
  };
  reviews: { averageRating: number | null; total: number; unreplied: number };
  score: {
    current: number | null;
    previous: number | null;
    auditedAt: string | null;
    weekly: Array<{ week: string; score: number }>;
  };
  month: {
    key: string;
    label: string;
    previousLabel: string;
    summary: Array<{ id: string; label: string } & MetricCompare>;
    weeks: Array<{
      label: string;
      start: string;
      postsTarget: number;
      postsDone: number;
      photosTarget: number;
      photosDone: number;
    }>;
    viewsByMonth: Array<{ month: string; label: string; views: number; actions: number }>;
    scoreByMonth: Array<{ month: string; label: string; score: number | null }>;
  };
}

// ─── Small helpers ─────────────────────────────────────────

function compare(current: number, previous: number): MetricCompare {
  return {
    current,
    previous,
    changePercent: previous > 0 ? Math.round(((current - previous) / previous) * 1000) / 10 : null,
  };
}

function monthKeyOf(date: Date): string {
  return istDateKey(date).slice(0, 7);
}

function shiftMonthKey(key: string, delta: number): string {
  const [y, m] = key.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function monthLabel(key: string, withYear = true): string {
  const [y, m] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-IN", {
    timeZone: "UTC",
    month: "short",
    ...(withYear ? { year: "numeric" } : {}),
  });
}

/** India-time start of a month as a moment. */
function monthStart(key: string): Date {
  return istToDate(`${key}-01`, "00:00");
}

/** Calendar-date range for @db.Date columns (stored as UTC midnight). */
function monthDateRange(key: string): { gte: Date; lt: Date } {
  const [y, m] = key.split("-").map(Number);
  return { gte: new Date(Date.UTC(y, m - 1, 1)), lt: new Date(Date.UTC(y, m, 1)) };
}

function utcDay(daysAgo: number): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - daysAgo));
}

type PerfRow = {
  date: Date;
  searchImpressions: number;
  mapsImpressions: number;
  callClicks: number;
  websiteClicks: number;
  directionsRequests: number;
};

function sumPerf(rows: PerfRow[]) {
  return rows.reduce(
    (acc, r) => {
      acc.search += r.searchImpressions;
      acc.maps += r.mapsImpressions;
      acc.calls += r.callClicks;
      acc.website += r.websiteClicks;
      acc.directions += r.directionsRequests;
      return acc;
    },
    { search: 0, maps: 0, calls: 0, website: 0, directions: 0 }
  );
}

// ─── Main ──────────────────────────────────────────────────

export async function getGrowthData(tenantId: string, monthParam?: string | null): Promise<GrowthData> {
  const now = new Date();
  const currentMonthKey = monthKeyOf(now);
  const monthKey =
    monthParam && /^\d{4}-\d{2}$/.test(monthParam) && monthParam <= currentMonthKey ? monthParam : currentMonthKey;
  const prevMonthKey = shiftMonthKey(monthKey, -1);

  const location = await prisma.googleLocation.findFirst({
    where: { tenantId },
    orderBy: [{ isPrimaryBranch: "desc" }, { createdAt: "asc" }],
    include: { connection: { select: { lastSyncedAt: true } }, autoPostSetting: true },
  });
  const locationId = location?.id ?? "00000000-0000-0000-0000-000000000000";

  const postsTarget =
    location?.autoPostSetting?.enabled && location.autoPostSetting.postDays.length > 0
      ? location.autoPostSetting.postDays.length
      : DEFAULT_POSTS_PER_WEEK;

  // ── This week's tracker ──
  const weekStartKey = istWeekStart(now);
  const weekFrom = istToDate(weekStartKey, "00:00");
  const weekTo = istToDate(addDaysToKey(weekStartKey, 7), "00:00");
  const inWeek = { gte: weekFrom, lt: weekTo };

  const [autoApproved, postsPublished, photosAdded, newReviewsWeek, repliesWeek, unreplied] = await Promise.all([
    prisma.googlePost.count({
      where: { locationId, source: "AUTO", status: { in: ["APPROVED", "PUBLISHING", "PUBLISHED"] }, scheduledAt: inWeek },
    }),
    prisma.googlePost.count({ where: { locationId, status: "PUBLISHED", publishedAt: inWeek } }),
    prisma.googleMediaItem.count({ where: { locationId, isCustomerUser: false, createdAt: inWeek } }),
    prisma.googleReview.count({ where: { locationId, reviewCreatedAt: inWeek } }),
    prisma.googleReview.count({ where: { locationId, replyComment: { not: null }, replyUpdatedAt: inWeek } }),
    prisma.googleReview.count({ where: { locationId, replyComment: null } }),
  ]);

  const autoOn = Boolean(location?.autoPostSetting?.enabled);
  const rows: TrackerRow[] = [
    {
      id: "AUTO_POSTS_APPROVED",
      label: "AI posts approved",
      target: autoOn ? postsTarget : 0,
      achieved: autoApproved,
      pending: autoOn ? Math.max(postsTarget - autoApproved, 0) : 0,
      hint: autoOn ? undefined : "Turn on auto posts to get weekly AI drafts",
    },
    {
      id: "POSTS_PUBLISHED",
      label: "Google posts published",
      target: postsTarget,
      achieved: postsPublished,
      pending: Math.max(postsTarget - postsPublished, 0),
    },
    {
      id: "PHOTOS_ADDED",
      label: "New photos on Google",
      target: PHOTOS_PER_WEEK,
      achieved: photosAdded,
      pending: Math.max(PHOTOS_PER_WEEK - photosAdded, 0),
    },
    {
      id: "REVIEW_REPLIES",
      label: "Review replies",
      target: newReviewsWeek,
      achieved: repliesWeek,
      pending: unreplied,
      hint: "Target = new reviews this week; pending = all reviews still without a reply",
    },
  ];

  // ── Last 30 days vs the 30 before ──
  const perfRows: PerfRow[] = location
    ? await prisma.googlePerformanceDaily.findMany({
        where: { locationId, date: { gte: utcDay(59) } },
        orderBy: { date: "asc" },
      })
    : [];
  const latest = perfRows.length ? perfRows[perfRows.length - 1].date : null;
  // Google publishes metrics a few days late, so count back from the latest day Google has data for.
  const anchor = latest ? latest.getTime() : Date.now();
  const cur = perfRows.filter((r) => r.date.getTime() > anchor - 30 * 86400000);
  const prev = perfRows.filter(
    (r) => r.date.getTime() <= anchor - 30 * 86400000 && r.date.getTime() > anchor - 60 * 86400000
  );
  const c = sumPerf(cur);
  const p = sumPerf(prev);

  const d30 = new Date(now.getTime() - 30 * 86400000);
  const d60 = new Date(now.getTime() - 60 * 86400000);
  const [rev30, rev60, taps30, taps60, sent30, sent60, fb30, fb60, ratingAgg] = await Promise.all([
    prisma.googleReview.count({ where: { locationId, reviewCreatedAt: { gte: d30 } } }),
    prisma.googleReview.count({ where: { locationId, reviewCreatedAt: { gte: d60, lt: d30 } } }),
    prisma.tapEvent.count({ where: { tenantId, createdAt: { gte: d30 } } }),
    prisma.tapEvent.count({ where: { tenantId, createdAt: { gte: d60, lt: d30 } } }),
    prisma.tapEvent.count({ where: { tenantId, createdAt: { gte: d30 }, outcome: { in: [...REVIEW_OUTCOMES] } } }),
    prisma.tapEvent.count({ where: { tenantId, createdAt: { gte: d60, lt: d30 }, outcome: { in: [...REVIEW_OUTCOMES] } } }),
    prisma.privateFeedback.count({ where: { tenantId, createdAt: { gte: d30 } } }),
    prisma.privateFeedback.count({ where: { tenantId, createdAt: { gte: d60, lt: d30 } } }),
    prisma.googleReview.aggregate({ where: { locationId }, _avg: { rating: true }, _count: { _all: true } }),
  ]);

  // ── Profile score ──
  const audits = location
    ? await prisma.profileAuditScore.findMany({
        where: { locationId, auditedAt: { gte: new Date(now.getTime() - 190 * 86400000) } },
        orderBy: { auditedAt: "asc" },
        select: { overallScore: true, auditedAt: true },
      })
    : [];
  const weeklyScoreMap = new Map<string, number>();
  for (const a of audits) weeklyScoreMap.set(istWeekStart(a.auditedAt), a.overallScore);
  const weeklyScores = Array.from(weeklyScoreMap.entries()).map(([week, score]) => ({ week, score }));
  const lastAudit = audits[audits.length - 1];
  const scoreBeforeThisWeek = [...audits].reverse().find((a) => a.auditedAt < weekFrom);

  // ── Selected month vs previous month ──
  const mFrom = monthStart(monthKey);
  const mTo = monthStart(shiftMonthKey(monthKey, 1));
  const pFrom = monthStart(prevMonthKey);
  const inMonth = { gte: mFrom, lt: mTo };
  const inPrevMonth = { gte: pFrom, lt: mFrom };

  const sixMonthsKeys = Array.from({ length: 6 }, (_, i) => shiftMonthKey(monthKey, i - 5));
  const sixFrom = monthDateRange(sixMonthsKeys[0]).gte;
  const sixTo = monthDateRange(monthKey).lt;

  const [
    perfSix,
    mReviews, pReviews,
    mReplies, pReplies,
    mPosts, pPosts,
    mPhotos, pPhotos,
    mTaps, pTaps,
    mSent, pSent,
    mFeedback, pFeedback,
    monthPosts, monthPhotos,
    auditsSix,
  ] = await Promise.all([
    location
      ? prisma.googlePerformanceDaily.findMany({ where: { locationId, date: { gte: sixFrom, lt: sixTo } } })
      : Promise.resolve([] as PerfRow[]),
    prisma.googleReview.count({ where: { locationId, reviewCreatedAt: inMonth } }),
    prisma.googleReview.count({ where: { locationId, reviewCreatedAt: inPrevMonth } }),
    prisma.googleReview.count({ where: { locationId, replyComment: { not: null }, replyUpdatedAt: inMonth } }),
    prisma.googleReview.count({ where: { locationId, replyComment: { not: null }, replyUpdatedAt: inPrevMonth } }),
    prisma.googlePost.count({ where: { locationId, status: "PUBLISHED", publishedAt: inMonth } }),
    prisma.googlePost.count({ where: { locationId, status: "PUBLISHED", publishedAt: inPrevMonth } }),
    prisma.googleMediaItem.count({ where: { locationId, isCustomerUser: false, createdAt: inMonth } }),
    prisma.googleMediaItem.count({ where: { locationId, isCustomerUser: false, createdAt: inPrevMonth } }),
    prisma.tapEvent.count({ where: { tenantId, createdAt: inMonth } }),
    prisma.tapEvent.count({ where: { tenantId, createdAt: inPrevMonth } }),
    prisma.tapEvent.count({ where: { tenantId, createdAt: inMonth, outcome: { in: [...REVIEW_OUTCOMES] } } }),
    prisma.tapEvent.count({ where: { tenantId, createdAt: inPrevMonth, outcome: { in: [...REVIEW_OUTCOMES] } } }),
    prisma.privateFeedback.count({ where: { tenantId, createdAt: inMonth } }),
    prisma.privateFeedback.count({ where: { tenantId, createdAt: inPrevMonth } }),
    prisma.googlePost.findMany({
      where: { locationId, status: "PUBLISHED", publishedAt: { gte: istToDate(istWeekStart(mFrom), "00:00"), lt: mTo } },
      select: { publishedAt: true },
    }),
    prisma.googleMediaItem.findMany({
      where: { locationId, isCustomerUser: false, createdAt: { gte: istToDate(istWeekStart(mFrom), "00:00"), lt: mTo } },
      select: { createdAt: true },
    }),
    location
      ? prisma.profileAuditScore.findMany({
          where: { locationId, auditedAt: { gte: monthStart(sixMonthsKeys[0]), lt: mTo } },
          orderBy: { auditedAt: "asc" },
          select: { overallScore: true, auditedAt: true },
        })
      : Promise.resolve([] as Array<{ overallScore: number; auditedAt: Date }>),
  ]);

  const perfByMonth = new Map<string, ReturnType<typeof sumPerf>>();
  for (const key of sixMonthsKeys) {
    const r = monthDateRange(key);
    perfByMonth.set(key, sumPerf(perfSix.filter((x) => x.date >= r.gte && x.date < r.lt)));
  }
  const mPerf = perfByMonth.get(monthKey)!;
  const pPerf = location
    ? sumPerf(
        await prisma.googlePerformanceDaily.findMany({ where: { locationId, date: monthDateRange(prevMonthKey) } })
      )
    : sumPerf([]);

  // Weeks (Mon–Sun) that overlap the month.
  const weeks: GrowthData["month"]["weeks"] = [];
  let wk = istWeekStart(mFrom);
  const monthEndKey = istDateKey(new Date(mTo.getTime() - 1));
  let i = 1;
  while (wk <= monthEndKey) {
    const ws = istToDate(wk, "00:00");
    const we = istToDate(addDaysToKey(wk, 7), "00:00");
    weeks.push({
      label: `W${i}`,
      start: wk,
      postsTarget,
      postsDone: monthPosts.filter((x) => x.publishedAt && x.publishedAt >= ws && x.publishedAt < we).length,
      photosTarget: PHOTOS_PER_WEEK,
      photosDone: monthPhotos.filter((x) => x.createdAt >= ws && x.createdAt < we).length,
    });
    wk = addDaysToKey(wk, 7);
    i++;
  }

  const scoreByMonth = sixMonthsKeys.map((key) => {
    const inThis = auditsSix.filter((a) => monthKeyOf(a.auditedAt) === key);
    return { month: key, label: monthLabel(key, false), score: inThis.length ? inThis[inThis.length - 1].overallScore : null };
  });

  return {
    generatedAt: now.toISOString(),
    hasGoogle: Boolean(location),
    locationTitle: location?.title ?? null,
    lastSyncedAt: location?.connection?.lastSyncedAt?.toISOString() ?? null,
    week: { start: weekStartKey, end: addDaysToKey(weekStartKey, 6), rows },
    last30: {
      views: compare(c.search + c.maps, p.search + p.maps),
      searchViews: c.search,
      mapsViews: c.maps,
      calls: compare(c.calls, p.calls),
      directions: compare(c.directions, p.directions),
      websiteClicks: compare(c.website, p.website),
      newReviews: compare(rev30, rev60),
      taps: compare(taps30, taps60),
      sentToGoogle: compare(sent30, sent60),
      privateFeedback: compare(fb30, fb60),
      daily: cur.map((r) => ({
        date: r.date.toISOString().slice(0, 10),
        views: r.searchImpressions + r.mapsImpressions,
        actions: r.callClicks + r.websiteClicks + r.directionsRequests,
      })),
      latestDataDate: latest ? latest.toISOString().slice(0, 10) : null,
    },
    reviews: {
      averageRating: ratingAgg._avg.rating !== null ? Math.round(ratingAgg._avg.rating * 10) / 10 : null,
      total: ratingAgg._count._all,
      unreplied,
    },
    score: {
      current: lastAudit?.overallScore ?? null,
      previous: scoreBeforeThisWeek?.overallScore ?? null,
      auditedAt: lastAudit?.auditedAt.toISOString() ?? null,
      weekly: weeklyScores,
    },
    month: {
      key: monthKey,
      label: monthLabel(monthKey),
      previousLabel: monthLabel(prevMonthKey),
      summary: [
        { id: "views", label: "Profile views", ...compare(mPerf.search + mPerf.maps, pPerf.search + pPerf.maps) },
        { id: "calls", label: "Calls", ...compare(mPerf.calls, pPerf.calls) },
        { id: "directions", label: "Direction requests", ...compare(mPerf.directions, pPerf.directions) },
        { id: "website", label: "Website clicks", ...compare(mPerf.website, pPerf.website) },
        { id: "reviews", label: "New Google reviews", ...compare(mReviews, pReviews) },
        { id: "replies", label: "Review replies", ...compare(mReplies, pReplies) },
        { id: "posts", label: "Google posts published", ...compare(mPosts, pPosts) },
        { id: "photos", label: "New photos", ...compare(mPhotos, pPhotos) },
        { id: "taps", label: "NFC / QR taps", ...compare(mTaps, pTaps) },
        { id: "sent", label: "Sent to Google reviews", ...compare(mSent, pSent) },
        { id: "feedback", label: "Private feedback", ...compare(mFeedback, pFeedback) },
      ],
      weeks,
      viewsByMonth: sixMonthsKeys.map((key) => {
        const v = perfByMonth.get(key)!;
        return {
          month: key,
          label: monthLabel(key, false),
          views: v.search + v.maps,
          actions: v.calls + v.website + v.directions,
        };
      }),
      scoreByMonth,
    },
  };
}
