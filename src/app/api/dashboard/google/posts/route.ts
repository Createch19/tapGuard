import { NextRequest, NextResponse } from "next/server";
import { requireTenantUser } from "@/lib/auth-utils";
import { prisma } from "@/lib/prisma";
import { publishGoogleLocalPost, refreshGoogleAccessToken } from "@/lib/google-sync";

export async function POST(request: NextRequest) {
  try {
    const { tenantId } = await requireTenantUser();
    const body = await request.json();
    const {
      locationId,
      topicType = "STANDARD",
      summary,
      callToAction,
      actionUrl,
      mediaUrl,
      couponCode,
      startDate,
      endDate,
    } = body;

    if (!locationId || !summary) {
      return NextResponse.json({ error: "Location ID and post summary are required" }, { status: 400 });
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

    let liveGooglePostId: string | null = null;

    if (isLive && location.connection) {
      let pubResult: { success: boolean; data?: { name?: string }; error?: string };
      try {
        const accessToken = await refreshGoogleAccessToken(location.connection.id);
        pubResult = await publishGoogleLocalPost(
          location.connection.googleAccountId,
          location.googleLocationId,
          {
            summary: String(summary).trim(),
            topicType,
            callToAction,
            actionUrl,
            mediaUrl,
          },
          accessToken
        );
      } catch (pubErr) {
        pubResult = { success: false, error: (pubErr as Error).message };
      }

      if (!pubResult.success) {
        console.error("Google rejected local post:", pubResult.error);
        return NextResponse.json(
          { error: `Google did not accept the post: ${pubResult.error || "unknown error"}` },
          { status: 502 }
        );
      }
      liveGooglePostId = pubResult.data?.name || null;
    }

    const post = await prisma.googlePost.create({
      data: {
        locationId: location.id,
        googlePostId: liveGooglePostId,
        topicType,
        summary: String(summary).trim(),
        callToAction: callToAction || null,
        actionUrl: actionUrl || null,
        mediaUrl: mediaUrl || null,
        couponCode: couponCode ? String(couponCode).trim() : null,
        startDate: startDate ? new Date(startDate) : null,
        endDate: endDate ? new Date(endDate) : null,
        status: "PUBLISHED",
        publishedAt: new Date(),
      },
    });

    return NextResponse.json({
      success: true,
      message: isLive
        ? "Google Post published live to Google Search and Maps!"
        : "Post saved (sandbox mode — not sent to Google).",
      post,
    });
  } catch (error) {
    console.error("POST /api/dashboard/google/posts error:", error);
    return NextResponse.json(
      { error: (error as Error).message || "Internal server error" },
      { status: 500 }
    );
  }
}
