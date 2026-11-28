/**
 * Automatic weekly and scheduled Google Posts.
 *
 * - generateWeekDrafts(): Gemini writes one post per chosen weekday for a week. Posts are saved as
 *   GENERATED (owner must approve) or APPROVED (goes out on its own), with a scheduled time.
 * - publishDuePosts(): sends APPROVED posts whose time has come to Google.
 * - runAutoPostCycle(): what the cron endpoint runs every 15 minutes.
 *
 * All times are India time (Asia/Kolkata, UTC+05:30, no daylight saving).
 */
import { prisma } from "@/lib/prisma";
import { DEFAULT_GEMINI_MODEL, normalizeGeminiModel } from "@/lib/gemini";
import {
  isGoogleReauthRequiredError,
  publishGoogleLocalPost,
  refreshGoogleAccessToken,
} from "@/lib/google-sync";

// ─── Constants ─────────────────────────────────────────────

export const WEEK_DAYS = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"] as const;
export type WeekDay = (typeof WEEK_DAYS)[number];

export const POST_TOPICS = ["PRODUCT", "OFFER", "TIP", "UPDATE", "FESTIVAL"] as const;
export type PostTopic = (typeof POST_TOPICS)[number];

export const POST_CTA_TYPES = ["LEARN_MORE", "CALL", "BOOK", "ORDER", "SHOP", "SIGN_UP"] as const;

/** Google rejects local posts longer than this. */
export const MAX_POST_LENGTH = 1500;
const MAX_PUBLISH_ATTEMPTS = 3;
const RETRY_DELAY_MS = 30 * 60 * 1000;
const STUCK_PUBLISHING_MS = 15 * 60 * 1000;

const IST_OFFSET_MS = 330 * 60 * 1000;

/**
 * Fixed-date occasions only. Festivals that follow the lunar calendar (Diwali, Holi, Eid…) move every
 * year, and a wrong date is worse than none, so owners add those through "extra instructions".
 */
const FIXED_OCCASIONS: Array<{ monthDay: string; name: string }> = [
  { monthDay: "01-01", name: "New Year" },
  { monthDay: "01-14", name: "Pongal / Makar Sankranti" },
  { monthDay: "01-26", name: "Republic Day" },
  { monthDay: "04-14", name: "Tamil New Year (Puthandu)" },
  { monthDay: "05-01", name: "May Day" },
  { monthDay: "08-15", name: "Independence Day" },
  { monthDay: "09-05", name: "Teachers' Day" },
  { monthDay: "10-02", name: "Gandhi Jayanti" },
  { monthDay: "11-14", name: "Children's Day" },
  { monthDay: "12-25", name: "Christmas" },
];

const TOPIC_GUIDE: Record<PostTopic, string> = {
  PRODUCT: "Highlight one product or service the business offers (choose from the list given, if any).",
  OFFER:
    "Invite people to visit or try the business. Do NOT invent discounts, prices or deals; only mention an offer if the owner's instructions give one.",
  TIP: "Share one short, genuinely useful tip related to this type of business, then connect it back to the business.",
  UPDATE: "A friendly general update: what the business is known for and why people come back.",
  FESTIVAL: "A warm greeting for the occasion, linked naturally to the business.",
};

