import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { formatDate, formatNumber } from "@/lib/format-date";

export const dynamic = "force-dynamic";
import {
  Building2,
  CreditCard,
  SlidersHorizontal,
  PackagePlus,
  ArrowUpRight,
  TrendingUp,
  ShieldCheck,
} from "lucide-react";

export default async function AdminOverviewPage() {
  const totalTenants = await prisma.tenant.count();
  const activeTenants = await prisma.tenant.count({ where: { isActive: true } });
  const activeCards = await prisma.card.count({ where: { status: "ACTIVE" } });
  const unassignedCards = await prisma.card.count({
    where: { status: "UNASSIGNED" },
  });

  const totalTaps = await prisma.tapEvent.count();
  const totalFeedbackIntercepted = await prisma.privateFeedback.count();

  // Calculate MRR from active monthly subscriptions
  const activeMonthlySubs = await prisma.subscription.findMany({
    where: { status: "ACTIVE", billingCycle: "MONTHLY" },
  });
  const mrr = activeMonthlySubs.reduce(
    (acc, sub) => acc + Number(sub.pricePaid),
    0
  );

  // Calculate Lifetime Revenue
  const lifetimeSubs = await prisma.subscription.findMany({
    where: { status: "ACTIVE", billingCycle: "LIFETIME" },
  });
  const lifetimeRev = lifetimeSubs.reduce(
    (acc, sub) => acc + Number(sub.pricePaid),
    0
  );

  // Recent 6 tenants
  const recentTenants = await prisma.tenant.findMany({
    include: {
      cards: true,
      subscription: true,
    },
    orderBy: { createdAt: "desc" },
    take: 6,
  });

  // Recent 6 audit logs
  const recentLogs = await prisma.auditLog.findMany({
    orderBy: { createdAt: "desc" },
    take: 6,
  });

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 ">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-primary-soft text-primary">
              Super admin
            </span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">
            Overview
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            Tenants, subscriptions and card stock across the platform.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Link
            href="/admin/plan-config"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-surface hover:bg-surface-muted text-ink border border-line rounded-control text-xs font-semibold transition-all shadow-card"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-teal-600" />
            <span>Edit Plan Prices</span>
          </Link>

          <Link
            href="/admin/inventory/generate"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-primary hover:bg-primary-hover text-white rounded-control text-xs font-semibold transition-all shadow-card"
          >
            <PackagePlus className="w-3.5 h-3.5 text-teal-400" />
            <span>Generate NFC Batch</span>
          </Link>
        </div>
      </div>

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Tenants */}
        <div className="bg-surface p-5 rounded-card border border-line shadow-card">
          <div className="flex items-center justify-between text-ink-subtle mb-3">
            <span className="text-xs font-semibold text-ink-muted">
              Active Tenants
            </span>
            <div className="w-8 h-8 rounded-control bg-teal-50 text-teal-600 flex items-center justify-center">
              <Building2 className="w-4 h-4" />
            </div>
          </div>
          <div className="text-3xl font-semibold text-ink mb-1">
            {activeTenants}
            <span className="text-xs text-ink-subtle font-normal ml-1.5">
              / {totalTenants} total
            </span>
          </div>
          <div className="text-xs text-teal-600 font-semibold">
            B2B accounts live
          </div>
        </div>

        {/* Platform MRR */}
        <div className="bg-surface p-5 rounded-card border border-line shadow-card">
          <div className="flex items-center justify-between text-ink-subtle mb-3">
            <span className="text-xs font-semibold text-ink-muted">
              Platform MRR
            </span>
            <div className="w-8 h-8 rounded-control bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div className="text-3xl font-semibold text-ink mb-1">
            ₹{formatNumber(mrr)}
          </div>
          <div className="text-xs text-ink-muted">
            + ₹{formatNumber(lifetimeRev)} lifetime collections
          </div>
        </div>

        {/* Total Cards & Inventory */}
        <div className="bg-surface p-5 rounded-card border border-line shadow-card">
          <div className="flex items-center justify-between text-ink-subtle mb-3">
            <span className="text-xs font-semibold text-ink-muted">
              Card Fleet
            </span>
            <div className="w-8 h-8 rounded-control bg-sky-50 text-sky-600 flex items-center justify-center">
              <CreditCard className="w-4 h-4" />
            </div>
          </div>
          <div className="text-3xl font-semibold text-ink mb-1">
            {activeCards}
            <span className="text-xs text-ink-subtle font-normal ml-1.5">
              Active
            </span>
          </div>
          <div className="text-xs text-ink-muted">
            {unassignedCards} ghost links in stock
          </div>
        </div>

        {/* Platform Total Taps */}
        <div className="bg-surface p-5 rounded-card border border-line shadow-card">
          <div className="flex items-center justify-between text-ink-subtle mb-3">
            <span className="text-xs font-semibold text-ink-muted">
              Total Tap Traffic
            </span>
            <div className="w-8 h-8 rounded-control bg-amber-50 text-amber-600 flex items-center justify-center">
              <ShieldCheck className="w-4 h-4" />
            </div>
          </div>
          <div className="text-3xl font-semibold text-ink mb-1">
            {totalTaps}
          </div>
          <div className="text-xs text-emerald-600 font-semibold">
            {totalFeedbackIntercepted} private feedback messages
          </div>
        </div>
      </div>

      {/* Grid: Tenants List (2 cols) & Audit Log (1 col) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Tenants List */}
        <div className="lg:col-span-2 bg-surface p-6 rounded-card border border-line shadow-card">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-ink">
              Tenant Accounts
            </h3>
            <Link
              href="/admin/tenants"
              className="text-xs font-semibold text-teal-600 hover:text-teal-700 flex items-center gap-1"
            >
              <span>View All Tenants</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="divide-y divide-line">
            {recentTenants.map((t) => (
              <div
                key={t.id}
                className="py-3 flex items-center justify-between text-xs"
              >
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-control bg-teal-50 border border-teal-100 text-teal-700 font-semibold text-xs flex items-center justify-center">
                    {t.name.slice(0, 1)}
                  </div>
                  <div>
                    <div className="font-semibold text-ink">{t.name}</div>
                    <div className="text-xs text-ink-subtle font-mono">
                      /{t.slug} • {t.cards.length} cards
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <span className="px-2 py-0.5 rounded-md font-semibold text-xs bg-surface-muted text-ink">
                    {t.plan}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                      t.isActive
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-rose-50 text-rose-700"
                    }`}
                  >
                    {t.isActive ? "Active" : "Suspended"}
                  </span>
                  <Link
                    href={`/admin/tenants/${t.id}`}
                    className="p-1 text-ink-subtle hover:text-ink"
                  >
                    <ArrowUpRight className="w-4 h-4" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Audit Log Feed */}
        <div className="bg-surface p-6 rounded-card border border-line shadow-card">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-ink">
              Recent Admin Events
            </h3>
            <Link
              href="/admin/audit-logs"
              className="text-xs text-ink-subtle hover:text-ink-muted"
            >
              All Logs
            </Link>
          </div>

          <div className="space-y-3">
            {recentLogs.map((log) => (
              <div
                key={log.id}
                className="p-3 bg-surface-muted rounded-card border border-line text-xs"
              >
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-semibold text-ink">
                    {log.action.replace(/_/g, " ")}
                  </span>
                  <span className="text-ink-subtle">
                    {formatDate(log.createdAt)}
                  </span>
                </div>
                <div className="text-xs text-ink-muted truncate">
                  By {log.actorEmail}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
