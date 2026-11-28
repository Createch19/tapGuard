/**
 * Google Places API (New) client for rank tracking and real competitors.
 *
 * Billing (Google charges per request by the most expensive field asked for):
 * - IDS_ONLY: Text Search asking only for place IDs. Free with no limit. Used for rank tracking.
 * - ENTERPRISE: asking for ratings / review counts. Free up to Google's monthly allowance (about 1,000),
 *   then paid. TapGenie counts these and stops at PLACES_MONTHLY_PAID_LIMIT (default 900) so the bill
 *   stays at zero. Set a quota in Google Cloud as well, as a hard backstop.
 *
 * Needs GOOGLE_PLACES_API_KEY (restrict it to the Places API and the server's IP in Google Cloud).
 */
import { prisma } from "@/lib/prisma";
import { istDateKey } from "@/lib/auto-posts";

const SEARCH_URL = "https://places.googleapis.com/v1/places:searchText";

export type PlacesTier = "IDS_ONLY" | "ENTERPRISE";

export class PlacesLimitError extends Error {
  code = "PLACES_MONTHLY_LIMIT";
  constructor() {
    super("This month's free allowance for competitor data is used up. It refreshes on the 1st.");
  }
}

export class PlacesNotConfiguredError extends Error {
  code = "PLACES_NOT_CONFIGURED";
  constructor() {
    super("Rank tracking isn't set up on this server yet (Google Places API key missing).");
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
  if (tier === "ENTERPRISE" && count > paidMonthlyLimit()) {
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
    "places.id,places.displayName,places.rating,places.userRatingCount,places.location,places.googleMapsUri"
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
    };
  });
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
