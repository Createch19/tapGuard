/**
 * Sales demo audit (super admin only): a one-page audit of any business's public Google presence,
 * for showing to a prospect. Uses public Google Places data only, so it never needs the business to
 * connect anything.
 *
 * Google calls per audit: 1 place details (paid tier) + 1 nearby competitor search (paid tier) +
 * up to 3 rank checks (free, IDs only). Paid calls count against PLACES_MONTHLY_PAID_LIMIT. The listed
 * website is also opened once (see website-check.ts) to see if it loads.
 *
 * Scoring compares the business with the area's leaders, not an easy fixed bar, so a typical
 * "looks fine" profile still shows the gaps that cost it customers.
 */
import { prisma } from "@/lib/prisma";
import { istDateKey, istToDate } from "@/lib/auto-posts";
import { distanceKm, getPlaceDetails, searchPlaceIds, searchPlacesWithRatings, type PlaceDetails } from "@/lib/places";
import { checkWebsite, type WebsiteCheck } from "@/lib/website-check";

export const SALES_AUDIT_DAILY_LIMIT = 30;
/** Bump when the scoring rules change, so older saved audits are not reused or shown as current. */
export const SALES_AUDIT_SCORING_VERSION = 2;

/** True for audits saved before the current scoring rules. */
export function isOldScoring(report: unknown): boolean {
  return (report as { scoringVersion?: number } | null)?.scoringVersion !== SALES_AUDIT_SCORING_VERSION;
}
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
  category?: string | null;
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
  /** Missing on audits made before scoring version 2. */
  scoringVersion?: number;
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

const daysAgo = (iso: string) => Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);

const STOP_WORDS = new Set([
  "near", "me", "in", "at", "the", "and", "for", "of", "best", "top", "good", "cheap", "nearby", "shop", "shops",
  "store", "stores", "service", "services", "centre", "center", "open", "now", "with", "a", "an", "to", "my",
]);

/**
 * Service words from the searched phrases, minus filler words, place names from the address and the
 * category name itself (customers rarely write "salon" in a salon review; they write "haircut").
 */
function serviceTerms(keywords: string[], category: string | null, address: string): string[] {
  const words = (text: string) => text.toLowerCase().replace(/&/g, " ").split(/[^a-z]+/).filter(Boolean);
  const skip = new Set([...words(address), ...words(category || "")]);
  return [...new Set(keywords.flatMap(words))].filter((w) => w.length >= 3 && !STOP_WORDS.has(w) && !skip.has(w)).slice(0, 6);
}

function mentions(text: string, term: string): boolean {
  const stem = term.length > 4 && term.endsWith("s") ? term.slice(0, -1) : term;
  return text.includes(stem);
}

const pickMostCommon = (items: string[]): string | null => {
  const counts = new Map<string, number>();
  for (const i of items) counts.set(i, (counts.get(i) || 0) + 1);
  let best: string | null = null;
  let n = 0;
  for (const [k, v] of counts) if (v > n) [best, n] = [k, v];
  return best;
};

interface CheckInput {
  d: PlaceDetails;
  competitors: AuditCompetitor[];
  rankings: AuditRanking[];
  /** Categories of the businesses in the top 3 of each searched phrase (when known). */
  topRankedCategories: string[];
  keywords: string[];
  website: WebsiteCheck;
}

