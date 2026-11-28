/**
 * Keyword rank tracking and real nearby competitors, using Google Places search near the business.
 *
 * Positions are approximate: Google personalises results by the searcher's location and history.
 * We search from the business's own map pin, which is a fair, repeatable "customer standing near the
 * shop" view. The UI says this plainly.
 */
import { prisma } from "@/lib/prisma";
import { distanceKm, getPlacesApiKey, searchPlaceIds, searchPlacesWithRatings, type LatLng } from "@/lib/places";
import { refreshGoogleAccessToken } from "@/lib/google-sync";
import { tenantAllowsAutoPosts } from "@/lib/auto-posts";

export const MAX_KEYWORDS = 10;
export const SEARCH_RADIUS_METERS = 5000;
export const COMPETITOR_RADIUS_KM = 5;
const MANUAL_COMPETITOR_REFRESH_MS = 24 * 60 * 60 * 1000;

export interface CompetitorEntry {
  placeId: string;
  name: string;
  rating: number | null;
  reviewCount: number;
  distanceKm: number | null;
  mapsUrl: string | null;
  isSelf: boolean;
}

type LocationForSearch = {
  id: string;
  tenantId: string;
  title: string;
  placeId: string | null;
  coordinatesLat: number | null;
  coordinatesLng: number | null;
  addressJson: unknown;
  primaryCategory: string | null;
  competitorQuery: string | null;
};

function centerOf(loc: LocationForSearch): LatLng | null {
  return typeof loc.coordinatesLat === "number" && typeof loc.coordinatesLng === "number"
    ? { lat: loc.coordinatesLat, lng: loc.coordinatesLng }
    : null;
}

function cityOf(loc: LocationForSearch): string {
  const a = (loc.addressJson || {}) as Record<string, unknown>;
  return [a.locality, a.administrativeArea].filter((v) => typeof v === "string" && v).join(", ");
}

/** Without a map pin, add the city to the search so results are at least in the right area. */
function localQuery(text: string, loc: LocationForSearch): string {
  const city = cityOf(loc);
  return centerOf(loc) || !city || text.toLowerCase().includes(city.split(",")[0].toLowerCase())
    ? text
    : `${text} in ${city}`;
}

export function cleanKeyword(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const k = raw.replace(/\s+/g, " ").trim().toLowerCase();
  return k.length >= 2 && k.length <= 80 ? k : null;
}

// ─── Rank checks ───────────────────────────────────────────

export async function checkKeywordRank(keywordId: string): Promise<{ position: number | null }> {
  const kw = await prisma.trackedKeyword.findUnique({ where: { id: keywordId }, include: { location: true } });
  if (!kw) throw new Error("Keyword not found");
  if (!kw.location.placeId) {
    throw new Error("Your Google place ID isn't known yet. Click Re-sync with Google, then try again.");
  }
  const ids = await searchPlaceIds(localQuery(kw.keyword, kw.location), centerOf(kw.location), SEARCH_RADIUS_METERS);
  const index = ids.indexOf(kw.location.placeId);
  const position = index >= 0 ? index + 1 : null;
  const now = new Date();
  await prisma.$transaction([
    prisma.keywordRankCheck.create({
      data: {
        keywordId: kw.id,
        position,
        resultsCount: ids.length,
        topPlaceIds: ids.slice(0, 3),
        checkedAt: now,
      },
    }),
    prisma.trackedKeyword.update({ where: { id: kw.id }, data: { lastCheckedAt: now } }),
  ]);
  return { position };
}

// ─── Competitors ───────────────────────────────────────────

export function defaultCompetitorQuery(loc: { primaryCategory: string | null; competitorQuery: string | null }, businessType?: string | null) {
  return (loc.competitorQuery || loc.primaryCategory || businessType || "shop").trim();
}

