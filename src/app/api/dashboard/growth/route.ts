import { NextRequest, NextResponse } from "next/server";
import { requireTenantUser } from "@/lib/auth-utils";
import { getGrowthData } from "@/lib/growth";

export const dynamic = "force-dynamic";

/** Growth dashboard + monthly report. ?month=YYYY-MM picks the report month (defaults to this month). */
export async function GET(request: NextRequest) {
  try {
    const { tenantId } = await requireTenantUser();
    const data = await getGrowthData(tenantId, request.nextUrl.searchParams.get("month"));
    return NextResponse.json(data);
  } catch (err) {
    const e = err as { message?: string; digest?: string };
    if (e?.message === "NEXT_REDIRECT" || e?.digest?.startsWith?.("NEXT_REDIRECT")) throw err;
    console.error("GET /api/dashboard/growth error:", err);
    return NextResponse.json({ error: "Could not load the growth report." }, { status: 500 });
  }
}
