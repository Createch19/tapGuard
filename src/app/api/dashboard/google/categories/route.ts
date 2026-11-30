import { NextRequest, NextResponse } from "next/server";
import { requireTenantUser } from "@/lib/auth-utils";
import { prisma } from "@/lib/prisma";
import { refreshGoogleAccessToken, searchGoogleCategories, type GoogleCategory } from "@/lib/google-sync";

export const dynamic = "force-dynamic";

/** Used only for sandbox (sample) connections, which can't call Google. */
const SAMPLE_CATEGORIES: GoogleCategory[] = [
  "sporting_goods_store:Sporting goods store",
  "sportswear_store:Sportswear store",
  "shoe_store:Shoe store",
  "bicycle_store:Bicycle store",
  "exercise_equipment_store:Exercise equipment store",
  "trophy_shop:Trophy shop",
  "beauty_salon:Beauty salon",
  "hair_salon:Hair salon",
  "spa:Spa",
  "bridal_shop:Bridal shop",
  "restaurant:Restaurant",
  "south_indian_restaurant:South Indian restaurant",
  "cafe:Cafe",
  "bakery:Bakery",
  "sweets_store:Sweets store",
  "dental_clinic:Dental clinic",
  "medical_clinic:Medical clinic",
  "pharmacy:Pharmacy",
  "gym:Gym",
  "clothing_store:Clothing store",
  "mobile_phone_store:Mobile phone store",
  "car_repair:Car repair and maintenance service",
].map((s) => {
  const [id, displayName] = s.split(":");
  return { name: `categories/gcid:${id}`, displayName };
});

/** GET ?q=term&locationId=… → matching Google Business Profile categories. */
export async function GET(request: NextRequest) {
  let tenantId: string;
  try {
    ({ tenantId } = await requireTenantUser());
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") || "").replace(/[^\p{L}\p{N} &'-]/gu, " ").replace(/\s+/g, " ").trim();
  if (q.length < 2 || q.length > 60) return NextResponse.json({ categories: [] });

  const locationId = searchParams.get("locationId");
  const location = await prisma.googleLocation.findFirst({
    where: { tenantId, ...(locationId ? { id: locationId } : {}) },
    include: { connection: true },
    orderBy: [{ isPrimaryBranch: "desc" }, { createdAt: "asc" }],
  });
  if (!location?.connection) return NextResponse.json({ error: "Connect Google first." }, { status: 400 });

  if (location.connection.accessToken.startsWith("ya29.simulated")) {
    const term = q.toLowerCase();
    return NextResponse.json({
      categories: SAMPLE_CATEGORIES.filter((c) => c.displayName.toLowerCase().includes(term)).slice(0, 20),
      sample: true,
    });
  }

  try {
    const token = await refreshGoogleAccessToken(location.connection.id);
    return NextResponse.json({ categories: await searchGoogleCategories(q, token) });
  } catch (err) {
    console.warn("Category search failed:", err);
    return NextResponse.json({ error: "Couldn't search Google categories. Please try again." }, { status: 502 });
  }
}
