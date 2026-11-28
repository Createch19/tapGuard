import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { generateReviewDraft } from "@/lib/review-draft";
import { getReviewAspects, MAX_PICKED_ASPECTS } from "@/lib/review-aspects";

export const dynamic = "force-dynamic";

// Public endpoint (customers are not logged in), so limit how often it can call Gemini.
// In-memory limits reset on restart, which is fine for a single app instance.
const IP_WINDOW_MS = 10 * 60 * 1000;
const IP_MAX_REQUESTS = 10;
const TENANT_DAILY_MAX = 500;

const ipHits = new Map<string, number[]>();
const tenantDaily = new Map<string, { day: string; count: number }>();

function allowIp(ip: string): boolean {
  const now = Date.now();
  const recent = (ipHits.get(ip) || []).filter((t) => now - t < IP_WINDOW_MS);
  if (recent.length >= IP_MAX_REQUESTS) {
    ipHits.set(ip, recent);
    return false;
  }
  recent.push(now);
  ipHits.set(ip, recent);
  if (ipHits.size > 5000) {
    // Drop the oldest entries so the map cannot grow without bound.
    for (const key of Array.from(ipHits.keys()).slice(0, 1000)) ipHits.delete(key);
  }
  return true;
}

function allowTenant(tenantId: string): boolean {
  const day = new Date().toISOString().slice(0, 10);
  const entry = tenantDaily.get(tenantId);
  if (!entry || entry.day !== day) {
    tenantDaily.set(tenantId, { day, count: 1 });
    return true;
  }
  if (entry.count >= TENANT_DAILY_MAX) return false;
  entry.count += 1;
  return true;
}

export async function POST(request: NextRequest) {
  try {
    const ip =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      request.headers.get("x-real-ip") ||
      "unknown";
    if (!allowIp(ip)) {
      return NextResponse.json(
        { error: "Too many drafts requested. Please write your review in your own words." },
        { status: 429 }
      );
    }

    const body = await request.json().catch(() => null);
    const slug = typeof body?.slug === "string" ? body.slug.trim() : "";
    const rating = Number(body?.rating);
    const language = typeof body?.language === "string" ? body.language.toUpperCase() : "EN";
    const note = typeof body?.note === "string" ? body.note.slice(0, 300) : "";
    const picked: string[] = Array.isArray(body?.aspects)
      ? body.aspects.filter((a: unknown): a is string => typeof a === "string")
      : [];

    if (!slug || !Number.isInteger(rating) || rating < 1 || rating > 5) {
      return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    }
    if (picked.length === 0 && !note.trim()) {
      return NextResponse.json({ error: "Pick at least one thing you liked." }, { status: 400 });
    }

    const card = await prisma.card.findFirst({
      where: { OR: [{ urlSlug: slug }, { shortCode: slug.toUpperCase() }] },
      include: {
        tenant: { include: { reviewKeywords: true, geminiConfig: true } },
      },
    });
    const tenant = card?.tenant;
    const rk = tenant?.reviewKeywords;
    if (!tenant || !rk || !rk.isEnabled) {
      return NextResponse.json({ error: "Review drafts are not available here." }, { status: 404 });
    }

    // Same plan rule as the review page.
    const planConfig = await prisma.planConfig.findUnique({ where: { plan: tenant.plan } });
    const planAllowsKeywords = planConfig
      ? planConfig.keywordSuggestions
      : tenant.plan === "GROWTH" || tenant.plan === "BUSINESS" || tenant.plan === "ENTERPRISE";
    if (!planAllowsKeywords) {
      return NextResponse.json({ error: "Review drafts are not available here." }, { status: 404 });
    }

    // Only accept options the tenant actually offers, so the prompt can't be filled with arbitrary text.
    const allowed = new Map(getReviewAspects(rk.keywords).map((a) => [a.toLowerCase(), a]));
    const aspects = Array.from(
      new Set(
        picked
          .map((p) => allowed.get(p.trim().toLowerCase()))
          .filter((a): a is string => Boolean(a))
      )
    ).slice(0, MAX_PICKED_ASPECTS);
    if (aspects.length === 0 && !note.trim()) {
      return NextResponse.json({ error: "Pick at least one thing you liked." }, { status: 400 });
    }

    const enabledLanguages = rk.enabledLanguages?.length ? rk.enabledLanguages : ["EN"];
    const draftLanguage = enabledLanguages.includes(language) ? language : rk.primaryLanguage || "EN";

    if (!allowTenant(tenant.id)) {
      return NextResponse.json(
        { error: "Drafts are busy right now. Please write your review in your own words." },
        { status: 429 }
      );
    }

    const result = await generateReviewDraft({
      businessName: tenant.name,
      businessType: tenant.businessType,
      businessDescription: rk.businessDescription,
      aspects,
      note,
      rating,
      language: draftLanguage,
      tone: rk.tone,
      apiKey: tenant.geminiConfig?.customApiKey || process.env.GEMINI_API_KEY,
      model: tenant.geminiConfig?.model,
    });

    return NextResponse.json({ success: true, draft: result.draft, source: result.source });
  } catch (error) {
    console.error("POST /api/review-draft error:", error);
    return NextResponse.json({ error: "Could not write a draft right now." }, { status: 500 });
  }
}