// ─── India-time date helpers ───────────────────────────────

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/** YYYY-MM-DD of a moment, in India time. */
export function istDateKey(date: Date): string {
  const d = new Date(date.getTime() + IST_OFFSET_MS);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** HH:MM of a moment, in India time. */
export function istTimeKey(date: Date): string {
  const d = new Date(date.getTime() + IST_OFFSET_MS);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** Converts an India-time date and time into the real moment (UTC Date). */
export function istToDate(dateKey: string, timeKey: string): Date {
  const [y, m, d] = dateKey.split("-").map(Number);
  const [hh, mm] = timeKey.split(":").map(Number);
  return new Date(Date.UTC(y, m - 1, d, hh, mm) - IST_OFFSET_MS);
}

export function addDaysToKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** Monday (YYYY-MM-DD) of the India-time week that contains `date`. */
export function istWeekStart(date: Date): string {
  const d = new Date(date.getTime() + IST_OFFSET_MS);
  const mondayOffset = (d.getUTCDay() + 6) % 7;
  return addDaysToKey(istDateKey(date), -mondayOffset);
}

export function isValidDateKey(v: unknown): v is string {
  return typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
}

export function isValidTimeKey(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{2}:\d{2}$/.test(v)) return false;
  const [hh, mm] = v.split(":").map(Number);
  return hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59;
}

// ─── Plan rule ─────────────────────────────────────────────

/** Same rule as the Google Hub page: the plan's googleHub flag, or any plan except LITE. */
export async function tenantAllowsAutoPosts(tenant: { plan: string; isActive: boolean }): Promise<boolean> {
  if (!tenant.isActive) return false;
  const planConfig = await prisma.planConfig.findUnique({ where: { plan: tenant.plan as never } });
  return planConfig ? Boolean(planConfig.googleHub) : tenant.plan !== "LITE";
}

// ─── Text cleanup ──────────────────────────────────────────

/** Google often rejects posts containing phone numbers or links, so strip them. */
export function cleanPostText(text: string): string {
  return text
    .replace(/^```[a-z]*\s*/i, "")
    .replace(/```$/, "")
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/(?:\+?91[\s-]?)?(?:\d[\s-]?){9}\d/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim()
    .slice(0, MAX_POST_LENGTH);
}

// ─── Draft generation ──────────────────────────────────────

interface Slot {
  dateKey: string;
  scheduledAt: Date;
  topic: PostTopic;
  occasion?: string;
}

function planWeekSlots(
  weekStart: string,
  days: string[],
  timeKey: string,
  topics: string[],
  takenDates: Set<string>,
  now: Date
): Slot[] {
  const dayIndexes = WEEK_DAYS.map((d, i) => (days.includes(d) ? i : -1)).filter((i) => i >= 0);
  const wantedTopics = topics.filter((t): t is PostTopic => (POST_TOPICS as readonly string[]).includes(t));
  const rotation = wantedTopics.filter((t) => t !== "FESTIVAL");
  if (rotation.length === 0) rotation.push("PRODUCT", "UPDATE");

  // Different starting topic each week, so the same weekday doesn't always get the same kind of post.
  const weekNumber = Math.floor(Date.parse(`${weekStart}T00:00:00Z`) / (7 * 24 * 3600 * 1000));
  const slots: Slot[] = dayIndexes.map((dayIndex, i) => {
    const dateKey = addDaysToKey(weekStart, dayIndex);
    return {
      dateKey,
      scheduledAt: istToDate(dateKey, timeKey),
      topic: rotation[(weekNumber + i) % rotation.length],
    };
  });

  if (wantedTopics.includes("FESTIVAL")) {
    const weekEnd = addDaysToKey(weekStart, 6);
    for (const occ of FIXED_OCCASIONS) {
      const occDate = `${weekStart.slice(0, 4)}-${occ.monthDay}`;
      const occDateNextYear = `${weekEnd.slice(0, 4)}-${occ.monthDay}`;
      const date = [occDate, occDateNextYear].find((d) => d >= weekStart && d <= weekEnd);
      if (!date) continue;
      // Greet on the day or just before it, never after.
      const slot = [...slots].reverse().find((s) => s.dateKey <= date && !s.occasion);
      if (slot) {
        slot.topic = "FESTIVAL";
        slot.occasion = occ.name;
      }
    }
  }

  const earliest = now.getTime() + 10 * 60 * 1000;
  return slots.filter((s) => s.scheduledAt.getTime() > earliest && !takenDates.has(s.dateKey));
}

async function callGeminiForPosts(prompt: string, apiKey: string, tenantModel?: string | null): Promise<string[] | null> {
  const models = [normalizeGeminiModel(tenantModel), DEFAULT_GEMINI_MODEL, "gemini-3.5-flash-lite"].filter(
    (m, i, arr) => arr.indexOf(m) === i
  );
  for (const model of models) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            generationConfig: {
              temperature: 0.9,
              // Thinking models spend part of this budget before writing.
              maxOutputTokens: 8192,
              responseMimeType: "application/json",
            },
          }),
          signal: AbortSignal.timeout(45000),
        }
      );
      if (!res.ok) {
        console.warn(`Auto posts: Gemini (${model}) returned ${res.status}`);
        continue;
      }
      const data = await res.json();
      if (data?.candidates?.[0]?.finishReason === "MAX_TOKENS") {
        console.warn(`Auto posts: Gemini (${model}) output was cut off`);
        continue;
      }
      const parts: Array<{ text?: string }> = data?.candidates?.[0]?.content?.parts || [];
      const raw = parts.map((p) => p.text || "").join("").trim();
      const jsonText = raw.replace(/^```[a-z]*\s*/i, "").replace(/```$/, "");
      const parsed = JSON.parse(jsonText);
      const list: unknown[] = Array.isArray(parsed) ? parsed : parsed?.posts;
      if (!Array.isArray(list)) continue;
      return list.map((p) =>
        typeof p === "string" ? p : typeof (p as { text?: unknown })?.text === "string" ? (p as { text: string }).text : ""
      );
    } catch (err) {
      console.warn(`Auto posts: Gemini (${model}) request failed:`, err);
    }
  }
  return null;
}

