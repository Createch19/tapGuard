import { NextRequest, NextResponse } from "next/server";
import { requireTenantUser } from "@/lib/auth-utils";
import { prisma } from "@/lib/prisma";
import { publishGoogleMediaPhoto, refreshGoogleAccessToken } from "@/lib/google-sync";

const GOOGLE_PHOTO_CATEGORIES = new Set([
  "COVER",
  "PROFILE",
  "LOGO",
  "EXTERIOR",
  "INTERIOR",
  "PRODUCT",
  "AT_WORK",
  "FOOD_AND_DRINK",
  "MENU",
  "COMMON_AREA",
  "ROOMS",
  "TEAMS",
  "ADDITIONAL",
]);

export async function POST(request: NextRequest) {
  try {
    const { tenantId } = await requireTenantUser();
    const body = await request.json();
    const { action, mediaId, flagReason, locationId, category, sourceUrl } = body;

    if (action === "flag_photo") {
      const owned = await prisma.googleMediaItem.findFirst({
        where: { id: mediaId, location: { tenantId } },
        select: { id: true },
      });
      if (!owned) {
        return NextResponse.json({ error: "Photo not found" }, { status: 404 });
      }

      const updated = await prisma.googleMediaItem.update({
        where: { id: owned.id },
        data: {
          flaggedForRemoval: true,
          flagReason: flagReason || "Inappropriate / Violates Google Policy",
        },
      });

      // Google's API does not let a business report customer photos; that is done on Google Maps.
      return NextResponse.json({
        success: true,
        message:
          "Photo marked in TapGenie. To ask Google to remove it, open the photo on Google Maps and choose \"Report a problem\".",
        mediaItem: updated,
      });
    }

    if (action === "add_photo") {
      if (!locationId || !sourceUrl) {
        return NextResponse.json({ error: "locationId and sourceUrl are required" }, { status: 400 });
      }

      const cleanUrl = String(sourceUrl).trim();
      if (!/^https:\/\//i.test(cleanUrl)) {
        return NextResponse.json(
          { error: "Photo URL must be a public https:// link so Google can fetch it." },
          { status: 400 }
        );
      }

      const location = await prisma.googleLocation.findFirst({
        where: { id: locationId, tenantId },
        include: { connection: true },
      });
      if (!location) {
        return NextResponse.json({ error: "Location not found" }, { status: 404 });
      }

      const photoCategory = GOOGLE_PHOTO_CATEGORIES.has(String(category)) ? String(category) : "ADDITIONAL";
      const isLive =
        location.connection && !location.connection.accessToken.startsWith("ya29.simulated");

      let googleMediaId: string | null = null;
      let googleUrl: string | null = null;
      let thumbnailUrl: string | null = null;

      if (isLive && location.connection) {
        let result: Awaited<ReturnType<typeof publishGoogleMediaPhoto>>;
        try {
          const accessToken = await refreshGoogleAccessToken(location.connection.id);
          result = await publishGoogleMediaPhoto(
            location.connection.googleAccountId,
            location.googleLocationId,
            cleanUrl,
            photoCategory,
            accessToken
          );
        } catch (pubErr) {
          result = { success: false, error: (pubErr as Error).message };
        }

        if (!result.success) {
          console.error("Google rejected photo upload:", result.error);
          return NextResponse.json(
            { error: `Google did not accept the photo: ${result.error || "unknown error"}` },
            { status: 502 }
          );
        }
        googleMediaId = result.data?.name || null;
        googleUrl = result.data?.googleUrl || null;
        thumbnailUrl = result.data?.thumbnailUrl || null;
      }

      const newMedia = await prisma.googleMediaItem.create({
        data: {
          locationId: location.id,
          googleMediaId,
          category: photoCategory,
          sourceUrl: googleUrl || cleanUrl,
          thumbnailUrl: thumbnailUrl || googleUrl || cleanUrl,
          isCustomerUser: false,
        },
      });

      return NextResponse.json({
        success: true,
        message: isLive
          ? "Photo uploaded to your Google Business Profile."
          : "Photo saved (sandbox mode — not sent to Google).",
        mediaItem: newMedia,
      });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (error) {
    console.error("POST /api/dashboard/google/media error:", error);
    return NextResponse.json(
      { error: (error as Error).message || "Internal server error" },
      { status: 500 }
    );
  }
}
