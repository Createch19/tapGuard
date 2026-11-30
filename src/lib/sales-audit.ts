/**
 * Sales demo audit (super admin only): a one-page audit of any business's public Google presence,
 * for showing to a prospect. Uses public Google Places data only, so it never needs the business to
 * connect anything.
 *
 * Google calls per audit: 1 place details (paid tier) + 1 nearby competitor search (paid tier) +
 * up to 3 rank checks (free, IDs only). Paid calls count against PLACES_MONTHLY_PAID_LIMIT.
 */
import { prisma } from "@/lib/prisma";
import { istDateKey, istToDate } from "@/lib/auto-posts";
import { distanceKm, getPlaceDetails, searchPlaceIds, searchPlacesWithRatings, type PlaceDetails } from "@/lib/places";

export const SALES_AUDIT_DAILY_LIMIT = 30;
export const MAX_AUDIT_KEYWORDS = 3;
const REUSE_MS = 24 * 60 * 60 * 1000;
const RADIUS_KM = 5;

export type CheckStatus = "good" | "warn" | "bad";

export interface AuditCheck {
  id: string;
  label: string;
  status: CheckStatus;
  points: number;
  max: number;
  detail: string;
  fix: string;
}

export interface AuditRanking {
  keyword: string;
  position: number | null;
  ahead: string[];
}

export interface AuditCompetitor {
  name: string;
  rating: number | null;
  reviewCount: number;
  distanceKm: number | null;
}

export interface SalesAuditReport {
  business: {
    placeId: string;
    name: string;
    address: string;
    category: string | null;
    mapsUrl: string | null;
    rating: number | null;
    reviewCount: number;
  };
  score: number;
  checks: AuditCheck[];
  rankings: AuditRanking[];
  competitors: AuditCompetitor[];
  areaAverage: { rating: number | null; reviewCount: number | null };
  competitorQuery: string;
  generatedAt: string;
}

export class SalesAuditLimitError extends Error {
  constructor() {
    super(`Daily limit reached (${SALES_AUDIT_DAILY_LIMIT} audits a day). Try again tomorrow, or reopen a recent audit below.`);
  }
}

export function cleanAuditKeywords(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const k of raw) {
    if (typeof k !== "string") continue;
    const v = k.replace(/\s+/g, " ").trim().toLowerCase();
    if (v.length >= 2 && v.length <= 80 && !out.includes(v)) out.push(v);
  }
  return out.slice(0, MAX_AUDIT_KEYWORDS);
}

/** Suggested search phrases from the business's category and area. */
export function suggestKeywords(category: string | null, address: string): string[] {
  const cat = (category || "").toLowerCase().replace(/&/g, "and").trim();
  if (!cat) return [];
  // "12, 2nd Avenue, Anna Nagar, Chennai, Tamil Nadu 600040, India" → "anna nagar"
  const parts = address.split(",").map((p) => p.trim()).filter((p) => p && !/\d{6}/.test(p) && p.toLowerCase() !== "india");
  const area = (parts.length >= 3 ? parts[parts.length - 3] : parts[0] || "").toLowerCase();
  return [`${cat} near me`, area ? `${cat} in ${area}` : "", area ? `best ${cat} in ${area}` : `best ${cat}`].filter(Boolean).slice(0, MAX_AUDIT_KEYWORDS);
}

function median(nums: number[]): number | null {
  if (!nums.length) return null;
  const s = [...nums].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

const daysAgo = (iso: string) => Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);

