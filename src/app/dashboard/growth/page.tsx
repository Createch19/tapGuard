import { requireTenantUser } from "@/lib/auth-utils";
import { prisma } from "@/lib/prisma";
import { istDateKey } from "@/lib/auto-posts";
import GrowthClient from "./GrowthClient";

export const dynamic = "force-dynamic";

export default async function GrowthPage() {
  const { tenantId } = await requireTenantUser();
  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { name: true } });
  return <GrowthClient tenantName={tenant?.name || "Your business"} currentMonth={istDateKey(new Date()).slice(0, 7)} />;
}