export interface GenerateResult {
  created: number;
  skippedReason?: string;
}

/**
 * Writes drafts for one India-time week (only for days that are still in the future and have no post yet).
 */
export async function generateWeekDrafts(locationId: string, weekStart: string, now = new Date()): Promise<GenerateResult> {
  const setting = await prisma.googleAutoPostSetting.findUnique({ where: { locationId } });
  if (!setting) return { created: 0, skippedReason: "Auto posts are not set up for this location." };

  const location = await prisma.googleLocation.findUnique({
    where: { id: locationId },
    include: {
      menuSections: { include: { items: { where: { isAvailable: true }, take: 20 } } },
      mediaItems: {
        where: { isCustomerUser: false, flaggedForRemoval: false },
        orderBy: { createdAt: "desc" },
        take: 30,
      },
    },
  });
  if (!location) return { created: 0, skippedReason: "Location not found." };

  const tenant = await prisma.tenant.findUnique({
    where: { id: location.tenantId },
    include: { reviewKeywords: true, geminiConfig: true },
  });
  if (!tenant) return { created: 0, skippedReason: "Business not found." };
  if (!(await tenantAllowsAutoPosts(tenant))) {
    return { created: 0, skippedReason: "Your plan does not include Google posts." };
  }

  const apiKey = tenant.geminiConfig?.customApiKey || process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return { created: 0, skippedReason: "No Gemini API key is set, so posts can't be written." };
  }

  const weekEndExclusive = istToDate(addDaysToKey(weekStart, 7), "00:00");
  const weekStartDate = istToDate(weekStart, "00:00");
  const existing = await prisma.googlePost.findMany({
    where: {
      locationId,
      status: { not: "FAILED" },
      OR: [
        { scheduledAt: { gte: weekStartDate, lt: weekEndExclusive } },
        { scheduledAt: null, publishedAt: { gte: weekStartDate, lt: weekEndExclusive } },
      ],
    },
    select: { scheduledAt: true, publishedAt: true },
  });
  const takenDates = new Set(
    existing.map((p) => istDateKey((p.scheduledAt || p.publishedAt) as Date))
  );

  const slots = planWeekSlots(weekStart, setting.postDays, setting.postTime, setting.topics, takenDates, now);
  if (slots.length === 0) return { created: 0 };

  const recent = await prisma.googlePost.findMany({
    where: { locationId },
    orderBy: { createdAt: "desc" },
    take: 8,
    select: { summary: true, mediaUrl: true },
  });

  const products = location.menuSections.flatMap((s) => s.items.map((i) => i.name)).slice(0, 20);
  const keywords = (tenant.reviewKeywords?.keywords || []).slice(0, 12);
  const description =
    tenant.reviewKeywords?.businessDescription || location.description || "";
  const addr = (location.addressJson || {}) as Record<string, unknown>;
  const city = [addr.locality, addr.administrativeArea].filter((v) => typeof v === "string" && v).join(", ");

  const prompt = [
    `You write Google Business Profile posts for "${tenant.name}"${
      location.primaryCategory || tenant.businessType ? ` (${location.primaryCategory || tenant.businessType})` : ""
    }${city ? ` in ${city}` : ""}.`,
    description ? `About the business (from the owner): ${description.slice(0, 800)}` : "",
    products.length ? `Products / services they list: ${products.join("; ")}` : "",
    keywords.length ? `Things customers like about them: ${keywords.join("; ")}` : "",
    setting.extraInstructions ? `Owner's instructions for posts: ${setting.extraInstructions.slice(0, 600)}` : "",
    recent.length
      ? `Recent posts (do not repeat their ideas or wording):\n${recent.map((r) => `- ${r.summary.slice(0, 160)}`).join("\n")}`
      : "",
    "",
    `Write ${slots.length} separate posts, one for each slot below, in the same order:`,
    ...slots.map(
      (s, i) =>
        `${i + 1}. ${s.dateKey} — ${s.topic}${s.occasion ? ` (${s.occasion})` : ""}: ${TOPIC_GUIDE[s.topic]}`
    ),
    "",
    "Rules for every post:",
    "- 40 to 90 words, simple friendly English that local customers in India understand.",
    "- Only facts given above. Never invent prices, discounts, awards, staff names, timings or claims.",
    "- No phone numbers, no website links, no hashtags, at most one emoji.",
    "- End with a short natural invitation (e.g. visit us, drop by, call us today) — the button is added separately.",
    "- Each post must read differently from the others.",
    "",
    'Return JSON only, in this shape: {"posts": ["post 1 text", "post 2 text"]}',
  ]
    .filter((l) => l !== "")
    .join("\n");

  const texts = await callGeminiForPosts(prompt, apiKey, tenant.geminiConfig?.model);
  if (!texts) {
    return { created: 0, skippedReason: "Gemini could not write posts right now. Try again later." };
  }

  // Rotate through the owner's own photos, preferring ones not used recently.
  const recentMedia = new Set(recent.map((r) => r.mediaUrl).filter(Boolean));
  const photos = setting.useOwnPhotos
    ? location.mediaItems.map((m) => m.sourceUrl).filter((u) => u.startsWith("https://"))
    : [];
  const orderedPhotos = [...photos.filter((p) => !recentMedia.has(p)), ...photos.filter((p) => recentMedia.has(p))];

  const status = setting.requireApproval ? "GENERATED" : "APPROVED";
  let created = 0;
  for (let i = 0; i < slots.length; i++) {
    const text = cleanPostText(texts[i] || "");
    if (text.length < 30) continue;
    await prisma.googlePost.create({
      data: {
        locationId,
        topicType: "STANDARD",
        summary: text,
        callToAction: setting.callToAction && setting.actionUrl ? setting.callToAction : null,
        actionUrl: setting.callToAction && setting.actionUrl ? setting.actionUrl : null,
        mediaUrl: orderedPhotos.length ? orderedPhotos[i % orderedPhotos.length] : null,
        status,
        source: "AUTO",
        scheduledAt: slots[i].scheduledAt,
      },
    });
    created++;
  }
  return { created };
}

