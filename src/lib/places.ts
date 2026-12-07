/**
 * Google Places API (New) client for rank tracking and real competitors.
 *
 * Billing (Google charges per request by the most expensive field asked for):
 * - IDS_ONLY: Text Search asking only for place IDs. Free with no limit. Used for rank tracking.
 * - PRO: names and addresses (sales audit business search). Free up to about 5,000 a month; TapGenie
 *   stops at 4,500.
 * - ENTERPRISE: asking for ratings / review counts / place details. Free up to Google's monthly allowance
 *   (about 1,000), then paid. TapGenie counts these and stops at PLACES_MONTHLY_PAID_LIMIT (default 900) so
 *   the bill stays at zero. Set a quota in Google Cloud as well, as a hard backstop.
 *
 * Needs GOOGLE_PLACES_API_KEY (restrict it to the Places API and the server's IP in Google Cloud).
 */
import { prisma } from "@/lib/prisma";
import { istDateKey } from "@/lib/auto-posts";

const SEARCH_URL = "https://places.googleapis.com/v1/places:searchText";

export type PlacesTier = "IDS_ONLY" | "PRO" | "ENTERPRISE";

const PRO_MONTHLY_LIMIT = 4500;

export class PlacesLimitError extends Error {
  code = "PLACES_MONTHLY_LIMIT";
  constructor() {
    super("This month's free Google Places allowance is used up. It refreshes on the 1st.");
  }
}

export class PlacesNotConfiguredError extends Error {
  code = "PLACES_NOT_CONFIGURED";
  constructor() {
    super("Google Places isn't set up on this server yet (GOOGLE_PLACES_API_KEY is missing).");
  }
}

export function getPlacesApiKey(): string | null {
  const key = process.env.GOOGLE_PLACES_API_KEY;
  return key && key.trim().length > 10 ? key.trim() : null;
}

export function paidMonthlyLimit(): number {
  const n = Number(process.env.PLACES_MONTHLY_PAID_LIMIT);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 900;
}

function currentMonth(): string {
  return istDateKey(new Date()).slice(0, 7);
}

/**
 * Atomically counts one call. For ENTERPRISE calls, refuses (and undoes the count) once the monthly
 * limit is reached, so two requests at the same time can't both slip past the limit.
 */
async function reserveCall(tier: PlacesTier): Promise<void> {
  const month = currentMonth();
  const rows = await prisma.$queryRaw<Array<{ count: number }>>`
    INSERT INTO places_api_usage (id, month, tier, count, updated_at)
    VALUES (gen_random_uuid(), ${month}, ${tier}, 1, now())
    ON CONFLICT (month, tier) DO UPDATE SET count = places_api_usage.count + 1, updated_at = now()
    RETURNING count`;
  const count = Number(rows[0]?.count ?? 0);
  const limit = tier === "ENTERPRISE" ? paidMonthlyLimit() : tier === "PRO" ? PRO_MONTHLY_LIMIT : Infinity;
  if (count > limit) {
    await prisma.$executeRaw`
      UPDATE places_api_usage SET count = count - 1 WHERE month = ${month} AND tier = ${tier}`;
    throw new PlacesLimitError();
  }
}

export async function getPlacesUsage(): Promise<{ month: string; idsOnly: number; paid: number; paidLimit: number }> {
  const month = currentMonth();
  const rows = await prisma.placesApiUsage.findMany({ where: { month } });
  return {
    month,
    idsOnly: rows.find((r) => r.tier === "IDS_ONLY")?.count ?? 0,
    paid: rows.find((r) => r.tier === "ENTERPRISE")?.count ?? 0,
    paidLimit: paidMonthlyLimit(),
  };
}

export interface LatLng {
  lat: number;
  lng: number;
}

async function searchText(body: Record<string, unknown>, fieldMask: string): Promise<Array<Record<string, unknown>>> {
  const key = getPlacesApiKey();
  if (!key) throw new PlacesNotConfiguredError();
  const res = await fetch(SEARCH_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": key,
      "X-Goog-FieldMask": fieldMask,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = json?.error?.message || `Google Places returned ${res.status}`;
    throw new Error(`Google Places: ${msg}`);
  }
  return Array.isArray(json.places) ? json.places : [];
}

function searchBody(query: string, center: LatLng | null, radiusMeters: number) {
  return {
    textQuery: query,
    pageSize: 20,
    languageCode: "en",
    regionCode: "IN",
    ...(center
      ? {
          locationBias: {
            circle: {
              center: { latitude: center.lat, longitude: center.lng },
              radius: Math.min(Math.max(radiusMeters, 100), 50000),
            },
          },
        }
      : {}),
  };
}

/** Free (IDs only). Returns place IDs in Google's order for a search near `center`. */
export async function searchPlaceIds(query: string, center: LatLng | null, radiusMeters = 5000): Promise<string[]> {
  await reserveCall("IDS_ONLY");
  const places = await searchText(searchBody(query, center, radiusMeters), "places.id");
  return places.map((p) => String(p.id || "")).filter(Boolean);
}

export interface PlaceWithRating {
  placeId: string;
  name: string;
  rating: number | null;
  reviewCount: number;
  location: LatLng | null;
  mapsUrl: string | null;
  category: string | null;
}

