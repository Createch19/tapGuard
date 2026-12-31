
"use client";

import React from "react";
import Link from "next/link";
import { PageHeader } from "@/components/ui";
import {
  Check,
  CreditCard,
  ShieldCheck,
  Palette,
  BellRing,
  QrCode,
  Calendar,
  Layers,
  ArrowRight,
  Sparkles,
  MapPin,
} from "lucide-react";
import { formatDate } from "@/lib/format-date";
import { cardQuota } from "@/lib/plan-limits";

interface PlanConfigItem {
  id: string;
  plan: string;
  displayName: string;
  description?: string | null;
  price: number;
  yearlyPrice?: number | null;
  currency: string;
  billingCycle: string;
  maxCards: number;
  maxLocations?: number;
  maxCatalogItems?: number;
  bookingFormEnabled?: boolean;
  removePoweredBy?: boolean;
  smartGate: boolean;
  multiGateTemplates?: boolean;
  customBranding: boolean;
  webhookAlerts: boolean;
  keywordSuggestions?: boolean;
  googleHub?: boolean;
  teamAccess?: boolean;
  qrCodeTier: string;
  analyticsRetDays: number;
  prioritySupport: boolean;
}

interface SubscriptionClientProps {
  tenant: {
    name: string;
    plan: string;
    activeCards: number;
    maxCards: number;
  };
  subscription?: {
    status: string;
    billingCycle: string;
    pricePaid: number;
    currency: string;
    currentPeriodEnd?: string | null;
  } | null;
  planConfigs: PlanConfigItem[];
}