// ─── Publishing ────────────────────────────────────────────

export interface PublishOutcome {
  postId: string;
  ok: boolean;
  error?: string;
}

/**
 * Publishes one post now. The post must already be claimed (status PUBLISHING) by the caller.
 */
async function publishClaimedPost(postId: string): Promise<PublishOutcome> {
  const post = await prisma.googlePost.findUnique({
    where: { id: postId },
    include: { location: { include: { connection: true } } },
  });
  if (!post) return { postId, ok: false, error: "Post not found" };

  const connection = post.location.connection;
  const tenant = await prisma.tenant.findUnique({ where: { id: post.location.tenantId } });

  const fail = async (message: string, retry: boolean): Promise<PublishOutcome> => {
    const attempts = post.attempts + 1;
    const giveUp = !retry || attempts >= MAX_PUBLISH_ATTEMPTS;
    await prisma.googlePost.update({
      where: { id: postId },
      data: {
        attempts,
        errorMessage: message,
        status: giveUp ? "FAILED" : "APPROVED",
        scheduledAt: giveUp ? post.scheduledAt : new Date(Date.now() + RETRY_DELAY_MS),
      },
    });
    return { postId, ok: false, error: message };
  };

  if (!tenant || !(await tenantAllowsAutoPosts(tenant))) {
    return fail("Your plan does not include Google posts, so this post was not sent.", false);
  }
  if (!connection) {
    return fail("Google is not connected. Connect Google in Settings, then reschedule this post.", false);
  }

  // Sandbox connections (demo data) never talk to Google.
  if (connection.accessToken.startsWith("ya29.simulated")) {
    await prisma.googlePost.update({
      where: { id: postId },
      data: { status: "PUBLISHED", publishedAt: new Date(), errorMessage: null },
    });
    return { postId, ok: true };
  }

  let accessToken: string;
  try {
    accessToken = await refreshGoogleAccessToken(connection.id);
  } catch (err) {
    if (isGoogleReauthRequiredError(err)) {
      return fail("Google access has expired. Reconnect Google, then reschedule this post.", false);
    }
    return fail(`Could not get Google access: ${(err as Error).message}`, true);
  }

  const result = await publishGoogleLocalPost(
    connection.googleAccountId,
    post.location.googleLocationId,
    {
      summary: post.summary,
      topicType: post.topicType,
      callToAction: post.callToAction || undefined,
      actionUrl: post.actionUrl || undefined,
      mediaUrl: post.mediaUrl || undefined,
    },
    accessToken
  );

  if (!result.success) {
    // 4xx-style content problems won't fix themselves; network or server problems might.
    const msg = result.error || "Google did not accept the post";
    const looksPermanent = /invalid|not allowed|violat|policy|too long|permission|scope/i.test(msg);
    return fail(`Google did not accept the post: ${msg}`, !looksPermanent);
  }

  const googlePostId: string | null = result.data?.name || null;
  await prisma.googlePost.update({
    where: { id: postId },
    data: {
      status: "PUBLISHED",
      publishedAt: new Date(),
      googlePostId,
      searchUrl: typeof result.data?.searchUrl === "string" ? result.data.searchUrl : null,
      errorMessage: null,
      attempts: post.attempts + 1,
    },
  });
  return { postId, ok: true };
}