/** Paid tier (counted against the monthly limit). Returns places with ratings and review counts. */
export async function searchPlacesWithRatings(
  query: string,
  center: LatLng | null,
  radiusMeters = 5000
): Promise<PlaceWithRating[]> {
  if (!getPlacesApiKey()) throw new PlacesNotConfiguredError();
  await reserveCall("ENTERPRISE");
  const places = await searchText(
    searchBody(query, center, radiusMeters),
    "places.id,places.displayName,places.rating,places.userRatingCount,places.location,places.googleMapsUri,places.primaryTypeDisplayName"
  );
  return places.map((p) => {
    const loc = p.location as { latitude?: number; longitude?: number } | undefined;
    const name = p.displayName as { text?: string } | undefined;
    return {
      placeId: String(p.id || ""),
      name: name?.text || "Unnamed business",
      rating: typeof p.rating === "number" ? p.rating : null,
      reviewCount: typeof p.userRatingCount === "number" ? p.userRatingCount : 0,
      location:
        loc && typeof loc.latitude === "number" && typeof loc.longitude === "number"
          ? { lat: loc.latitude, lng: loc.longitude }
          : null,
      mapsUrl: typeof p.googleMapsUri === "string" ? p.googleMapsUri : null,
      category: (p.primaryTypeDisplayName as { text?: string } | undefined)?.text || null,
    };
  });
}

export interface PlaceSearchResult {
  placeId: string;
  name: string;
  address: string;
  category: string | null;
}

/** Pro tier (counted). Finds businesses by name for the sales audit picker. */
export async function searchBusinessesByName(query: string): Promise<PlaceSearchResult[]> {
  if (!getPlacesApiKey()) throw new PlacesNotConfiguredError();
  await reserveCall("PRO");
  const places = await searchText(
    { textQuery: query, pageSize: 6, languageCode: "en", regionCode: "IN" },
    "places.id,places.displayName,places.formattedAddress,places.primaryTypeDisplayName"
  );
  return places.map((p) => ({
    placeId: String(p.id || ""),
    name: (p.displayName as { text?: string } | undefined)?.text || "Unnamed business",
    address: typeof p.formattedAddress === "string" ? p.formattedAddress : "",
    category: (p.primaryTypeDisplayName as { text?: string } | undefined)?.text || null,
  })).filter((p) => p.placeId);
}

export interface PlaceDetails {
  placeId: string;
  name: string;
  address: string;
  locality: string | null;
  location: LatLng | null;
  category: string | null;
  businessStatus: string | null;
  mapsUrl: string | null;
  rating: number | null;
  reviewCount: number;
  hasHours: boolean;
  phone: string | null;
  website: string | null;
  photoCount: number;
  latestReviewAt: string | null;
  reviewsSample: Array<{ rating: number; text: string; publishedAt: string | null }>;
}

/** Paid tier (counted against the monthly limit). Public details of one business. */
export async function getPlaceDetails(placeId: string): Promise<PlaceDetails> {
  const key = getPlacesApiKey();
  if (!key) throw new PlacesNotConfiguredError();
  if (!/^[A-Za-z0-9_-]{10,300}$/.test(placeId)) throw new Error("Invalid place ID");
  await reserveCall("ENTERPRISE");
  const res = await fetch(`https://places.googleapis.com/v1/places/${placeId}?languageCode=en&regionCode=IN`, {
    headers: {
      "X-Goog-Api-Key": key,
      "X-Goog-FieldMask":
        "id,displayName,formattedAddress,addressComponents,location,primaryTypeDisplayName,businessStatus,googleMapsUri,rating,userRatingCount,regularOpeningHours,nationalPhoneNumber,websiteUri,photos,reviews",
    },
    signal: AbortSignal.timeout(15000),
  });
  const p = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Google Places: ${p?.error?.message || `returned ${res.status}`}`);
  const comps = (p.addressComponents || []) as Array<{ longText?: string; types?: string[] }>;
  const locality =
    comps.find((c) => c.types?.includes("sublocality_level_1"))?.longText ||
    comps.find((c) => c.types?.includes("locality"))?.longText ||
    null;
  const reviews = (p.reviews || []) as Array<{ rating?: number; text?: { text?: string }; publishTime?: string }>;
  const times = reviews.map((r) => r.publishTime).filter((t): t is string => Boolean(t)).sort();
  return {
    placeId: String(p.id || placeId),
    name: p.displayName?.text || "Unnamed business",
    address: p.formattedAddress || "",
    locality,
    location:
      typeof p.location?.latitude === "number" && typeof p.location?.longitude === "number"
        ? { lat: p.location.latitude, lng: p.location.longitude }
        : null,
    category: p.primaryTypeDisplayName?.text || null,
    businessStatus: p.businessStatus || null,
    mapsUrl: p.googleMapsUri || null,
    rating: typeof p.rating === "number" ? p.rating : null,
    reviewCount: typeof p.userRatingCount === "number" ? p.userRatingCount : 0,
    hasHours: Boolean(p.regularOpeningHours?.periods?.length || p.regularOpeningHours?.weekdayDescriptions?.length),
    phone: p.nationalPhoneNumber || null,
    website: p.websiteUri || null,
    photoCount: Array.isArray(p.photos) ? p.photos.length : 0,
    latestReviewAt: times.length ? times[times.length - 1] : null,
    reviewsSample: reviews.slice(0, 5).map((r) => ({
      rating: r.rating ?? 0,
      text: (r.text?.text || "").slice(0, 300),
      publishedAt: r.publishTime || null,
    })),
  };
}

/** Straight-line distance in km. */
export function distanceKm(a: LatLng, b: LatLng): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
