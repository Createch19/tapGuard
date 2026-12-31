import { headers } from "next/headers";
import { requireTenantUser } from "@/lib/auth-utils";
import { prisma } from "@/lib/prisma";
import QrStudioClient from "./QrStudioClient";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "QR Studio — TapGenie" };

export const dynamic = "force-dynamic";

export default async function QrStudioPage() {
  const { user, tenantId } = await requireTenantUser();

  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    include: {
      cards: {
        where: { status: "ACTIVE" },
        orderBy: { createdAt: "desc" },
      },
      branding: true,
      subscription: true,
    },
  });

  if (!tenant) return null;

  const headerList = await headers();
  const host = headerList.get("host") || "localhost:3000";
  const protocol = process.env.NODE_ENV === "production" ? "https" : "http";
  const baseUrl = `${protocol}://${host}`;

  const cards = tenant.cards.map((c) => ({
    id: c.id,
    shortCode: c.shortCode,
    urlSlug: c.urlSlug,
    label: c.label,
    fullUrl: `${baseUrl}/tap/${c.urlSlug}`,
  }));

  // Fallback direct gate URL if no cards claimed yet
  const defaultUrl = cards[0]?.fullUrl || `${baseUrl}/rate/${tenant.slug}`;

  const rawPlan = String(
    tenant.subscription?.plan || tenant.plan || "STARTER"
  ).toUpperCase();

  return (
    <QrStudioClient
      tenantName={tenant.name}
      tenantPlan={rawPlan}
      businessType={tenant.businessType}
      cards={cards}
      defaultUrl={defaultUrl}
    />
  );
}
