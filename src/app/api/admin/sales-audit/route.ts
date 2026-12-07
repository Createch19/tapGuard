import { NextRequest, NextResponse } from "next/server";
import { requireSuperAdmin, type AuthSessionUser } from "@/lib/auth-utils";
import { prisma } from "@/lib/prisma";
import { PlacesLimitError, PlacesNotConfiguredError, getPlacesUsage, searchBusinessesByName } from "@/lib/places";
import { SalesAuditLimitError, cleanAuditKeywords, isOldScoring, runSalesAudit, suggestKeywords } from "@/lib/sales-audit";

export const maxDuration = 60;

async function admin(): Promise<AuthSessionUser | null> {
  try {
    return await requireSuperAdmin();
  } catch {
    return null;
  }
}

function errorResponse(err: unknown) {
  if (err instanceof PlacesNotConfiguredError || err instanceof PlacesLimitError || err instanceof SalesAuditLimitError) {
    return NextResponse.json({ error: err.message }, { status: 429 });
  }
  console.error("Sales audit:", err);
  const msg = err instanceof Error && err.message.startsWith("Google Places:") ? err.message : "Something went wrong. Please try again.";
  return NextResponse.json({ error: msg }, { status: 500 });
}

/** Recent audits (no Google calls). */
export async function GET() {
  if (!(await admin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const [audits, usage] = await Promise.all([
    prisma.salesAudit.findMany({
      orderBy: { createdAt: "desc" },
      take: 20,
      select: { id: true, businessName: true, address: true, score: true, createdAt: true, createdByName: true, resultJson: true },
    }),
    getPlacesUsage(),
  ]);
  return NextResponse.json({
    audits: audits.map(({ resultJson, ...a }) => ({ ...a, oldScoring: isOldScoring(resultJson) })),
    usage,
  });
}

/** action "search": find businesses by name. action "run": run (or reuse) an audit. */
export async function POST(request: NextRequest) {
  const user = await admin();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: { action?: string; query?: unknown; placeId?: unknown; keywords?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  try {
    if (body.action === "search") {
      const query = typeof body.query === "string" ? body.query.replace(/\s+/g, " ").trim() : "";
      if (query.length < 3 || query.length > 120) {
        return NextResponse.json({ error: "Type the business name and city (3 to 120 characters)." }, { status: 400 });
      }
      const results = await searchBusinessesByName(query);
      return NextResponse.json({
        results: results.map((r) => ({ ...r, suggestedKeywords: suggestKeywords(r.category, r.address) })),
      });
    }

    if (body.action === "run") {
      const placeId = typeof body.placeId === "string" ? body.placeId : "";
      if (!/^[A-Za-z0-9_-]{10,300}$/.test(placeId)) {
        return NextResponse.json({ error: "Pick a business from the search results first." }, { status: 400 });
      }
      const keywords = cleanAuditKeywords(body.keywords);
      if (!keywords.length) return NextResponse.json({ error: "Add at least one search phrase." }, { status: 400 });
      const result = await runSalesAudit(placeId, keywords, { id: user.id, name: user.name });
      return NextResponse.json(result);
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (err) {
    return errorResponse(err);
  }
}
