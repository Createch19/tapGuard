import { NextRequest, NextResponse } from "next/server";
import { requireTenantUser } from "@/lib/auth-utils";
import { prisma } from "@/lib/prisma";
import {
  addDaysToKey,
  generateWeekDrafts,
  istToDate,
  istWeekStart,
  isValidDateKey,
  isValidTimeKey,
  MAX_POST_LENGTH,
  POST_CTA_TYPES,
  POST_TOPICS,
  tenantAllowsAutoPosts,
  WEEK_DAYS,
} from "@/lib/auto-posts";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const DEFAULT_SETTINGS = {
  enabled: false,
  postDays: ["MON", "WED", "FRI"],
  postTime: "10:00",
  requireApproval: true,
  topics: ["PRODUCT", "OFFER", "TIP", "FESTIVAL"],
  callToAction: null as string | null,
  actionUrl: null as string | null,
  useOwnPhotos: true,
  extraInstructions: null as string | null,
  lastGeneratedWeek: null as string | null,
  lastError: null as string | null,
};

// One manual "write posts now" per location per minute, so the button can't be spammed into Gemini.
const lastManualGenerate = new Map<string, number>();

function rethrowRedirect(err: unknown) {
  const e = err as { message?: string; digest?: string };
  if (e?.message === "NEXT_REDIRECT" || e?.digest?.startsWith?.("NEXT_REDIRECT")) throw err;
}

async function resolveLocation(tenantId: string, locationId?: string | null) {
  if (locationId) {
    return prisma.googleLocation.findFirst({ where: { id: locationId, tenantId }, include: { connection: true } });
  }
  return prisma.googleLocation.findFirst({
    where: { tenantId },
    orderBy: [{ isPrimaryBranch: "desc" }, { createdAt: "asc" }],
    include: { connection: true },
  });
}

function validUrl(v: unknown): string | null {
  if (typeof v !== "string" || !v.trim()) return null;
  try {
    const u = new URL(v.trim());
    return u.protocol === "https:" && v.length <= 2000 ? u.toString() : null;
  } catch {
    return null;
  }
}

async function generateNow(locationId: string) {
  const now = new Date();
  const thisWeek = istWeekStart(now);
  const nextWeek = addDaysToKey(thisWeek, 7);
  let created = 0;
  let reason: string | undefined;
  for (const week of [thisWeek, nextWeek]) {
    const r = await generateWeekDrafts(locationId, week, now);
    created += r.created;
    if (r.skippedReason) {
      reason = r.skippedReason;
      break;
    }
  }
  await prisma.googleAutoPostSetting.update({
    where: { locationId },
    data: reason ? { lastError: reason } : { lastGeneratedWeek: nextWeek, lastError: null },
  });
  return { created, reason };
}

