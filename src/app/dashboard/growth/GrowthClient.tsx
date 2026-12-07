"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from "recharts";
import {
  ArrowDownRight,
  ArrowUpRight,
  Download,
  Eye,
  Gauge,
  Globe,
  Loader2,
  MapPinned,
  MessageSquare,
  Minus,
  Nfc,
  Phone,
  RefreshCw,
  Send,
  Star,
  Target,
  TrendingUp,
} from "lucide-react";
import type { GrowthData, MetricCompare } from "@/lib/growth";
import { Button, Notice, PageHeader, Select } from "@/components/ui";
import { formatDate, formatDateTime, formatNumber } from "@/lib/format-date";

const TEAL = "#0D9488";
const TARGET = "#CBD5E1";
const VIOLET = "#64748B"; // second series: neutral slate

function monthOptions(currentKey: string): Array<{ key: string; label: string }> {
  const [y, m] = currentKey.split("-").map(Number);
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    return { key, label: d.toLocaleDateString("en-IN", { timeZone: "UTC", month: "long", year: "numeric" }) };
  });
}

function dayLabel(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-IN", { timeZone: "UTC", day: "numeric", month: "short" });
}

// ─── Small parts ───────────────────────────────────────────

function Change({ value, suffix = "vs previous" }: { value: number | null; suffix?: string }) {
  if (value === null) return <span className="text-xs text-ink-subtle">No earlier data to compare</span>;
  if (value === 0)
    return (
      <span className="inline-flex items-center gap-0.5 text-xs text-ink-muted">
        <Minus className="size-3" /> No change {suffix}
      </span>
    );
  const up = value > 0;
  return (
    <span className={`inline-flex items-center gap-0.5 text-xs font-medium ${up ? "text-success" : "text-danger"}`}>
      {up ? <ArrowUpRight className="size-3" /> : <ArrowDownRight className="size-3" />}
      {up ? "+" : ""}
      {value}% <span className="font-normal text-ink-subtle">{suffix}</span>
    </span>
  );
}

function StatCard({
  icon: Icon,
  label,
  metric,
  value,
  sub,
  suffix,
}: {
  icon: React.ElementType;
  label: string;
  metric?: MetricCompare;
  value?: string;
  sub?: React.ReactNode;
  suffix?: string;
}) {
  return (
    <div className="break-inside-avoid space-y-1 rounded-control bg-surface-muted/70 p-4">
      <div className="flex items-center gap-2 text-sm text-ink-muted">
        <Icon className="size-4 text-ink-subtle" /> {label}
      </div>
      <div className="text-2xl font-semibold text-ink">{value ?? formatNumber(metric?.current ?? 0)}</div>
      {metric ? <Change value={metric.changePercent} suffix={suffix} /> : null}
      {sub ? <div className="text-xs text-ink-muted">{sub}</div> : null}
    </div>
  );
}