function buildChecks(d: PlaceDetails, competitors: AuditCompetitor[], rankings: AuditRanking[]): AuditCheck[] {
  const checks: AuditCheck[] = [];
  const rated = competitors.filter((c) => c.rating !== null);
  const avgRating = rated.length ? rated.reduce((s, c) => s + (c.rating || 0), 0) / rated.length : null;
  const medReviews = median(competitors.map((c) => c.reviewCount));

  // 1. Rating (15)
  {
    const r = d.rating;
    const status: CheckStatus = r === null ? "bad" : r >= 4.5 ? "good" : r >= 4.0 ? "warn" : "bad";
    checks.push({
      id: "rating", label: "Google rating", max: 15,
      points: r === null ? 0 : r >= 4.5 ? 15 : r >= 4.0 ? 9 : 3,
      status,
      detail: r === null
        ? "No rating yet."
        : `${r.toFixed(1)}★${avgRating !== null ? ` (nearby average ${avgRating.toFixed(1)}★)` : ""}.`,
      fix: "Tap cards and QR codes make it easy for happy customers to leave a review, and AI helps you reply to every review.",
    });
  }
  // 2. Review count vs competitors (20)
  {
    const n = d.reviewCount;
    let points: number, status: CheckStatus;
    if (medReviews && medReviews > 0) {
      const ratio = n / medReviews;
      [points, status] = ratio >= 1 ? [20, "good"] : ratio >= 0.5 ? [10, "warn"] : [4, "bad"];
    } else {
      [points, status] = n >= 100 ? [20, "good"] : n >= 30 ? [10, "warn"] : [4, "bad"];
    }
    checks.push({
      id: "reviews", label: "Number of reviews", max: 20, points, status,
      detail: `${n.toLocaleString("en-IN")} reviews${medReviews !== null ? ` (typical nearby business: ${Math.round(medReviews).toLocaleString("en-IN")})` : ""}.`,
      fix: "One tap on a TapGenie card opens your Google review page, so more customers actually leave a review.",
    });
  }
  // 3. Recent reviews (10)
  {
    const age = d.latestReviewAt ? daysAgo(d.latestReviewAt) : null;
    const [points, status]: [number, CheckStatus] = age === null ? [0, "bad"] : age <= 14 ? [10, "good"] : age <= 60 ? [5, "warn"] : [0, "bad"];
    checks.push({
      id: "freshness", label: "Recent reviews", max: 10, points, status,
      detail: age === null ? "No reviews found." : age === 0 ? "Latest review was today." : `Latest review was ${age} day${age === 1 ? "" : "s"} ago.`,
      fix: "Cards at the counter bring in a steady flow of new reviews, which Google favours.",
    });
  }
  // 4. Website (10)
  checks.push({
    id: "website", label: "Website", max: 10,
    points: d.website ? 10 : 0, status: d.website ? "good" : "bad",
    detail: d.website ? "Website is listed." : "No website on the Google profile.",
    fix: "TapGenie builds a free mini website for your business, with call, WhatsApp, directions and UPI buttons.",
  });
  // 5. Phone (5)
  checks.push({
    id: "phone", label: "Phone number", max: 5,
    points: d.phone ? 5 : 0, status: d.phone ? "good" : "bad",
    detail: d.phone ? "Phone number is listed." : "No phone number, so customers can't call from Google.",
    fix: "Update your phone number and other details on Google straight from the TapGenie dashboard.",
  });
  // 6. Opening hours (10)
  checks.push({
    id: "hours", label: "Opening hours", max: 10,
    points: d.hasHours ? 10 : 0, status: d.hasHours ? "good" : "bad",
    detail: d.hasHours ? "Opening hours are set." : "No opening hours, so Google may show you as closed.",
    fix: "Set regular and holiday hours on Google from the TapGenie dashboard.",
  });
  // 7. Photos (10)
  {
    const n = d.photoCount;
    const [points, status]: [number, CheckStatus] = n >= 10 ? [10, "good"] : n >= 5 ? [5, "warn"] : [1, "bad"];
    checks.push({
      id: "photos", label: "Photos", max: 10, points, status,
      detail: n >= 10 ? "10 or more photos." : `Only ${n} photo${n === 1 ? "" : "s"}.`,
      fix: "Upload fresh photos to Google from TapGenie, and use them in weekly AI-written Google posts.",
    });
  }
  // 8. Listing status (5)
  {
    const ok = !d.businessStatus || d.businessStatus === "OPERATIONAL";
    checks.push({
      id: "status", label: "Listing status", max: 5,
      points: ok ? 5 : 0, status: ok ? "good" : "bad",
      detail: ok ? "Shown as open on Google." : `Google shows this business as ${d.businessStatus?.toLowerCase().replace(/_/g, " ")}.`,
      fix: "We help you correct your listing status with Google.",
    });
  }
  // 9. Search ranking (15)
  {
    const per = rankings.length ? 15 / rankings.length : 0;
    const pts = rankings.reduce((s, r) => s + (r.position === null ? 0 : r.position <= 3 ? per : r.position <= 10 ? per * 0.6 : per * 0.2), 0);
    const top3 = rankings.filter((r) => r.position !== null && r.position <= 3).length;
    const status: CheckStatus = !rankings.length ? "warn" : top3 === rankings.length ? "good" : pts >= 6 ? "warn" : "bad";
    checks.push({
      id: "ranking", label: "Google search ranking", max: 15, points: Math.round(pts), status,
      detail: rankings.length ? `In the top 3 for ${top3} of ${rankings.length} searches.` : "No searches checked.",
      fix: "Weekly AI Google posts, more reviews and replies help you climb, and TapGenie tracks your rank every week.",
    });
  }
  return checks;
}