/** Calendar data: settings, posts around the month, photos the owner can attach. */
export async function GET(request: NextRequest) {
  try {
    const { tenantId } = await requireTenantUser();
    const sp = request.nextUrl.searchParams;
    const location = await resolveLocation(tenantId, sp.get("locationId"));
    if (!location) {
      return NextResponse.json({ hasLocation: false, message: "Connect Google first to schedule posts." });
    }

    const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, include: { geminiConfig: true } });
    const month = /^\d{4}-\d{2}$/.test(sp.get("month") || "") ? (sp.get("month") as string) : null;
    const now = new Date();
    const monthStartKey = month ? `${month}-01` : `${istWeekStart(now).slice(0, 7)}-01`;
    // Include the week before and after so the calendar's leading/trailing days are filled.
    const from = istToDate(addDaysToKey(monthStartKey, -7), "00:00");
    const to = istToDate(addDaysToKey(monthStartKey, 45), "00:00");

    const [setting, posts, photos, pendingApproval, failed] = await Promise.all([
      prisma.googleAutoPostSetting.findUnique({ where: { locationId: location.id } }),
      prisma.googlePost.findMany({
        where: {
          locationId: location.id,
          OR: [
            { scheduledAt: { gte: from, lt: to } },
            { scheduledAt: null, publishedAt: { gte: from, lt: to } },
          ],
        },
        orderBy: [{ scheduledAt: "asc" }, { publishedAt: "asc" }],
      }),
      prisma.googleMediaItem.findMany({
        where: { locationId: location.id, isCustomerUser: false, flaggedForRemoval: false },
        orderBy: { createdAt: "desc" },
        take: 40,
        select: { id: true, sourceUrl: true, thumbnailUrl: true, category: true },
      }),
      prisma.googlePost.count({
        where: { locationId: location.id, status: "GENERATED", scheduledAt: { gt: now } },
      }),
      prisma.googlePost.count({
        where: { locationId: location.id, status: "FAILED", updatedAt: { gt: new Date(now.getTime() - 14 * 86400000) } },
      }),
    ]);

    return NextResponse.json({
      hasLocation: true,
      location: { id: location.id, title: location.title },
      isLiveGoogle: Boolean(location.connection && !location.connection.accessToken.startsWith("ya29.simulated")),
      planAllowed: tenant ? await tenantAllowsAutoPosts(tenant) : false,
      hasGeminiKey: Boolean(tenant?.geminiConfig?.customApiKey || process.env.GEMINI_API_KEY),
      schedulerConfigured: Boolean(process.env.CRON_SECRET && process.env.CRON_SECRET.length >= 16),
      settings: setting
        ? {
            enabled: setting.enabled,
            postDays: setting.postDays,
            postTime: setting.postTime,
            requireApproval: setting.requireApproval,
            topics: setting.topics,
            callToAction: setting.callToAction,
            actionUrl: setting.actionUrl,
            useOwnPhotos: setting.useOwnPhotos,
            extraInstructions: setting.extraInstructions,
            lastGeneratedWeek: setting.lastGeneratedWeek,
            lastError: setting.lastError,
          }
        : DEFAULT_SETTINGS,
      posts: posts.map((p) => ({
        id: p.id,
        summary: p.summary,
        status: p.status,
        source: p.source,
        topicType: p.topicType,
        mediaUrl: p.mediaUrl,
        callToAction: p.callToAction,
        actionUrl: p.actionUrl,
        scheduledAt: p.scheduledAt?.toISOString() || null,
        publishedAt: p.publishedAt?.toISOString() || null,
        errorMessage: p.errorMessage,
        searchUrl: p.searchUrl,
      })),
      photos: photos
        .filter((m) => m.sourceUrl.startsWith("https://"))
        .map((m) => ({ id: m.id, url: m.sourceUrl, thumbnailUrl: m.thumbnailUrl || m.sourceUrl, category: m.category })),
      pendingApproval,
      failed,
    });
  } catch (err) {
    rethrowRedirect(err);
    console.error("GET /api/dashboard/google/auto-posts error:", err);
    return NextResponse.json({ error: "Could not load the post calendar." }, { status: 500 });
  }
}

/** Save the weekly auto-post settings. */
export async function PUT(request: NextRequest) {
  try {
    const { tenantId } = await requireTenantUser();
    const body = await request.json().catch(() => ({}));
    const location = await resolveLocation(tenantId, body.locationId);
    if (!location) return NextResponse.json({ error: "Location not found" }, { status: 404 });

    const tenant = await prisma.tenant.findUnique({ where: { id: tenantId } });
    if (!tenant || !(await tenantAllowsAutoPosts(tenant))) {
      return NextResponse.json({ error: "Your plan does not include Google posts." }, { status: 403 });
    }

    const postDays: string[] = Array.isArray(body.postDays)
      ? WEEK_DAYS.filter((d) => body.postDays.includes(d))
      : DEFAULT_SETTINGS.postDays;
    if (postDays.length === 0) {
      return NextResponse.json({ error: "Pick at least one day to post on." }, { status: 400 });
    }
    const postTime = isValidTimeKey(body.postTime) ? body.postTime : null;
    if (!postTime) return NextResponse.json({ error: "Pick a valid posting time." }, { status: 400 });

    const topics: string[] = Array.isArray(body.topics)
      ? POST_TOPICS.filter((t) => body.topics.includes(t))
      : DEFAULT_SETTINGS.topics;
    if (topics.length === 0) {
      return NextResponse.json({ error: "Pick at least one kind of post." }, { status: 400 });
    }

    const callToAction =
      typeof body.callToAction === "string" && (POST_CTA_TYPES as readonly string[]).includes(body.callToAction)
        ? body.callToAction
        : null;
    const actionUrl = callToAction && callToAction !== "CALL" ? validUrl(body.actionUrl) : null;
    if (callToAction && callToAction !== "CALL" && !actionUrl) {
      return NextResponse.json({ error: "The button needs a link starting with https://" }, { status: 400 });
    }

    const enabled = Boolean(body.enabled);
    const data = {
      enabled,
      postDays,
      postsPerWeek: postDays.length,
      postTime,
      requireApproval: body.requireApproval !== false,
      topics,
      callToAction,
      // Google's CALL button uses the profile's phone number and takes no link.
      actionUrl: callToAction === "CALL" ? null : actionUrl,
      useOwnPhotos: body.useOwnPhotos !== false,
      extraInstructions:
        typeof body.extraInstructions === "string" && body.extraInstructions.trim()
          ? body.extraInstructions.trim().slice(0, 600)
          : null,
    };

    const before = await prisma.googleAutoPostSetting.findUnique({ where: { locationId: location.id } });
    await prisma.googleAutoPostSetting.upsert({
      where: { locationId: location.id },
      update: data,
      create: { ...data, locationId: location.id, tenantId },
    });

    // Turning it on writes this week's and next week's posts straight away instead of waiting for the scheduler.
    let generated: { created: number; reason?: string } | null = null;
    if (enabled && !before?.enabled) {
      generated = await generateNow(location.id);
    }

    return NextResponse.json({
      success: true,
      warning: Boolean(generated?.reason),
      message: generated
        ? generated.reason
          ? `Settings saved, but posts could not be written: ${generated.reason}`
          : `Auto posts are on. ${generated.created} post${generated.created === 1 ? "" : "s"} written for this week and next.`
        : "Auto post settings saved.",
    });
  } catch (err) {
    rethrowRedirect(err);
    console.error("PUT /api/dashboard/google/auto-posts error:", err);
    return NextResponse.json({ error: "Could not save auto post settings." }, { status: 500 });
  }
}