function buildChecks({ d, competitors, rankings, topRankedCategories, keywords, website }: CheckInput): AuditCheck[] {
  const checks: AuditCheck[] = [];
  // Competitors are already sorted by review count, so the first one is the area leader.
  const leader = competitors[0] || null;
  const leaders = competitors.slice(0, 3).filter((c) => c.rating !== null);
  const leaderRating = leaders.length ? leaders.reduce((s, c) => s + (c.rating || 0), 0) / leaders.length : null;

  // 1. Search ranking (20): only the top 3 really get clicks.
  {
    const per = rankings.length ? 20 / rankings.length : 0;
    const pts = rankings.reduce((s, r) => s + (r.position === null ? 0 : r.position <= 3 ? per : r.position <= 10 ? per * 0.3 : 0), 0);
    const top3 = rankings.filter((r) => r.position !== null && r.position <= 3).length;
    const missing = rankings.filter((r) => r.position === null || r.position > 10).length;
    const status: CheckStatus = !rankings.length ? "warn" : top3 === rankings.length ? "good" : pts >= 8 ? "warn" : "bad";
    checks.push({
      id: "ranking", label: "Google search ranking", max: 20, points: Math.round(pts), status,
      detail: rankings.length
        ? `In the top 3 for ${top3} of ${rankings.length} searches${missing ? `, and not in the top 10 for ${missing}` : ""}.`
        : "No searches checked.",
      fix: "Weekly AI Google posts, more reviews and replies help you climb, and TapGenie tracks your rank every week.",
    });
  }
  // 2. Reviews vs the area leader (20)
  {
    const n = d.reviewCount;
    let points: number, status: CheckStatus;
    if (leader && leader.reviewCount > 0) {
      const ratio = n / leader.reviewCount;
      [points, status] = ratio >= 1 ? [20, "good"] : ratio >= 0.6 ? [12, "warn"] : ratio >= 0.3 ? [6, "bad"] : [2, "bad"];
    } else {
      [points, status] = n >= 300 ? [20, "good"] : n >= 100 ? [12, "warn"] : n >= 30 ? [6, "bad"] : [2, "bad"];
    }
    const ahead = leader && leader.reviewCount > n;
    checks.push({
      id: "reviews", label: "Reviews vs the area leader", max: 20, points, status,
      detail: `${n.toLocaleString("en-IN")} reviews.${
        leader ? (ahead ? ` Area leader ${leader.name} has ${leader.reviewCount.toLocaleString("en-IN")}.` : " More than every nearby competitor.") : ""
      }`,
      fix: "One tap on a TapGenie card opens your Google review page, so more customers actually leave a review.",
    });
  }
  // 3. Rating vs the top competitors (15)
  {
    const r = d.rating;
    let points: number, status: CheckStatus;
    if (r === null) [points, status] = [0, "bad"];
    else if (r >= 4.5 && (leaderRating === null || r >= leaderRating)) [points, status] = [15, "good"];
    else if (r >= 4.0 && (leaderRating === null || r >= leaderRating - 0.2)) [points, status] = [9, "warn"];
    else if (r >= 4.0) [points, status] = [5, "warn"];
    else [points, status] = [2, "bad"];
    checks.push({
      id: "rating", label: "Rating vs top competitors", max: 15, points, status,
      detail: r === null
        ? "No rating yet."
        : `${r.toFixed(1)}★${leaderRating !== null ? ` (top 3 nearby businesses average ${leaderRating.toFixed(1)}★)` : ""}.`,
      fix: "Tap cards and QR codes make it easy for happy customers to leave a review, and AI helps you reply to every review.",
    });
  }
  // 4. Recent reviews (10)
  {
    const age = d.latestReviewAt ? daysAgo(d.latestReviewAt) : null;
    const [points, status]: [number, CheckStatus] =
      age === null ? [0, "bad"] : age <= 7 ? [10, "good"] : age <= 30 ? [5, "warn"] : age <= 90 ? [2, "bad"] : [0, "bad"];
    checks.push({
      id: "freshness", label: "Recent reviews", max: 10, points, status,
      detail: age === null ? "No reviews found." : age === 0 ? "Latest review was today." : `Latest review was ${age} day${age === 1 ? "" : "s"} ago.`,
      fix: "Cards at the counter bring in a steady flow of new reviews, which Google favours.",
    });
  }
  // 5. Recent rating trend (5): the reviews Google shows first vs the overall rating.
  {
    const sample = d.reviewsSample.filter((s) => s.rating > 0);
    let points = 0, status: CheckStatus = "warn", detail = "Not enough reviews to check.";
    if (sample.length && d.rating !== null) {
      const avg = sample.reduce((s, x) => s + x.rating, 0) / sample.length;
      const low = sample.filter((x) => x.rating <= 3).length;
      if (low === 0 && avg >= d.rating - 0.1) [points, status] = [5, "good"];
      else if (low <= 1 && avg >= d.rating - 0.5) [points, status] = [3, "warn"];
      else [points, status] = [0, "bad"];
      detail = `The ${sample.length} reviews Google shows first average ${avg.toFixed(1)}★ (overall ${d.rating.toFixed(1)}★)${
        low ? `, and ${low} of them ${low === 1 ? "is" : "are"} 3★ or below` : ""
      }.`;
    }
    checks.push({
      id: "trend", label: "Recent rating trend", max: 5, points, status, detail,
      fix: "AI replies help you answer every low review quickly and politely, so new customers see that you care.",
    });
  }
  // 6. Website (10): a real site that loads on https.
  {
    let points: number, status: CheckStatus, detail: string;
    if (website.kind === "none") [points, status, detail] = [0, "bad", "No website on the Google profile."];
    else if (website.kind === "social") [points, status, detail] = [3, "bad", `Only a social or listing page (${website.host}), not a real website.`];
    else if (!website.reachable) [points, status, detail] = [2, "bad", "The website listed on Google didn't load (or took more than 8 seconds)."];
    else if (!website.https) [points, status, detail] = [6, "warn", "Website loads, but isn't secure (no https)."];
    else [points, status, detail] = [10, "good", "Website loads and is secure (https)."];
    checks.push({
      id: "website", label: "Website", max: 10, points, status, detail,
      fix: "TapGenie builds a free mini website for your business, with call, WhatsApp, directions and UPI buttons.",
    });
  }
  // 7. Category (5): does it match what the top-ranked businesses use?
  {
    const pool = topRankedCategories.length ? topRankedCategories : competitors.map((c) => c.category).filter((c): c is string => Boolean(c));
    const common = pickMostCommon(pool);
    const mine = d.category;
    let points: number, status: CheckStatus, detail: string;
    if (!mine) [points, status, detail] = [0, "bad", "No main category is set."];
    else if (!common) [points, status, detail] = [5, "good", `Main category: ${mine}.`];
    else if (common.toLowerCase() === mine.toLowerCase()) [points, status, detail] = [5, "good", `${mine}, the same category the top businesses use.`];
    else if (pool.some((c) => c.toLowerCase() === mine.toLowerCase())) [points, status, detail] = [3, "warn", `You use ${mine}; most top businesses use ${common}.`];
    else [points, status, detail] = [0, "bad", `You use ${mine}; the top businesses for your searches use ${common}.`];
    checks.push({
      id: "category", label: "Business category", max: 5, points, status, detail,
      fix: "Set a main category (and extra ones) that match what customers search for, so Google shows you for those searches.",
    });
  }
  // 8. Services mentioned in reviews (5)
  {
    const terms = serviceTerms(keywords, d.category, d.address);
    const text = d.reviewsSample.map((s) => s.text.toLowerCase()).join(" ");
    let points = 0, status: CheckStatus = "warn", detail = "Not enough review text to check.";
    if (!terms.length) {
      [points, status, detail] = [5, "good", "Your searches only use your category name, so there are no extra services to check."];
    } else if (text.trim()) {
      const hit = terms.filter((t) => mentions(text, t));
      const miss = terms.filter((t) => !hit.includes(t));
      const ratio = hit.length / terms.length;
      [points, status] = ratio >= 0.67 ? [5, "good"] : ratio > 0 ? [3, "warn"] : [0, "bad"];
      detail = hit.length
        ? `Reviews mention: ${hit.join(", ")}.${miss.length ? ` Not mentioned: ${miss.join(", ")}.` : ""}`
        : `Recent reviews don't mention ${terms.join(", ")}.`;
    }
    checks.push({
      id: "keywords", label: "Services mentioned in reviews", max: 5, points, status, detail,
      fix: "More reviews from customers who used these services help you show up when people search for them, and tap cards make asking easy.",
    });
  }
  // 9. Basics (5): phone, hours, open status.
  {
    const ok = !d.businessStatus || d.businessStatus === "OPERATIONAL";
    const points = (d.phone ? 2 : 0) + (d.hasHours ? 2 : 0) + (ok ? 1 : 0);
    const missing = [!d.phone && "phone number", !d.hasHours && "opening hours"].filter(Boolean) as string[];
    const parts: string[] = [];
    if (missing.length) parts.push(`Missing ${missing.join(" and ")}.`);
    if (!ok) parts.push(`Google shows this business as ${d.businessStatus?.toLowerCase().replace(/_/g, " ")}.`);
    checks.push({
      id: "basics", label: "Phone, hours and status", max: 5, points,
      status: points === 5 ? "good" : points >= 3 ? "warn" : "bad",
      detail: parts.length ? parts.join(" ") : "Phone number and opening hours are set, and the business shows as open.",
      fix: "Update your phone number, hours and other details on Google straight from the TapGenie dashboard.",
    });
  }
  // 10. Photos (5). Google's public data shows at most 10, so this can't separate good from great.
  {
    const n = d.photoCount;
    const [points, status]: [number, CheckStatus] = n >= 10 ? [5, "good"] : n >= 5 ? [3, "warn"] : [1, "bad"];
    checks.push({
      id: "photos", label: "Photos", max: 5, points, status,
      detail: n >= 10 ? "10 or more photos." : `Only ${n} photo${n === 1 ? "" : "s"}.`,
      fix: "Upload fresh photos to Google from TapGenie, and use them in weekly AI-written Google posts.",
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
  if (recent && !isOldScoring(recent.resultJson) && [...recent.keywords].sort().join("|") === [...kws].sort().join("|")) {
    return { id: recent.id, report: recent.resultJson as unknown as SalesAuditReport, reused: true };
  }

  const todayStart = istToDate(istDateKey(new Date()), "00:00");
  const today = await prisma.salesAudit.count({ where: { createdAt: { gte: todayStart } } });
  if (today >= SALES_AUDIT_DAILY_LIMIT) throw new SalesAuditLimitError();

  const d = await getPlaceDetails(placeId);
  const center = d.location;

  const competitorQuery = d.category || kws[0] || "shop";
  const [nearby, website] = await Promise.all([
    searchPlacesWithRatings(d.locality ? `${competitorQuery} in ${d.locality}` : competitorQuery, center, RADIUS_KM * 1000),
    checkWebsite(d.website),
  ]);
  const nameById = new Map(nearby.map((p) => [p.placeId, p.name]));
  const categoryById = new Map(nearby.map((p) => [p.placeId, p.category]));
  const topRankedCategories: string[] = [];
  const competitors: AuditCompetitor[] = nearby
    .filter((p) => p.placeId !== d.placeId)
    .map((p) => ({
      name: p.name,
      rating: p.rating,
      reviewCount: p.reviewCount,
      distanceKm: center && p.location ? Math.round(distanceKm(center, p.location) * 10) / 10 : null,
      category: p.category,
    }))
    .filter((c) => c.distanceKm === null || c.distanceKm <= RADIUS_KM)
    .sort((a, b) => b.reviewCount - a.reviewCount)
    .slice(0, 8);

  const rankings: AuditRanking[] = [];
  for (const k of kws) {
    const ids = await searchPlaceIds(k, center, RADIUS_KM * 1000);
    const idx = ids.indexOf(d.placeId);
    for (const id of ids.slice(0, 3)) {
      const cat = id !== d.placeId ? categoryById.get(id) : null;
      if (cat) topRankedCategories.push(cat);
    }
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

  const checks = buildChecks({ d, competitors, rankings, topRankedCategories, keywords: kws, website });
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
    scoringVersion: SALES_AUDIT_SCORING_VERSION,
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
