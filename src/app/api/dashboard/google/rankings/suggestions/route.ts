import { NextResponse } from "next/server";
import { requireTenantUser } from "@/lib/auth-utils";
import { prisma } from "@/lib/prisma";
import { fetchSearchKeywordSuggestions } from "@/lib/rank-tracking";

export const dynamic = "force-dynamic";

/** Real search terms customers used to find the business on Google (free, from Business Profile). */
export async function GET() {
  try {
    const { tenantId } = await requireTenantUser();
    const loc = await prisma.googleLocation.findFirst({
      where: { tenantId },
      orderBy: [{ isPrimaryBranch: "desc" }, { createdAt: "asc" }],
    });
    if (!loc) return NextResponse.json({ suggestions: [] });
    const suggestions = await fetchSearchKeywordSuggestions(loc.id).catch((err) => {
      console.warn("Keyword suggestions failed:", err);
      return [];
    });
    return NextResponse.json({ suggestions });
  } catch (err) {
    const e = err as { message?: string; digest?: string };
    if (e?.message === "NEXT_REDIRECT" || e?.digest?.startsWith?.("NEXT_REDIRECT")) throw err;
    return NextResponse.json({ suggestions: [] });
  }
}