/** Runs an audit, or reuses one for the same business and searches from the last 24 hours. */
export async function runSalesAudit(
  placeId: string,
  keywords: string[],
  admin: { id: string; name?: string | null }
): Promise<{ id: string; report: SalesAuditReport; reused: boolean }> {
  const kws = cleanAuditKeywords(keywords);

  const recent = await prisma.salesAudit.findFirst({
    where: { placeId, createdAt: { gte: new Date(Date.now() - REUSE_MS) } },
    orderBy: { createdAt: "desc" },
  });
  if (recent && [...recent.keywords].sort().join("|") === [...kws].sort().join("|")) {
    return { id: recent.id, report: recent.resultJson as unknown as SalesAuditReport, reused: true };
  }

  const todayStart = istToDate(istDateKey(new Date()), "00:00");
  const today = await prisma.salesAudit.count({ where: { createdAt: { gte: todayStart } } });
  if (today >= SALES_AUDIT_DAILY_LIMIT) throw new SalesAuditLimitError();

  const d = await getPlaceDetails(placeId);
  const center = d.location;

  const competitorQuery = d.category || kws[0] || "shop";
  const nearby = await searchPlacesWithRatings(
    d.locality ? `${competitorQuery} in ${d.locality}` : competitorQuery,
    center,
    RADIUS_KM * 1000
  );
  const nameById = new Map(nearby.map((p) => [p.placeId, p.name]));
  const competitors: AuditCompetitor[] = nearby
    .filter((p) => p.placeId !== d.placeId)
    .map((p) => ({
      name: p.name,
      rating: p.rating,
      reviewCount: p.reviewCount,
      distanceKm: center && p.location ? Math.round(distanceKm(center, p.location) * 10) / 10 : null,
    }))
    .filter((c) => c.distanceKm === null || c.distanceKm <= RADIUS_KM)
    .sort((a, b) => b.reviewCount - a.reviewCount)
    .slice(0, 8);

  const rankings: AuditRanking[] = [];
  for (const k of kws) {
    const ids = await searchPlaceIds(k, center, RADIUS_KM * 1000);
    const idx = ids.indexOf(d.placeId);
    rankings.push({
      keyword: k,
      position: idx >= 0 ? idx + 1 : null,
      // Only businesses ranked above this one, and only those we know the name of.
      ahead: (idx >= 0 ? ids.slice(0, idx) : ids.slice(0, 3))
        .map((id) => nameById.get(id))
        .filter((n): n is string => Boolean(n))
        .slice(0, 3),
    });
  }

  const checks = buildChecks(d, competitors, rankings);
  const score = Math.max(0, Math.min(100, Math.round(checks.reduce((s, c) => s + c.points, 0))));
  const rated = competitors.filter((c) => c.rating !== null);
  const report: SalesAuditReport = {
    business: {
      placeId: d.placeId,
      name: d.name,
      address: d.address,
      category: d.category,
      mapsUrl: d.mapsUrl,
      rating: d.rating,
      reviewCount: d.reviewCount,
    },
    score,
    checks,
    rankings,
    competitors,
    areaAverage: {
      rating: rated.length ? Math.round((rated.reduce((s, c) => s + (c.rating || 0), 0) / rated.length) * 10) / 10 : null,
      reviewCount: competitors.length ? Math.round(competitors.reduce((s, c) => s + c.reviewCount, 0) / competitors.length) : null,
    },
    competitorQuery,
    generatedAt: new Date().toISOString(),
  };

  const saved = await prisma.salesAudit.create({
    data: {
      placeId: d.placeId,
      businessName: d.name,
      address: d.address,
      category: d.category,
      keywords: kws,
      score,
      resultJson: report as unknown as object,
      createdById: admin.id || null,
      createdByName: admin.name || null,
    },
  });
  return { id: saved.id, report, reused: false };
}