function Section({
  title,
  subtitle,
  icon: Icon,
  children,
  action,
}: {
  title: string;
  subtitle?: string;
  icon: React.ElementType;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <section className="break-inside-avoid space-y-4 rounded-card border border-line bg-surface p-5 shadow-card print:shadow-none">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
        <div className="flex items-start gap-3">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-control bg-primary-soft text-primary print:hidden">
            <Icon className="size-[18px]" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-ink">{title}</h2>
            {subtitle && <p className="mt-0.5 text-sm text-ink-muted">{subtitle}</p>}
          </div>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function EmptyChart({ text }: { text: string }) {
  return (
    <div className="flex h-48 items-center justify-center rounded-control border border-dashed border-line bg-surface-muted/60 px-6 text-center text-sm text-ink-muted">
      {text}
    </div>
  );
}

// ─── Page ──────────────────────────────────────────────────

export default function GrowthClient({ tenantName, currentMonth }: { tenantName: string; currentMonth: string }) {
  const [month, setMonth] = useState(currentMonth);
  const [data, setData] = useState<GrowthData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/dashboard/growth?month=${month}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Could not load the growth report.");
      setError(null);
      setData(json);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    load();
  }, [load]);

  const months = useMemo(() => monthOptions(currentMonth), [currentMonth]);

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center gap-2 p-12 text-sm text-ink-muted">
        <Loader2 className="size-4 animate-spin" /> Loading growth report…
      </div>
    );
  }
  if (error && !data) {
    return (
      <Notice
        tone="danger"
        title="Couldn't load the growth report"
        action={
          <Button size="sm" variant="secondary" onClick={load}>
            Try again
          </Button>
        }
      >
        {error}
      </Notice>
    );
  }
  if (!data) return null;

  const l = data.last30;
  const weekRows = data.week.rows;
  const postsRow = weekRows.find((r) => r.id === "POSTS_PUBLISHED");

  return (
    <div className="space-y-6 print:space-y-4">
      <PageHeader
        eyebrow={<span>Growth Report</span>}
        title={data.locationTitle || tenantName}
        description={
          <>
            <span className="print:hidden">
              {data.lastSyncedAt
                ? `Google data last synced ${formatDateTime(data.lastSyncedAt)}. It refreshes automatically every day.`
                : data.hasGoogle
                  ? "Google data hasn't synced yet."
                  : "Connect Google in Settings to see Google views, calls and posts."}
            </span>
            <span className="hidden print:inline">
              Report for {data.month.label} · generated {formatDateTime(data.generatedAt)}
            </span>
          </>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <Select
              value={month}
              onChange={(e) => {
                setLoading(true);
                setMonth(e.target.value);
              }}
              className="w-auto"
              aria-label="Report month"
            >
              {months.map((m) => (
                <option key={m.key} value={m.key}>
                  {m.label}
                </option>
              ))}
            </Select>
            <Button
              variant="secondary"
              size="icon"
              aria-label="Refresh"
              onClick={() => {
                setLoading(true);
                load();
              }}
            >
              <RefreshCw className={loading ? "animate-spin" : ""} />
            </Button>
            <Button onClick={() => window.print()}>
              <Download />
              Download PDF
            </Button>
          </div>
        }
      />

      {/* This week */}
      <Section
        icon={Target}
        title="This week's marketing tracker"
        subtitle={`${dayLabel(data.week.start)} – ${dayLabel(data.week.end)} (Monday to Sunday)`}
        action={
          <Link href="/dashboard/google" className="text-xs font-semibold text-teal-700 hover:underline print:hidden">
            Open Posts & Calendar →
          </Link>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-ink-subtle border-b border-line">
                <th className="py-2 pr-4 font-semibold">Task</th>
                <th className="py-2 px-3 font-semibold text-center">Target</th>
                <th className="py-2 px-3 font-semibold text-center">Achieved</th>
                <th className="py-2 px-3 font-semibold text-center">Pending</th>
                <th className="py-2 pl-3 font-semibold w-1/3">Progress</th>
              </tr>
            </thead>
            <tbody>
              {weekRows.map((r) => {
                const pct = r.target > 0 ? Math.min(100, Math.round((r.achieved / r.target) * 100)) : r.achieved > 0 ? 100 : 0;
                return (
                  <tr key={r.id} className="border-b border-slate-50 last:border-0">
                    <td className="py-3 pr-4">
                      <div className="font-semibold text-ink">{r.label}</div>
                      {r.hint && <div className="text-xs text-ink-subtle">{r.hint}</div>}
                    </td>
                    <td className="py-3 px-3 text-center font-semibold text-ink">{r.target || "—"}</td>
                    <td className="py-3 px-3 text-center font-semibold text-teal-700">{r.achieved}</td>
                    <td className={`py-3 px-3 text-center font-semibold ${r.pending > 0 ? "text-rose-600" : "text-ink-subtle"}`}>
                      {r.pending}
                    </td>
                    <td className="py-3 pl-3">
                      <div className="h-2 rounded-full bg-surface-muted overflow-hidden">
                        <div className="h-full rounded-full bg-teal-500" style={{ width: `${pct}%` }} />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {postsRow && postsRow.pending > 0 && (
          <p className="text-xs text-ink-muted bg-amber-50 border border-amber-100 rounded-control px-3 py-2">
            Publish <b>{postsRow.pending} more Google post{postsRow.pending === 1 ? "" : "s"}</b> this week to hit your target.
            Active profiles tend to show up more often in Google Search and Maps.
          </p>
        )}
      </Section>

      {/* Last 30 days on Google */}
      <Section
        icon={Eye}
        title="Last 30 days on Google"
        subtitle={
          l.latestDataDate
            ? `Compared with the 30 days before. Google shares these numbers 2–3 days late; latest data: ${dayLabel(l.latestDataDate)}.`
            : "Google hasn't sent performance data yet. It usually appears within a few days of connecting."
        }
      >
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <StatCard
            icon={Eye}
            label="Profile views"
            metric={l.views}
            sub={`${formatNumber(l.searchViews)} on Search · ${formatNumber(l.mapsViews)} on Maps`}
          />
          <StatCard icon={Phone} label="Calls" metric={l.calls} />
          <StatCard icon={MapPinned} label="Direction requests" metric={l.directions} />
          <StatCard icon={Globe} label="Website clicks" metric={l.websiteClicks} />
        </div>
        {l.daily.length > 1 ? (
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={l.daily.map((d) => ({ ...d, label: dayLabel(d.date) }))} margin={{ left: -20, right: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: "#64748B" }} interval="preserveStartEnd" />
                <YAxis tick={{ fontSize: 12, fill: "#64748B" }} allowDecimals={false} />
                <Tooltip contentStyle={{ fontSize: 12, borderRadius: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Area type="monotone" dataKey="views" name="Views" stroke={TEAL} fill={TEAL} fillOpacity={0.12} strokeWidth={2} />
                <Area type="monotone" dataKey="actions" name="Calls + directions + website" stroke={VIOLET} fill={VIOLET} fillOpacity={0.08} strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <EmptyChart text="The daily chart appears once Google has sent a few days of data." />
        )}
      </Section>

      {/* Reviews & TapGenie */}
      <Section icon={Star} title="Reviews & TapGenie cards" subtitle="Last 30 days compared with the 30 days before">
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
          <StatCard
            icon={Star}
            label="Google rating"
            value={data.reviews.averageRating !== null ? `${data.reviews.averageRating} ★` : "—"}
            sub={`${formatNumber(data.reviews.total)} reviews in total`}
          />
          <StatCard icon={MessageSquare} label="New Google reviews" metric={l.newReviews} />
          <StatCard
            icon={MessageSquare}
            label="Reviews without a reply"
            value={formatNumber(data.reviews.unreplied)}
            sub={data.reviews.unreplied > 0 ? "Reply from Reviews to show customers you care" : "All reviews replied 👍"}
          />
          <StatCard icon={Nfc} label="NFC / QR taps" metric={l.taps} />
          <StatCard icon={Send} label="Sent to Google reviews" metric={l.sentToGoogle} />
          <StatCard icon={MessageSquare} label="Private feedback" metric={l.privateFeedback} />
        </div>
      </Section>

      {/* Profile score */}
      <Section
        icon={Gauge}
        title="Google profile score"
        subtitle="How complete and active your Google profile is, out of 100. Recorded every week."
        action={
          <Link href="/dashboard/google" className="text-xs font-semibold text-teal-700 hover:underline print:hidden">
            See how to improve →
          </Link>
        }
      >
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-center">
          <div className="space-y-1">
            <div className="text-4xl font-semibold text-ink">
              {data.score.current !== null ? data.score.current : "—"}
              <span className="text-base text-ink-subtle font-semibold">/100</span>
            </div>
            {data.score.current !== null && data.score.previous !== null ? (
              <Change
                value={
                  data.score.previous > 0
                    ? Math.round(((data.score.current - data.score.previous) / data.score.previous) * 1000) / 10
                    : null
                }
                suffix="since last week"
              />
            ) : null}
            {data.score.auditedAt && (
              <p className="text-xs text-ink-subtle">Last checked {formatDate(data.score.auditedAt)}</p>
            )}
          </div>
          <div className="md:col-span-3">
            {data.score.weekly.length > 1 ? (
              <div className="h-44">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.score.weekly.map((w) => ({ ...w, label: dayLabel(w.week) }))} margin={{ left: -20, right: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
                    <XAxis dataKey="label" tick={{ fontSize: 12, fill: "#64748B" }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 12, fill: "#64748B" }} />
                    <Tooltip contentStyle={{ fontSize: 12, borderRadius: 12 }} />
                    <Line type="monotone" dataKey="score" name="Score" stroke={TEAL} strokeWidth={2.5} dot={{ r: 3 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <EmptyChart text="No score history yet. The score is recorded every week, so the trend appears after the second week." />
            )}
          </div>
        </div>
      </Section>

      {/* Monthly report */}
      <Section
        icon={TrendingUp}
        title={`Monthly report · ${data.month.label}`}
        subtitle={`Compared with ${data.month.previousLabel}${
          data.month.key === currentMonth ? ". This month is still in progress." : ""
        }`}
      >
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
          {data.month.summary.map((s) => (
            <div key={s.id} className="rounded-card border border-line p-3 space-y-1 break-inside-avoid">
              <div className="text-xs font-semibold text-ink-muted">{s.label}</div>
              <div className="text-xl font-semibold text-ink">{formatNumber(s.current)}</div>
              <Change value={s.changePercent} suffix={`vs ${data.month.previousLabel.split(" ")[0]}`} />
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-2">
          <div className="space-y-2 break-inside-avoid">
            <h3 className="text-sm font-semibold text-ink">Google posts published, by week</h3>
            <div className="h-52">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.month.weeks} margin={{ left: -20, right: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
                  <XAxis dataKey="label" tick={{ fontSize: 12, fill: "#64748B" }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: "#64748B" }} />
                  <Tooltip contentStyle={{ fontSize: 12, borderRadius: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="postsTarget" name="Target" fill={TARGET} radius={[6, 6, 0, 0]} />
                  <Bar dataKey="postsDone" name="Achieved" fill={TEAL} radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
          <div className="space-y-2 break-inside-avoid">
            <h3 className="text-sm font-semibold text-ink">New photos, by week</h3>
            <div className="h-52">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.month.weeks} margin={{ left: -20, right: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
                  <XAxis dataKey="label" tick={{ fontSize: 12, fill: "#64748B" }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: "#64748B" }} />
                  <Tooltip contentStyle={{ fontSize: 12, borderRadius: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="photosTarget" name="Target" fill={TARGET} radius={[6, 6, 0, 0]} />
                  <Bar dataKey="photosDone" name="Achieved" fill={TEAL} radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
          <div className="space-y-2 break-inside-avoid">
            <h3 className="text-sm font-semibold text-ink">Growth in views (last 6 months)</h3>
            {data.month.viewsByMonth.some((v) => v.views > 0) ? (
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.month.viewsByMonth} margin={{ left: -10, right: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
                    <XAxis dataKey="label" tick={{ fontSize: 12, fill: "#64748B" }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: "#64748B" }} />
                    <Tooltip contentStyle={{ fontSize: 12, borderRadius: 12 }} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="views" name="Views" fill={TEAL} radius={[6, 6, 0, 0]} />
                    <Bar dataKey="actions" name="Calls + directions + website" fill={VIOLET} radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <EmptyChart text="Google hasn't sent any views for these months yet." />
            )}
          </div>
          <div className="space-y-2 break-inside-avoid">
            <h3 className="text-sm font-semibold text-ink">Growth in score (last 6 months)</h3>
            {data.month.scoreByMonth.filter((s) => s.score !== null).length > 0 ? (
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.month.scoreByMonth} margin={{ left: -20, right: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
                    <XAxis dataKey="label" tick={{ fontSize: 12, fill: "#64748B" }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 12, fill: "#64748B" }} />
                    <Tooltip contentStyle={{ fontSize: 12, borderRadius: 12 }} />
                    <Line type="monotone" dataKey="score" name="Score" stroke={TEAL} strokeWidth={2.5} dot={{ r: 3 }} connectNulls />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <EmptyChart text="No score history for these months yet." />
            )}
          </div>
        </div>
      </Section>
    </div>
  );
}
