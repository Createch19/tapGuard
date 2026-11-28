import { NextRequest, NextResponse } from "next/server";
import { requireTenantUser } from "@/lib/auth-utils";
import { prisma } from "@/lib/prisma";
import { generateReviewDraft } from "@/lib/review-draft";
import { MAX_PICKED_ASPECTS } from "@/lib/review-aspects";

/**
 * Dashboard preview of the customer review draft, using the tenant's unsaved settings,
 * so the owner can see what customers will get before saving.
 */
export async function POST(request: NextRequest) {
  try {
    const { tenantId } = await requireTenantUser();
    const body = await request.json().catch(() => ({}));

    const tenant = await prisma.tenant.findUnique({
      where: { id: tenantId },
      include: { geminiConfig: true },
    });
    if (!tenant) {
      return NextResponse.json({ error: "Tenant not found" }, { status: 404 });
    }

    const aspects: string[] = Array.isArray(body.aspects)
      ? body.aspects
          .filter((a: unknown): a is string => typeof a === "string")
          .map((a: string) => a.trim().slice(0, 60))
          .filter(Boolean)
          .slice(0, MAX_PICKED_ASPECTS)
      : [];
    if (aspects.length === 0) {
      return NextResponse.json({ error: "Pick at least one option to preview a draft." }, { status: 400 });
    }

    const result = await generateReviewDraft({
      businessName: tenant.name,
      businessType: tenant.businessType,
      businessDescription: typeof body.businessDescription === "string" ? body.businessDescription : null,
      aspects,
      rating: 5,
      language: typeof body.language === "string" ? body.language : "EN",
      tone: typeof body.tone === "string" ? body.tone : "CASUAL",
      apiKey: tenant.geminiConfig?.customApiKey || process.env.GEMINI_API_KEY,
      model: tenant.geminiConfig?.model,
    });

    return NextResponse.json({ success: true, draft: result.draft, source: result.source });
  } catch (error) {
    console.error("POST /api/dashboard/keywords/draft-preview error:", error);
    return NextResponse.json({ error: "Could not write a preview draft." }, { status: 500 });
  }
}
