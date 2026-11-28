import { NextRequest, NextResponse } from "next/server";
import { requireTenantUser } from "@/lib/auth-utils";
import { prisma } from "@/lib/prisma";
import { publishGoogleHours, refreshGoogleAccessToken } from "@/lib/google-sync";

const DAY_KEYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];

export async function POST(request: NextRequest) {
  try {
    const { tenantId } = await requireTenantUser();
    const body = await request.json();
    const { locationId, regularHours, specialHours } = body;

    if (!locationId) {
      return NextResponse.json({ error: "locationId is required" }, { status: 400 });
    }

    const location = await prisma.googleLocation.findFirst({
      where: { id: locationId, tenantId },
      include: { connection: true },
    });

    if (!location) {
      return NextResponse.json({ error: "Location not found" }, { status: 404 });
    }

    const isLive =
      location.connection && !location.connection.accessToken.startsWith("ya29.simulated");

    if (isLive && location.connection) {
      // Publishing an empty schedule would wipe the business's real hours on Google.
      const hasAnyDay = DAY_KEYS.some((d) => regularHours?.[d]?.open && regularHours?.[d]?.close);
      if (!hasAnyDay) {
        return NextResponse.json(
          { error: "Add opening hours for at least one day before publishing to Google." },
          { status: 400 }
        );
      }

      let result: { success: boolean; error?: string };
      try {
        const accessToken = await refreshGoogleAccessToken(location.connection.id);
        result = await publishGoogleHours(
          location.googleLocationId,
          regularHours || {},
          // The dashboard only edits weekly hours; keep the stored special hours so they aren't wiped on Google.
          Array.isArray(specialHours) ? specialHours : ((location.specialHoursJson as unknown[]) || []),
          accessToken
        );
      } catch (pubErr) {
        result = { success: false, error: (pubErr as Error).message };
      }

      if (!result.success) {
        console.error("Google rejected hours update:", result.error);
        return NextResponse.json(
          { error: `Google did not accept the hours update: ${result.error || "unknown error"}` },
          { status: 502 }
        );
      }
    }

    const updated = await prisma.googleLocation.update({
      where: { id: location.id },
      data: {
        regularHoursJson: regularHours || undefined,
        specialHoursJson: specialHours || undefined,
      },
    });

    return NextResponse.json({
      success: true,
      message: isLive
        ? "Operating hours updated on Google Search & Maps."
        : "Operating hours saved (sandbox mode — not sent to Google).",
      location: updated,
    });
  } catch (error) {
    console.error("POST /api/dashboard/google/hours error:", error);
    return NextResponse.json(
      { error: (error as Error).message || "Internal server error" },
      { status: 500 }
    );
  }
}
