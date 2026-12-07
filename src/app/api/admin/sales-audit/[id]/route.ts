import { NextRequest, NextResponse } from "next/server";
import { requireSuperAdmin } from "@/lib/auth-utils";
import { prisma } from "@/lib/prisma";
import { isOldScoring } from "@/lib/sales-audit";

/** One saved audit report (no Google calls). */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireSuperAdmin();
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const audit = await prisma.salesAudit.findUnique({ where: { id } });
  if (!audit) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({
    id: audit.id,
    report: audit.resultJson,
    keywords: audit.keywords,
    createdByName: audit.createdByName,
    oldScoring: isOldScoring(audit.resultJson),
  });
}