/** Actions: generate drafts now, approve all drafts, or schedule a post written by the owner. */
export async function POST(request: NextRequest) {
  try {
    const { tenantId } = await requireTenantUser();
    const body = await request.json().catch(() => ({}));
    const location = await resolveLocation(tenantId, body.locationId);
    if (!location) return NextResponse.json({ error: "Location not found" }, { status: 404 });

    const tenant = await prisma.tenant.findUnique({ where: { id: tenantId } });
    if (!tenant || !(await tenantAllowsAutoPosts(tenant))) {
      return NextResponse.json({ error: "Your plan does not include Google posts." }, { status: 403 });
    }

    const action = body.action;

    if (action === "generate") {
      const setting = await prisma.googleAutoPostSetting.findUnique({ where: { locationId: location.id } });
      if (!setting) {
        return NextResponse.json({ error: "Save your auto post settings first." }, { status: 400 });
      }
      const last = lastManualGenerate.get(location.id) || 0;
      if (Date.now() - last < 60_000) {
        return NextResponse.json({ error: "Please wait a minute before writing posts again." }, { status: 429 });
      }
      lastManualGenerate.set(location.id, Date.now());
      const r = await generateNow(location.id);
      if (r.reason) return NextResponse.json({ error: r.reason }, { status: 400 });
      return NextResponse.json({
        success: true,
        created: r.created,
        message:
          r.created > 0
            ? `${r.created} new post${r.created === 1 ? "" : "s"} written for this week and next.`
            : "Every posting day this week and next already has a post.",
      });
    }

    if (action === "approve_all") {
      const r = await prisma.googlePost.updateMany({
        where: { locationId: location.id, status: "GENERATED", scheduledAt: { gt: new Date() } },
        data: { status: "APPROVED" },
      });
      return NextResponse.json({
        success: true,
        message: r.count > 0 ? `${r.count} post${r.count === 1 ? "" : "s"} approved.` : "No posts are waiting for approval.",
      });
    }

    if (action === "schedule") {
      const summary = typeof body.summary === "string" ? body.summary.trim() : "";
      if (summary.length < 10) {
        return NextResponse.json({ error: "Write the post first (at least a sentence)." }, { status: 400 });
      }
      if (!isValidDateKey(body.date) || !isValidTimeKey(body.time)) {
        return NextResponse.json({ error: "Pick a valid date and time." }, { status: 400 });
      }
      const scheduledAt = istToDate(body.date, body.time);
      if (scheduledAt.getTime() < Date.now() + 5 * 60 * 1000) {
        return NextResponse.json({ error: "Pick a time at least 5 minutes from now." }, { status: 400 });
      }
      const callToAction =
        typeof body.callToAction === "string" && (POST_CTA_TYPES as readonly string[]).includes(body.callToAction)
          ? body.callToAction
          : null;
      const actionUrl = callToAction && callToAction !== "CALL" ? validUrl(body.actionUrl) : null;
      const post = await prisma.googlePost.create({
        data: {
          locationId: location.id,
          topicType: "STANDARD",
          summary: summary.slice(0, MAX_POST_LENGTH),
          mediaUrl: validUrl(body.mediaUrl),
          callToAction: callToAction === "CALL" || actionUrl ? callToAction : null,
          actionUrl,
          status: "APPROVED",
          source: "MANUAL",
          scheduledAt,
        },
      });
      return NextResponse.json({ success: true, message: "Post scheduled.", postId: post.id });
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (err) {
    rethrowRedirect(err);
    console.error("POST /api/dashboard/google/auto-posts error:", err);
    return NextResponse.json({ error: "Could not complete that action." }, { status: 500 });
  }
}