export async function refreshCompetitors(locationId: string, options: { manual?: boolean } = {}): Promise<CompetitorEntry[]> {
  const loc = await prisma.googleLocation.findUnique({ where: { id: locationId } });
  if (!loc) throw new Error("Location not found");
  const tenant = await prisma.tenant.findUnique({ where: { id: loc.tenantId }, select: { businessType: true } });

  if (options.manual) {
    const last = await prisma.competitorSnapshot.findFirst({
      where: { locationId },
      orderBy: { fetchedAt: "desc" },
      select: { fetchedAt: true },
    });
    if (last && Date.now() - last.fetchedAt.getTime() < MANUAL_COMPETITOR_REFRESH_MS) {
      throw new Error("Competitors were refreshed in the last 24 hours. They also refresh automatically every week.");
    }
  }

  const query = defaultCompetitorQuery(loc, tenant?.businessType);
  const center = centerOf(loc);
  const places = await searchPlacesWithRatings(localQuery(query, loc), center, COMPETITOR_RADIUS_KM * 1000);

  const entries: CompetitorEntry[] = places
    .map((p) => ({
      placeId: p.placeId,
      name: p.name,
      rating: p.rating,
      reviewCount: p.reviewCount,
      distanceKm: center && p.location ? Math.round(distanceKm(center, p.location) * 10) / 10 : null,
      mapsUrl: p.mapsUrl,
      isSelf: Boolean(loc.placeId && p.placeId === loc.placeId),
    }))
    // Keep the business itself even if it's slightly outside the radius.
    .filter((c) => c.isSelf || c.distanceKm === null || c.distanceKm <= COMPETITOR_RADIUS_KM);

  await prisma.competitorSnapshot.create({
    data: {
      tenantId: loc.tenantId,
      locationId,
      query,
      radiusKm: COMPETITOR_RADIUS_KM,
      competitorsJson: entries as unknown as object,
    },
  });
  return entries;
}

// ─── Keyword suggestions (free, from Google Business Profile) ──

/**
 * Real search terms people used to find this business on Google (last 3 full months), from the
 * Business Profile Performance API. Google hides terms with very few searches.
 */
export async function fetchSearchKeywordSuggestions(locationId: string): Promise<Array<{ keyword: string; searches: string }>> {
  const loc = await prisma.googleLocation.findUnique({ where: { id: locationId }, include: { connection: true } });
  if (!loc?.connection || loc.connection.accessToken.startsWith("ya29.simulated")) return [];
  const token = await refreshGoogleAccessToken(loc.connection.id);

  const id = loc.googleLocationId.replace(/^.*locations\//, "");
  const end = new Date();
  end.setUTCDate(1);
  end.setUTCMonth(end.getUTCMonth() - 1);
  const start = new Date(end);
  start.setUTCMonth(start.getUTCMonth() - 2);
  const params = new URLSearchParams({
    "monthlyRange.startMonth.year": String(start.getUTCFullYear()),
    "monthlyRange.startMonth.month": String(start.getUTCMonth() + 1),
    "monthlyRange.endMonth.year": String(end.getUTCFullYear()),
    "monthlyRange.endMonth.month": String(end.getUTCMonth() + 1),
    pageSize: "50",
  });
  const res = await fetch(
    `https://businessprofileperformance.googleapis.com/v1/locations/${id}/searchkeywords/impressions/monthly?${params}`,
    { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15000) }
  );
  if (!res.ok) {
    console.warn("Search keyword suggestions: Google returned", res.status);
    return [];
  }
  const json = await res.json();
  const list: Array<{ searchKeyword?: string; insightsValue?: { value?: string; threshold?: string } }> =
    json.searchKeywordsCounts || [];
  return list
    .filter((k) => k.searchKeyword)
    .map((k) => ({
      keyword: String(k.searchKeyword).toLowerCase(),
      searches: k.insightsValue?.value ? k.insightsValue.value : `under ${k.insightsValue?.threshold || "15"}`,
    }))
    .slice(0, 15);
}

