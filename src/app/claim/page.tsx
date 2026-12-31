import type { Metadata } from "next";
import { getCurrentUser } from "@/lib/auth-utils";
import { prisma } from "@/lib/prisma";
import ClaimClient from "./ClaimClient";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Activate your card — TapGenie" };

export default async function ClaimPage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string; plan?: string; billing?: string }>;
}) {
  const { code, plan, billing } = await searchParams;
  const user = await getCurrentUser();

  let tenant = null;
  let activeCardCount = 0;
  let adminTenants: Array<{
    id: string;
    name: string;
    maxCards: number;
    activeCardCount: number;
  }> = [];

  if (user?.role === "SUPER_ADMIN") {
    const rawTenants = await prisma.tenant.findMany({
      where: { isActive: true },
      include: {
        cards: { where: { status: "ACTIVE" } },
      },
      orderBy: { name: "asc" },
    });

    adminTenants = rawTenants.map((t) => ({
      id: t.id,
      name: t.name,
      maxCards: t.maxCards,
      activeCardCount: t.cards.length,
    }));
  }

  // Always resolve the signed-in user's own business too, so Claim can
  // default to it (including for super admins who also own a business)
  // instead of defaulting to an arbitrary tenant.
  if (user?.tenantId) {
    tenant = await prisma.tenant.findUnique({
      where: { id: user.tenantId },
      include: {
        cards: { where: { status: "ACTIVE" } },
      },
    });
    if (tenant) {
      activeCardCount = tenant.cards.length;
    }
  }

  return (
    <ClaimClient
      initialCode={code || ""}
      user={user}
      adminTenants={adminTenants}
      selectedPlan={plan || ""}
      selectedBilling={billing || ""}
      tenant={
        tenant
          ? {
              id: tenant.id,
              name: tenant.name,
              maxCards: tenant.maxCards,
              activeCardCount,
            }
          : null
      }
    />
  );
}
