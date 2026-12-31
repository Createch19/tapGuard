import { headers } from "next/headers";
import { requireTenantUser } from "@/lib/auth-utils";
import { prisma } from "@/lib/prisma";
import CardsClient from "./CardsClient";
import { BusinessProfileData } from "@/lib/business-profile";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Cards & NFC — TapGenie" };

export const dynamic = "force-dynamic";

export default async function CardsPage() {
  const { user, tenantId } = await requireTenantUser();

  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    include: {
      cards: {
        include: {
          tapEvents: true,
        },
        orderBy: { createdAt: "desc" },
      },
      subscription: true,
    },
  });

  if (!tenant) return null;

  const headerList = await headers();
  const host = headerList.get("host") || "localhost:3000";
  const protocol = process.env.NODE_ENV === "production" ? "https" : "http";
  const baseUrl = `${protocol}://${host}`;

  const formattedCards = tenant.cards.map((c) => ({
    id: c.id,
    shortCode: c.shortCode,
    urlSlug: c.urlSlug,
    label: c.label,
    status: c.status,
    activatedAt: c.activatedAt?.toISOString() || null,
    tapCount: c.tapEvents.length,
    overrideGate: Boolean(c.overrideGate),
    gateTemplate: c.gateTemplate,
    customRedirectUrl: c.customRedirectUrl,
    customRedirectTitle: c.customRedirectTitle,
    customRedirectDirect: c.customRedirectDirect,
    googleReviewUrl: c.googleReviewUrl,
    smartGateEnabled: c.smartGateEnabled,
    zomatoUrl: c.zomatoUrl,
    swiggyUrl: c.swiggyUrl,
    instagramUrl: c.instagramUrl,
    facebookUrl: c.facebookUrl,
    youtubeUrl: c.youtubeUrl,
    deliveryOfferText: c.deliveryOfferText,
    deliveryPhone: c.deliveryPhone,
    greetingTitle: c.greetingTitle,
    greetingSubtitle: c.greetingSubtitle,
    businessProfile: (c.businessProfile as unknown as BusinessProfileData) || null,
  }));

  const rawPlan = String(
    tenant.subscription?.plan || tenant.plan || "STARTER"
  ).toUpperCase();

  return (
    <CardsClient
      cards={formattedCards}
      tenantName={tenant.name}
      tenantPlan={rawPlan}
      baseUrl={baseUrl}
      maxCards={tenant.maxCards}
      tenantDefaults={{
        gateTemplate: tenant.gateTemplate,
        googleReviewUrl: tenant.googleReviewUrl,
        zomatoUrl: tenant.zomatoUrl,
        swiggyUrl: tenant.swiggyUrl,
        instagramUrl: tenant.instagramUrl,
        facebookUrl: tenant.facebookUrl,
        youtubeUrl: tenant.youtubeUrl,
        deliveryOfferText: tenant.deliveryOfferText,
        deliveryPhone: tenant.deliveryPhone,
        customRedirectUrl: tenant.customRedirectUrl,
        customRedirectTitle: tenant.customRedirectTitle,
        customRedirectDirect: tenant.customRedirectDirect,
        greetingTitle: tenant.greetingTitle,
        greetingSubtitle: tenant.greetingSubtitle,
        smartGateEnabled: tenant.smartGateEnabled,
        businessProfile: (tenant.businessProfile as unknown as BusinessProfileData) || null,
      }}
    />
  );
}
