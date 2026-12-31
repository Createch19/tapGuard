"use client";

import { cardQuota } from "@/lib/plan-limits";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  CreditCard,
  MessageSquareWarning,
  Palette,
  Settings,
  Sparkles,
  ShieldCheck,
  QrCode,
  Tag,
  MapPin,
  Star,
  TrendingUp,
} from "lucide-react";
import AppSidebar, { type NavGroup } from "@/components/layout/AppSidebar";

interface SidebarProps {
  tenant: {
    id: string;
    name: string;
    slug: string;
    plan: string;
    maxCards: number;
    activeCards: number;
  };
  user: {
    name?: string | null;
    email: string;
    role: string;
  };
  unresolvedFeedbackCount: number;
  unrepliedReviewsCount?: number;
}

function planLabel(plan: string) {
  return plan.charAt(0).toUpperCase() + plan.slice(1).toLowerCase();
}

export default function DashboardSidebar({
  tenant,
  user,
  unresolvedFeedbackCount,
  unrepliedReviewsCount = 0,
}: SidebarProps) {
  const pathname = usePathname();
  // Live count from the API; falls back to the server-rendered count until the first fetch returns.
  const [liveFeedbackCount, setLiveFeedbackCount] = useState<number | null>(null);
  const feedbackCount = liveFeedbackCount ?? unresolvedFeedbackCount;

  useEffect(() => {
    const fetchLatestCount = () => {
      fetch("/api/dashboard/feedback/count")
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data && typeof data.count === "number") setLiveFeedbackCount(data.count);
        })
        .catch(() => {});
    };
    fetchLatestCount();
    window.addEventListener("feedback-status-changed", fetchLatestCount);
    return () => window.removeEventListener("feedback-status-changed", fetchLatestCount);
  }, [pathname]);

  const groups: NavGroup[] = [
    {
      items: [{ name: "Overview", href: "/dashboard", icon: LayoutDashboard, exact: true }],
    },
    {
      label: "Google",
      items: [
        { name: "Reviews", href: "/dashboard/reviews", icon: Star, count: unrepliedReviewsCount },
        { name: "Google Profile", href: "/dashboard/google", icon: MapPin },
        { name: "Growth Report", href: "/dashboard/growth", icon: TrendingUp },
        { name: "Keywords", href: "/dashboard/keywords", icon: Tag },
      ],
    },
    {
      label: "Tap & QR",
      items: [
        { name: "Cards & NFC", href: "/dashboard/cards", icon: CreditCard },
        { name: "QR Studio", href: "/dashboard/qr-studio", icon: QrCode },
        { name: "Tap Page Design", href: "/dashboard/branding", icon: Palette },
      ],
    },
    {
      label: "Customers",
      items: [
        { name: "Private Feedback", href: "/dashboard/feedback", icon: MessageSquareWarning, count: feedbackCount },
      ],
    },
    {
      label: "Account",
      items: [
        { name: "Settings", href: "/dashboard/settings", icon: Settings },
        { name: "Subscription", href: "/dashboard/subscription", icon: Sparkles },
      ],
    },
  ];

  const quota = cardQuota(tenant.activeCards, tenant.maxCards);

  return (
    <AppSidebar
      brandTag="Business dashboard"
      mobileTitle={tenant.name}
      groups={groups}
      user={user}
      top={
        <div className="rounded-card border border-line bg-surface-muted/60 p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="truncate text-sm font-semibold text-ink" title={tenant.name}>
              {tenant.name}
            </p>
            <Link
              href="/dashboard/subscription"
              className="shrink-0 rounded-full bg-primary-soft px-2 py-0.5 text-xs font-medium text-primary hover:bg-primary/10"
            >
              {planLabel(tenant.plan)}
            </Link>
          </div>
          <div className="mt-2.5 flex items-center justify-between text-xs text-ink-muted">
            <span>Cards used</span>
            <span className="font-medium text-ink">
              {tenant.activeCards} of {tenant.maxCards}
              {quota.isOverLimit ? ` (${quota.usagePercent}% — over limit)` : ""}
            </span>
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-line">
            <div className={`h-full rounded-full transition-all ${quota.isOverLimit ? "bg-rose-500" : "bg-primary"}`} style={{ width: `${quota.barPercent}%` }} />
          </div>
        </div>
      }
      bottom={
        user.role === "SUPER_ADMIN" ? (
          <Link
            href="/admin"
            className="flex items-center justify-center gap-2 rounded-control border border-line px-3 py-2 text-sm font-medium text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"
          >
            <ShieldCheck className="size-4 text-primary" />
            Super Admin Panel
          </Link>
        ) : undefined
      }
    />
  );
}
