import Link from "next/link";
import { requireTenantUser } from "@/lib/auth-utils";
import { prisma } from "@/lib/prisma";
import { formatDate, formatTime } from "@/lib/format-date";
import { cardQuota } from "@/lib/plan-limits";

export const dynamic = "force-dynamic";
import {
  CreditCard,
  MessageSquareWarning,
  Smartphone,
  Laptop,
  Star,
  ExternalLink,
  MessageSquare,
  CheckCircle2,
  ArrowRight,
  Activity,
} from "lucide-react";
import { Badge, Button, Card, CardHeader, CardBody, EmptyState, Notice, PageHeader, StatCard } from "@/components/ui";

export default async function DashboardOverviewPage() {
  const { tenantId } = await requireTenantUser();

  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    include: {
      cards: true,
      branding: true,
    },
  });

  if (!tenant) return null;

  // Aggregate stats
  const totalTaps = await prisma.tapEvent.count({
    where: { tenantId },
  });

  const redirectedTaps = await prisma.tapEvent.count({
    where: {
      tenantId,
      outcome: { in: ["REDIRECTED", "DIRECT_REDIRECT", "REVIEW_COPIED"] },
    },
  });

  const feedbackCaptured = await prisma.privateFeedback.count({
    where: { tenantId },
  });

  const activeCards = tenant.cards.filter((c) => c.status === "ACTIVE").length;
  const quota = cardQuota(activeCards, tenant.maxCards);

  const conversionRate =
    totalTaps > 0 ? Math.round((redirectedTaps / totalTaps) * 100) : 0;

  // OS Breakdown
  const iosTaps = await prisma.tapEvent.count({
    where: { tenantId, deviceOs: "IOS" },
  });
  const androidTaps = await prisma.tapEvent.count({
    where: { tenantId, deviceOs: "ANDROID" },
  });
  const desktopTaps = await prisma.tapEvent.count({
    where: { tenantId, deviceOs: "DESKTOP" },
  });

  const iosPercent = totalTaps > 0 ? Math.round((iosTaps / totalTaps) * 100) : 0;
  const androidPercent =
    totalTaps > 0 ? Math.round((androidTaps / totalTaps) * 100) : 0;
  const desktopPercent =
    totalTaps > 0 ? Math.round((desktopTaps / totalTaps) * 100) : 0;
  const unknownTaps = Math.max(0, totalTaps - iosTaps - androidTaps - desktopTaps);
  const unknownPercent = totalTaps > 0 ? Math.round((unknownTaps / totalTaps) * 100) : 0;

  // Unresolved private feedback count
  const unresolvedFeedback = await prisma.privateFeedback.findMany({
    where: { tenantId, isResolved: { not: true } },
    orderBy: { createdAt: "desc" },
    take: 3,
  });

  // Live Google Review Metrics
  const googleReviews = await prisma.googleReview.findMany({
    where: { location: { tenantId } },
    orderBy: { reviewCreatedAt: "desc" },
  });

  const totalGoogleReviews = googleReviews.length;
  const avgGoogleRating =
    totalGoogleReviews > 0
      ? (
          googleReviews.reduce((sum, r) => sum + r.rating, 0) /
          totalGoogleReviews
        ).toFixed(1)
      : "5.0";
  const unrepliedGoogleReviews = googleReviews.filter((r) => !r.replyComment).length;
  const recentGoogleReviews = googleReviews.slice(0, 3);

  // Recent 8 Tap Events
  const recentTaps = await prisma.tapEvent.findMany({
    where: { tenantId },
    include: {
      card: true,
      feedback: true,
    },
    orderBy: { createdAt: "desc" },
    take: 8,
  });

  const responseRate =
    totalGoogleReviews > 0
      ? Math.round(((totalGoogleReviews - unrepliedGoogleReviews) / totalGoogleReviews) * 100)
      : 100;
  const planName = tenant.plan.charAt(0) + tenant.plan.slice(1).toLowerCase();
  const devices = [
    { label: "Android", icon: Smartphone, count: androidTaps, percent: androidPercent, bar: "bg-primary" },
    { label: "iPhone", icon: Smartphone, count: iosTaps, percent: iosPercent, bar: "bg-primary/70" },
    { label: "Desktop / tablet", icon: Laptop, count: desktopTaps, percent: desktopPercent, bar: "bg-ink-subtle" },
    ...(unknownTaps > 0
      ? [{ label: "Unknown", icon: Smartphone, count: unknownTaps, percent: unknownPercent, bar: "bg-slate-300" }]
      : []),
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={<Badge tone="primary">{planName} plan</Badge>}
        title={tenant.name}
        description="How your Google profile and tap cards are doing."
        actions={
          <>
            {quota.hasFreeSlot ? (
              <Button asChild variant="secondary">
                <Link href="/claim">
                  <CreditCard />
                  Claim card
                </Link>
              </Button>
            ) : (
              <Button asChild variant="secondary">
                <Link href="/dashboard/subscription" title="Card quota reached — view your plan">
                  <CreditCard />
                  Card limit reached
                </Link>
              </Button>
            )}
            <Button asChild>
              <Link href="/dashboard/cards">View cards</Link>
            </Button>
          </>
        }
      />

      {/* Needs attention */}
      {(unrepliedGoogleReviews > 0 || unresolvedFeedback.length > 0) && (
        <div className="space-y-3">
          {unrepliedGoogleReviews > 0 && (
            <Notice
              tone="warning"
              icon={<Star />}
              title={`${unrepliedGoogleReviews} Google ${unrepliedGoogleReviews === 1 ? "review is" : "reviews are"} waiting for a reply`}
              action={
                <Button asChild size="sm">
                  <Link href="/dashboard/reviews">
                    Reply now
                    <ArrowRight />
                  </Link>
                </Button>
              }
            >
              Replying to every review builds trust and helps your local ranking.
            </Notice>
          )}
          {unresolvedFeedback.length > 0 && (
            <Notice
              tone="info"
              icon={<MessageSquareWarning />}
              title={`${unresolvedFeedback.length} private feedback ${unresolvedFeedback.length === 1 ? "message" : "messages"} to follow up`}
              action={
                <Button asChild size="sm" variant="secondary">
                  <Link href="/dashboard/feedback">Open feedback</Link>
                </Button>
              }
            >
              Customers shared these with you directly. Reach out to resolve their concerns.
            </Notice>
          )}
        </div>
      )}

      {/* Google reviews */}
      {totalGoogleReviews > 0 && (
        <Card>
          <CardHeader
            icon={<Star />}
            title="Google reviews"
            description="Synced from your Google Business Profile"
            action={
              <Button asChild variant="ghost" size="sm">
                <Link href="/dashboard/reviews">
                  View all {totalGoogleReviews}
                  <ArrowRight />
                </Link>
              </Button>
            }
          />
          <CardBody className="space-y-5">
            <dl className="grid grid-cols-2 gap-y-4 lg:grid-cols-4 lg:divide-x lg:divide-line">
              <div className="lg:pr-5">
                <dt className="text-sm text-ink-muted">Average rating</dt>
                <dd className="mt-1 flex items-baseline gap-2">
                  <span className="text-2xl font-semibold text-ink">{avgGoogleRating}</span>
                  <span className="text-sm text-amber-400">{"★".repeat(Math.round(Number(avgGoogleRating)))}</span>
                </dd>
              </div>
              <div className="lg:px-5">
                <dt className="text-sm text-ink-muted">Total reviews</dt>
                <dd className="mt-1 text-2xl font-semibold text-ink">{totalGoogleReviews}</dd>
              </div>
              <div className="lg:px-5">
                <dt className="text-sm text-ink-muted">Waiting for reply</dt>
                <dd className={`mt-1 text-2xl font-semibold ${unrepliedGoogleReviews > 0 ? "text-warning" : "text-success"}`}>
                  {unrepliedGoogleReviews}
                </dd>
              </div>
              <div className="lg:pl-5">
                <dt className="text-sm text-ink-muted">Response rate</dt>
                <dd className="mt-1 text-2xl font-semibold text-ink">{responseRate}%</dd>
              </div>
            </dl>

            {recentGoogleReviews.length > 0 && (
              <div className="border-t border-line pt-5">
                <h3 className="mb-3 text-sm font-medium text-ink">Latest reviews</h3>
                <ul className="grid gap-3 md:grid-cols-3">
                  {recentGoogleReviews.map((rev) => (
                    <li key={rev.id} className="flex flex-col justify-between gap-3 rounded-control bg-surface-muted/70 p-4">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-sm font-medium text-ink">{rev.reviewerName}</span>
                          <span className="shrink-0 text-sm text-amber-400">{"★".repeat(rev.rating)}</span>
                        </div>
                        <p className="line-clamp-2 text-sm leading-relaxed text-ink-muted">
                          {rev.comment || <span className="italic text-ink-subtle">Star rating only</span>}
                        </p>
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-ink-subtle">{formatDate(rev.reviewCreatedAt)}</span>
                        {rev.replyComment ? (
                          <span className="flex items-center gap-1 font-medium text-success">
                            <CheckCircle2 className="size-3.5" />
                            Replied
                          </span>
                        ) : (
                          <Link href="/dashboard/reviews" className="font-medium text-primary hover:underline">
                            Reply with AI
                          </Link>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </CardBody>
        </Card>
      )}

      {/* Tap card numbers */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Taps & scans" value={totalTaps} hint="All cards and QR codes" icon={<Smartphone />} />
        <StatCard
          label="Opened Google reviews"
          value={`${conversionRate}%`}
          hint={`${redirectedTaps} of ${totalTaps} taps`}
          icon={<Star />}
        />
        <StatCard label="Private feedback" value={feedbackCaptured} hint="Messages from customers" icon={<MessageSquare />} />
        <StatCard
          label="Active cards"
          value={
            <>
              {activeCards}
              <span className="ml-1 text-sm font-normal text-ink-subtle">/ {tenant.maxCards}</span>
            </>
          }
          hint={
            quota.isOverLimit
              ? `${quota.usagePercent}% used — over limit`
              : `${quota.remainingSlots} slots free`
          }
          icon={<CreditCard />}
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Devices */}
        <Card className="flex flex-col">
          <CardHeader title="Devices" description="Which phones tap your cards" />
          <CardBody className="flex flex-1 flex-col justify-between gap-6">
            <ul className="space-y-4">
              {devices.map((d) => (
                <li key={d.label}>
                  <div className="mb-1.5 flex items-center justify-between text-sm">
                    <span className="flex items-center gap-2 text-ink">
                      <d.icon className="size-4 text-ink-subtle" />
                      {d.label}
                    </span>
                    <span className="text-ink-muted">
                      {d.count} <span className="text-ink-subtle">({d.percent}%)</span>
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-surface-muted">
                    <div className={`h-full rounded-full ${d.bar}`} style={{ width: `${d.percent}%` }} />
                  </div>
                </li>
              ))}
            </ul>

            <div className="rounded-control bg-surface-muted/70 p-3 text-sm">
              <p className="font-medium text-ink">Google review link</p>
              {tenant.googleReviewUrl ? (
                <a
                  href={tenant.googleReviewUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-0.5 flex items-center gap-1 text-primary hover:underline"
                >
                  <span className="truncate">{tenant.googleReviewUrl}</span>
                  <ExternalLink className="size-3.5 shrink-0" />
                </a>
              ) : (
                <Link href="/dashboard/branding" className="mt-0.5 block text-primary hover:underline">
                  Not set yet — add it
                </Link>
              )}
            </div>
          </CardBody>
        </Card>

        {/* Recent activity */}
        <Card className="lg:col-span-2">
          <CardHeader title="Recent taps" description="The latest taps and scans across your cards" />
          {recentTaps.length === 0 ? (
            <EmptyState
              icon={<Activity />}
              title="No taps yet"
              description="Tap or scan one of your active cards to see activity here."
            />
          ) : (
            <ul className="mt-3 divide-y divide-line">
              {recentTaps.map((event) => {
                const openedGoogle =
                  event.outcome === "REDIRECTED" ||
                  event.outcome === "DIRECT_REDIRECT" ||
                  event.outcome === "REVIEW_COPIED";
                const gaveFeedback = event.outcome === "FEEDBACK_CAPTURED" || !!event.feedback;
                const os =
                  event.deviceOs === "IOS" ? "iPhone" : event.deviceOs === "ANDROID" ? "Android" : "Desktop";

                return (
                  <li key={event.id} className="flex items-center justify-between gap-3 px-5 py-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex size-9 shrink-0 items-center justify-center rounded-control bg-surface-muted text-ink-subtle">
                        {event.deviceOs === "DESKTOP" ? <Laptop className="size-4" /> : <Smartphone className="size-4" />}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-ink">
                          {event.card.label || `Card ${event.card.shortCode}`}
                        </p>
                        <p className="text-xs text-ink-muted">
                          {os} · {formatDate(event.createdAt)}, {formatTime(event.createdAt)}
                        </p>
                      </div>
                    </div>
                    {openedGoogle ? (
                      <Badge tone="primary">Opened Google review</Badge>
                    ) : gaveFeedback ? (
                      <Badge tone="info">Private feedback</Badge>
                    ) : (
                      <Badge>Viewed</Badge>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