export function categorySuggestions(loc: LocationForSearch, businessType?: string | null): string[] {
  const cat = (loc.primaryCategory || businessType || "").toLowerCase().replace(/&/g, "and").trim();
  if (!cat) return [];
  const city = cityOf(loc).split(",")[0].trim().toLowerCase();
  return [`${cat} near me`, city ? `${cat} in ${city}` : "", city ? `best ${cat} in ${city}` : `best ${cat}`].filter(Boolean);
}

// ─── Overview for the dashboard ────────────────────────────

export async function getRankingsOverview(tenantId: string) {
  const loc = await prisma.googleLocation.findFirst({
    where: { tenantId },
    orderBy: [{ isPrimaryBranch: "desc" }, { createdAt: "asc" }],
  });
  if (!loc) return { hasLocation: false as const };

  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId } });
  const [keywords, snapshot, ownReviews] = await Promise.all([
    prisma.trackedKeyword.findMany({
      where: { locationId: loc.id },
      orderBy: { createdAt: "asc" },
      include: { checks: { orderBy: { checkedAt: "desc" }, take: 12 } },
    }),
    prisma.competitorSnapshot.findFirst({ where: { locationId: loc.id }, orderBy: { fetchedAt: "desc" } }),
    prisma.googleReview.aggregate({ where: { locationId: loc.id }, _avg: { rating: true }, _count: { _all: true } }),
  ]);

  const competitors = (snapshot?.competitorsJson as unknown as CompetitorEntry[] | undefined) || [];
  const others = competitors.filter((c) => !c.isSelf);
  const rated = others.filter((c) => c.rating !== null);
  const self = competitors.find((c) => c.isSelf);

  // Names for "who is ahead": only known when that place is also in the competitor list.
  const nameById = new Map(competitors.map((c) => [c.placeId, c.name]));

  return {
    hasLocation: true as const,
    planAllowed: tenant ? await tenantAllowsAutoPosts(tenant) : false,
    configured: Boolean(getPlacesApiKey()),
    location: {
      id: loc.id,
      title: loc.title,
      hasPlaceId: Boolean(loc.placeId),
      hasPin: centerOf(loc) !== null,
      city: cityOf(loc),
    },
    maxKeywords: MAX_KEYWORDS,
    keywords: keywords.map((k) => {
      const [latest, previous] = k.checks;
      const positions = k.checks.map((c) => c.position).filter((p): p is number => p !== null);
      return {
        id: k.id,
        keyword: k.keyword,
        position: latest ? latest.position : undefined,
        previousPosition: previous ? previous.position : undefined,
        best: positions.length ? Math.min(...positions) : null,
        lastCheckedAt: latest?.checkedAt.toISOString() || null,
        resultsCount: latest?.resultsCount ?? 0,
        ahead: (latest?.topPlaceIds || [])
          .filter((id) => id !== loc.placeId)
          .map((id) => nameById.get(id) || null)
          .filter((n): n is string => Boolean(n)),
        history: [...k.checks].reverse().map((c) => ({ at: c.checkedAt.toISOString(), position: c.position })),
      };
    }),
    competitors: {
      query: defaultCompetitorQuery(loc, tenant?.businessType),
      fetchedAt: snapshot?.fetchedAt.toISOString() || null,
      radiusKm: snapshot?.radiusKm ?? COMPETITOR_RADIUS_KM,
      list: competitors,
      you: {
        rating: self?.rating ?? (ownReviews._avg.rating !== null ? Math.round(ownReviews._avg.rating * 10) / 10 : null),
        reviewCount: self?.reviewCount ?? ownReviews._count._all,
        rankByReviews: self ? [...competitors].sort((a, b) => b.reviewCount - a.reviewCount).indexOf(self) + 1 : null,
      },
      areaAverage: {
        rating: rated.length ? Math.round((rated.reduce((s, c) => s + (c.rating || 0), 0) / rated.length) * 10) / 10 : null,
        reviewCount: others.length ? Math.round(others.reduce((s, c) => s + c.reviewCount, 0) / others.length) : null,
      },
    },
    categorySuggestions: categorySuggestions(loc, tenant?.businessType),
  };
}