/** Claims a post for publishing so two cron runs never send the same post twice. */
async function claimPost(postId: string, fromStatuses: string[]): Promise<boolean> {
  const claimed = await prisma.googlePost.updateMany({
    where: { id: postId, status: { in: fromStatuses } },
    data: { status: "PUBLISHING" },
  });
  return claimed.count === 1;
}

/** "Publish now" from the dashboard. Works for drafts and approved posts. */
export async function publishPostNow(postId: string): Promise<PublishOutcome> {
  if (!(await claimPost(postId, ["GENERATED", "APPROVED", "FAILED", "DRAFT"]))) {
    return { postId, ok: false, error: "This post is already being published or is already live." };
  }
  await prisma.googlePost.update({ where: { id: postId }, data: { attempts: 0 } });
  return publishClaimedPost(postId);
}

export async function publishDuePosts(limit = 25, now = new Date()): Promise<PublishOutcome[]> {
  const due = await prisma.googlePost.findMany({
    where: { status: "APPROVED", scheduledAt: { lte: now } },
    orderBy: { scheduledAt: "asc" },
    take: limit,
    select: { id: true },
  });
  const outcomes: PublishOutcome[] = [];
  for (const { id } of due) {
    if (!(await claimPost(id, ["APPROVED"]))) continue;
    outcomes.push(await publishClaimedPost(id));
  }
  return outcomes;
}

// ─── Cron cycle ────────────────────────────────────────────

export interface AutoPostCycleResult {
  resetStuck: number;
  published: number;
  failed: number;
  generatedLocations: number;
  draftsCreated: number;
  errors: string[];
}

/**
 * Runs every ~15 minutes:
 * 1. puts back posts stuck in PUBLISHING (e.g. the server restarted mid-publish),
 * 2. publishes approved posts that are due,
 * 3. writes drafts for this week and next week for locations that have auto posts on.
 */
export async function runAutoPostCycle(options: { maxGenerations?: number } = {}): Promise<AutoPostCycleResult> {
  const now = new Date();
  const result: AutoPostCycleResult = {
    resetStuck: 0,
    published: 0,
    failed: 0,
    generatedLocations: 0,
    draftsCreated: 0,
    errors: [],
  };

  const stuck = await prisma.googlePost.updateMany({
    where: { status: "PUBLISHING", updatedAt: { lt: new Date(now.getTime() - STUCK_PUBLISHING_MS) } },
    data: { status: "APPROVED" },
  });
  result.resetStuck = stuck.count;

  for (const outcome of await publishDuePosts(25, now)) {
    if (outcome.ok) result.published++;
    else {
      result.failed++;
      if (outcome.error) result.errors.push(`post ${outcome.postId}: ${outcome.error}`);
    }
  }

  const thisWeek = istWeekStart(now);
  const nextWeek = addDaysToKey(thisWeek, 7);
  const settings = await prisma.googleAutoPostSetting.findMany({
    where: {
      enabled: true,
      OR: [{ lastGeneratedWeek: null }, { lastGeneratedWeek: { lt: nextWeek } }],
    },
    orderBy: { updatedAt: "asc" },
    take: options.maxGenerations ?? 10,
  });

  for (const s of settings) {
    const weeks = [thisWeek, nextWeek].filter((w) => !s.lastGeneratedWeek || w > s.lastGeneratedWeek);
    let lastError: string | null = null;
    let lastDone = s.lastGeneratedWeek;
    for (const week of weeks) {
      try {
        const r = await generateWeekDrafts(s.locationId, week, now);
        result.draftsCreated += r.created;
        if (r.skippedReason) {
          lastError = r.skippedReason;
          // Retry later only for temporary problems; for setup problems, wait for the owner.
          if (/try again/i.test(r.skippedReason)) break;
        }
        lastDone = week;
      } catch (err) {
        lastError = (err as Error).message;
        result.errors.push(`location ${s.locationId}: ${lastError}`);
        break;
      }
    }
    await prisma.googleAutoPostSetting.update({
      where: { id: s.id },
      data: { lastGeneratedWeek: lastDone, lastError },
    });
    result.generatedLocations++;
  }

  return result;
}