export default function SubscriptionClient({
  tenant,
  subscription,
  planConfigs,
}: SubscriptionClientProps) {
  // Locate the active plan configuration
  const activeConfig =
    planConfigs.find((pc) => pc.plan === tenant.plan) || {
      id: "default",
      plan: tenant.plan,
      displayName: `${tenant.plan} Plan`,
      description: "Active business plan and features entitlement",
      price: subscription?.pricePaid || 0,
      currency: subscription?.currency || "INR",
      billingCycle: subscription?.billingCycle || "MONTHLY",
      maxCards: tenant.maxCards,
      maxLocations: tenant.plan === "BUSINESS" ? 5 : tenant.plan === "GROWTH" ? 3 : 1,
      maxCatalogItems: tenant.plan === "LITE" ? 10 : tenant.plan === "STARTER" ? 25 : -1,
      bookingFormEnabled: tenant.plan === "GROWTH" || tenant.plan === "BUSINESS" || tenant.plan === "ENTERPRISE",
      removePoweredBy: tenant.plan === "GROWTH" || tenant.plan === "BUSINESS" || tenant.plan === "ENTERPRISE",
      smartGate: tenant.plan !== "LITE",
      multiGateTemplates: tenant.plan !== "LITE",
      customBranding: true,
      webhookAlerts: tenant.plan === "GROWTH" || tenant.plan === "BUSINESS" || tenant.plan === "ENTERPRISE",
      keywordSuggestions: tenant.plan === "GROWTH" || tenant.plan === "BUSINESS" || tenant.plan === "ENTERPRISE",
      googleHub: tenant.plan !== "LITE",
      teamAccess: tenant.plan === "BUSINESS" || tenant.plan === "ENTERPRISE",
      qrCodeTier: tenant.plan === "BUSINESS" || tenant.plan === "ENTERPRISE" ? "White-label" : "Branded",
      analyticsRetDays: tenant.plan === "ENTERPRISE" ? 3650 : tenant.plan === "BUSINESS" || tenant.plan === "GROWTH" ? 365 : tenant.plan === "STARTER" ? 90 : 30,
      prioritySupport: tenant.plan === "BUSINESS" || tenant.plan === "ENTERPRISE",
    };

  // tenant.maxCards is the enforced limit; plan-config copy can drift, so
  // every number on this page derives from it via cardQuota().
  const quota = cardQuota(tenant.activeCards, tenant.maxCards);
  const remainingSlots = quota.remainingSlots;
  const billingCycle = subscription?.billingCycle || activeConfig.billingCycle;
  const displayPrice =
    subscription && subscription.pricePaid > 0 ? subscription.pricePaid : activeConfig.price;

  return (
    <div className="space-y-6 max-w-5xl">
      <PageHeader
        title="Subscription"
        description="Your plan, card allowance and what's included."
      />

      <p className="text-xs text-ink-muted">
        To upgrade, downgrade or update billing, email{" "}
        <a href="mailto:support@creaitechnology.com" className="font-semibold text-teal-700 underline">
          support@creaitechnology.com
        </a>{" "}
        — self-service billing is not available in the dashboard yet.
      </p>

      {/* Primary Plan Card */}
      <div className="bg-surface rounded-card border border-line shadow-card overflow-hidden">
        {/* Tier Summary Header */}
        <div className="p-6 sm:p-8 border-b border-line">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <div className="space-y-2">
              <div className="flex items-center gap-2.5">
                <span className="text-xs font-medium text-ink-muted">
                  Current plan
                </span>
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium bg-success-soft text-success">
                  <span className="w-1.5 h-1.5 rounded-full bg-success" />
                  {subscription?.status || "ACTIVE"}
                </span>
              </div>

              <h2 className="text-2xl font-semibold tracking-tight text-ink">
                {activeConfig.displayName}
              </h2>

              <p className="text-sm text-ink-muted max-w-xl">
                {activeConfig.description ||
                  "Google reviews, tap cards and your mini website in one place."}
              </p>
              {activeConfig.maxCards !== tenant.maxCards && (
                <p className="text-xs text-ink-muted">
                  Your enforced card allowance is {tenant.maxCards} cards, shown below.
                </p>
              )}
            </div>

            {/* Price Badge */}
            <div className="bg-surface-muted p-4 rounded-control text-right sm:text-left min-w-[180px]">
              <span className="text-xs text-ink-muted block">
                Price
              </span>
              <div className="text-2xl font-semibold text-ink mt-0.5">
                {displayPrice === 0 ? (
                  "Custom"
                ) : (
                  <>
                    ₹{displayPrice}
                    <span className="text-xs font-normal text-ink-muted ml-1">
                      {billingCycle === "LIFETIME"
                        ? "(one-time)"
                        : `/${billingCycle.toLowerCase()}`}
                    </span>
                  </>
                )}
              </div>
              <span className="text-xs text-ink-muted mt-1 block">
                {billingCycle === "LIFETIME"
                  ? "Lifetime license"
                  : subscription?.currentPeriodEnd
                  ? `Renews ${formatDate(subscription.currentPeriodEnd)}`
                  : "Active billing period"}
              </span>
            </div>
          </div>
        </div>

        {/* Quota & Utilization Bar */}
        <div className="p-6 sm:p-8 border-b border-line bg-surface-muted/60">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-3">
            <div>
              <h3 className="text-sm font-semibold text-ink">
                Cards in use
              </h3>
              <p className="text-xs text-ink-muted">
                Active NFC cards and QR codes assigned to your business location
              </p>
            </div>
            <div className="text-right">
              <span className="text-xs text-ink-muted">Utilization: </span>
              <strong className="text-sm font-semibold text-ink">
                {tenant.activeCards} / {tenant.maxCards} Cards
              </strong>{" "}
              <span className={`text-xs font-semibold ${quota.isOverLimit ? "text-rose-600" : "text-teal-700"}`}>
                ({quota.usagePercent}%{quota.isOverLimit ? " — over limit" : ""})
              </span>
            </div>
          </div>

          <div className="w-full bg-slate-200 h-2.5 rounded-full overflow-hidden mb-2">
            <div
              className={`${quota.isOverLimit ? "bg-rose-500" : "bg-teal-600"} h-full rounded-full transition-all duration-500`}
              style={{ width: `${quota.barPercent}%` }}
            />
          </div>

          <div className="flex items-center justify-between text-xs text-ink-muted">
            <span>
              {quota.isOverLimit
                ? `Over limit by ${quota.activeCards - quota.maxCards} card(s) — deactivate a card or upgrade to activate more.`
                : remainingSlots === 0
                ? "No activation slots left — upgrade to activate more cards."
                : `${remainingSlots} activation slots available`}
            </span>
            <Link
              href="/dashboard/cards"
              className="text-teal-700 hover:text-teal-800 font-semibold inline-flex items-center gap-1"
            >
              <span>Manage cards</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>

        {/* Plan Capabilities & Features Included */}
        <div className="p-6 sm:p-8 space-y-4">
          <h3 className="text-sm font-semibold text-ink">
            Included Plan Features & Entitlements
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="flex items-start gap-3 p-4 rounded-card bg-surface-muted border border-line">
              <div className="w-9 h-9 rounded-control bg-teal-50 text-teal-700 border border-teal-200/60 flex items-center justify-center shrink-0">
                <CreditCard className="w-4 h-4" />
              </div>
              <div>
                <strong className="text-xs font-semibold text-ink block">
                  Card allowance
                </strong>
                <p className="text-xs text-ink-muted mt-0.5">
                  Up to <strong>{tenant.maxCards > 1000 ? "Unlimited" : tenant.maxCards}</strong> pre-printed NFC review cards, stands, and table pucks.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3 p-4 rounded-card bg-surface-muted border border-line">
              <div className="w-9 h-9 rounded-control bg-teal-50 text-teal-700 border border-teal-200/60 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div>
                <strong className="text-xs font-semibold text-ink block">
                  Private feedback
                </strong>
                <p className="text-xs text-ink-muted mt-0.5">
                  Customers can send you feedback privately from your tap page, so you can follow up.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3 p-4 rounded-card bg-surface-muted border border-line">
              <div className="w-9 h-9 rounded-control bg-teal-50 text-teal-700 border border-teal-200/60 flex items-center justify-center shrink-0">
                <Layers className="w-4 h-4" />
              </div>
              <div>
                <strong className="text-xs font-semibold text-ink block">
                  Tap page options
                </strong>
                <p className="text-xs text-ink-muted mt-0.5">
                  {activeConfig.multiGateTemplates
                    ? "All tap page options: Google Review, Social Links, Swiggy & Zomato delivery and Online Menu."
                    : "Google Review page. Upgrade for Social Links, Swiggy/Zomato delivery and Online Menu."}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3 p-4 rounded-card bg-surface-muted border border-line">
              <div className="w-9 h-9 rounded-control bg-teal-50 text-teal-700 border border-teal-200/60 flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4" />
              </div>
              <div>
                <strong className="text-xs font-semibold text-ink block">
                  Smart Keyword SEO Reviews (English, Tanglish & Regional)
                </strong>
                <p className="text-xs text-ink-muted mt-0.5">
                  {activeConfig.keywordSuggestions
                    ? "Full access to smart keyword review generation. Generates authentic, non-repeating reviews with 1-click copy for 4-5★ ratings."
                    : "Standard rating without review templates. (Upgrade to Pro for Smart Keyword SEO Reviews in English, Tanglish & native languages)."}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3 p-4 rounded-card bg-surface-muted border border-line">
              <div className="w-9 h-9 rounded-control bg-teal-50 text-teal-700 border border-teal-200/60 flex items-center justify-center shrink-0">
                <MapPin className="w-4 h-4" />
              </div>
              <div>
                <strong className="text-xs font-semibold text-ink block">
                  Google Profile & AI replies
                </strong>
                <p className="text-xs text-ink-muted mt-0.5">
                  {activeConfig.googleHub
                    ? "Full access to Google Business Profile management, Gemini AI review replies, Maps Q&A grounding, live menu sync, and search analytics."
                    : "Standard Google Review redirect only. (Upgrade to Pro for full Google Business Profile management & Gemini AI auto-replies)."}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3 p-4 rounded-card bg-surface-muted border border-line">
              <div className="w-9 h-9 rounded-control bg-teal-50 text-teal-700 border border-teal-200/60 flex items-center justify-center shrink-0">
                <Palette className="w-4 h-4" />
              </div>
              <div>
                <strong className="text-xs font-semibold text-ink block">
                  Custom Branding & Theming
                </strong>
                <p className="text-xs text-ink-muted mt-0.5">
                  {activeConfig.customBranding
                    ? "Full control over custom primary brand colors, greeting titles, and themes."
                    : "Standard TapGenie themed rating flow."}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3 p-4 rounded-card bg-surface-muted border border-line">
              <div className="w-9 h-9 rounded-control bg-teal-50 text-teal-700 border border-teal-200/60 flex items-center justify-center shrink-0">
                <BellRing className="w-4 h-4" />
              </div>
              <div>
                <strong className="text-xs font-semibold text-ink block">
                  Urgent Feedback & Webhook Alerts
                </strong>
                <p className="text-xs text-ink-muted mt-0.5">
                  {activeConfig.webhookAlerts
                    ? "Real-time email and webhook alerts dispatched when a customer submits negative feedback."
                    : "Standard in-app feedback resolution inbox."}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3 p-4 rounded-card bg-surface-muted border border-line">
              <div className="w-9 h-9 rounded-control bg-teal-50 text-teal-700 border border-teal-200/60 flex items-center justify-center shrink-0">
                <QrCode className="w-4 h-4" />
              </div>
              <div>
                <strong className="text-xs font-semibold text-ink block">
                  Thematic Vector QR Generator (SVG & PNG)
                </strong>
                <p className="text-xs text-ink-muted mt-0.5">
                  Full access to industry vector templates (Dentist, Salon, Café, Gym, Boutique) with custom SVG centerpieces, custom brand gradients, and high-resolution print downloads.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3 p-4 rounded-card bg-surface-muted border border-line">
              <div className="w-9 h-9 rounded-control bg-teal-50 text-teal-700 border border-teal-200/60 flex items-center justify-center shrink-0">
                <Calendar className="w-4 h-4" />
              </div>
              <div>
                <strong className="text-xs font-semibold text-ink block">
                  Analytics Retention
                </strong>
                <p className="text-xs text-ink-muted mt-0.5">
                  <strong>{activeConfig.analyticsRetDays} days</strong> of device OS, tap timeline, and outcome history stored.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
