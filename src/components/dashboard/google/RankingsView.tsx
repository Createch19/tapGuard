"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ExternalLink,
  Loader2,
  MapPin,
  Minus,
  Plus,
  RefreshCw,
  Search,
  Star,
  Swords,
  Trash2,
  TrendingUp,
  XCircle,
} from "lucide-react";
import { formatDate, formatDateTime, formatNumber } from "@/lib/format-date";

interface KeywordRow {
  id: string;
  keyword: string;
  /** Missing = never checked; null = not in Google's top results. */
  position?: number | null;
  previousPosition?: number | null;
  best: number | null;
  lastCheckedAt: string | null;
  resultsCount: number;
  ahead: string[];
  history: Array<{ at: string; position: number | null }>;
}

interface Competitor {
  placeId: string;
  name: string;
  rating: number | null;
  reviewCount: number;
  distanceKm: number | null;
  mapsUrl: string | null;
  isSelf: boolean;
}

interface RankingsData {
  hasLocation: boolean;
  planAllowed?: boolean;
  configured?: boolean;
  location?: { id: string; title: string; hasPlaceId: boolean; hasPin: boolean; city: string };
  maxKeywords?: number;
  keywords?: KeywordRow[];
  competitors?: {
    query: string;
    fetchedAt: string | null;
    radiusKm: number;
    list: Competitor[];
    you: { rating: number | null; reviewCount: number; rankByReviews: number | null };
    areaAverage: { rating: number | null; reviewCount: number | null };
  };
  categorySuggestions?: string[];
  usage: { month: string; idsOnly: number; paid: number; paidLimit: number };
}

function PositionBadge({ position }: { position?: number | null }) {
  if (position === undefined) return <span className="text-xs text-ink-subtle">Not checked yet</span>;
  if (position === null)
    return <span className="px-2 py-1 rounded-control bg-surface-muted text-ink-muted text-xs font-semibold">Not in top 20</span>;
  const tone =
    position <= 3 ? "bg-emerald-50 text-emerald-700 border-emerald-200" : position <= 10 ? "bg-sky-50 text-sky-700 border-sky-200" : "bg-amber-50 text-amber-800 border-amber-200";
  return <span className={`px-2.5 py-1 rounded-control border text-sm font-semibold ${tone}`}>#{position}</span>;
}

function Movement({ current, previous }: { current?: number | null; previous?: number | null }) {
  if (current === undefined || previous === undefined) return <span className="text-xs text-ink-subtle">—</span>;
  if (current === previous) return <span className="text-xs text-ink-subtle inline-flex items-center gap-0.5"><Minus className="w-3 h-3" /> same</span>;
  // Lower number = better. null (not in top 20) counts as worst.
  const c = current ?? 99;
  const p = previous ?? 99;
  const up = c < p;
  const text = previous === null ? "new in top 20" : current === null ? "dropped out" : `${Math.abs(p - c)} place${Math.abs(p - c) === 1 ? "" : "s"}`;
  return (
    <span className={`text-xs font-semibold inline-flex items-center gap-0.5 ${up ? "text-emerald-600" : "text-rose-600"}`}>
      {up ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />} {text}
    </span>
  );
}

export default function RankingsView() {
  const [data, setData] = useState<RankingsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: "ok" | "warn" | "error"; text: string } | null>(null);
  const [newKeyword, setNewKeyword] = useState("");
  const [competitorQuery, setCompetitorQuery] = useState<string | null>(null);
  const [searchTerms, setSearchTerms] = useState<Array<{ keyword: string; searches: string }> | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/dashboard/google/rankings", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Could not load rankings.");
      setData(json);
    } catch (err) {
      setNotice({ kind: "error", text: (err as Error).message });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    fetch("/api/dashboard/google/rankings/suggestions")
      .then((r) => r.json())
      .then((j) => setSearchTerms(Array.isArray(j.suggestions) ? j.suggestions : []))
      .catch(() => setSearchTerms([]));
  }, [load]);

  async function act(key: string, body: Record<string, unknown>): Promise<boolean> {
    setBusy(key);
    setNotice(null);
    try {
      const res = await fetch("/api/dashboard/google/rankings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice({ kind: "error", text: json.error || "Something went wrong." });
        return false;
      }
      if (json.message) setNotice({ kind: json.warning ? "warn" : "ok", text: json.message });
      await load();
      return true;
    } catch {
      setNotice({ kind: "error", text: "Network error. Please try again." });
      return false;
    } finally {
      setBusy(null);
    }
  }

  if (loading) {
    return (
      <div className="bg-surface rounded-card border border-line p-10 flex items-center justify-center gap-2 text-sm text-ink-muted">
        <Loader2 className="w-4 h-4 animate-spin" /> Loading rankings…
      </div>
    );
  }
  if (!data || !data.hasLocation) {
    return (
      <div className="bg-surface rounded-card border border-line p-6 text-sm text-ink-muted">
        Connect Google first to track your rankings and see nearby competitors.
      </div>
    );
  }

  const keywords = data.keywords || [];
  const comp = data.competitors!;
  const tracked = new Set(keywords.map((k) => k.keyword));
  const suggestions = [
    ...(searchTerms || []).map((s) => ({ keyword: s.keyword, note: `${s.searches} searches` })),
    ...(data.categorySuggestions || []).map((k) => ({ keyword: k, note: "suggested" })),
  ]
    .filter((s, i, arr) => !tracked.has(s.keyword) && arr.findIndex((x) => x.keyword === s.keyword) === i)
    .slice(0, 12);
  const canAdd = keywords.length < (data.maxKeywords || 10);
  const disabled = !data.configured || !data.planAllowed;
  const others = comp.list.filter((c) => !c.isSelf);

  return (
    <div className="space-y-4">
      {/* Header + status */}
      <div className="bg-surface rounded-card border border-line shadow-card p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-ink flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-teal-600" /> Rankings & Competitors
            </h2>
            <p className="text-xs text-ink-muted">
              Where {data.location?.title} shows up when people nearby search on Google, and how you compare with real
              businesses around you.
            </p>
          </div>
          <button
            onClick={() => act("check_all", { action: "check_all" })}
            disabled={busy !== null || disabled || keywords.length === 0}
            className="px-3 py-2 rounded-control border border-line text-xs font-semibold text-ink hover:bg-surface-muted inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
          >
            {busy === "check_all" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            Check all now
          </button>
        </div>

        {!data.configured && (
          <div className="rounded-card border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            Rank tracking isn&apos;t switched on for this server yet (the Google Places API key is missing). Ask your TapGenie
            admin.
          </div>
        )}
        {data.configured && !data.planAllowed && (
          <div className="rounded-card border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
            Your plan doesn&apos;t include rank tracking. Upgrade in Subscription to use it.
          </div>
        )}
        {data.location && !data.location.hasPlaceId && (
          <div className="rounded-card border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            We don&apos;t know your Google place ID yet, so we can&apos;t find you in results. Click &quot;Re-sync with
            Google&quot; at the top of this page.
          </div>
        )}
        {notice && (
          <div
            className={`rounded-card px-4 py-2.5 text-xs font-semibold flex items-center gap-2 ${
              notice.kind === "ok"
                ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                : notice.kind === "warn"
                  ? "bg-amber-50 text-amber-900 border border-amber-200"
                  : "bg-rose-50 text-rose-800 border border-rose-200"
            }`}
          >
            {notice.kind === "ok" ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : notice.kind === "warn" ? <AlertTriangle className="w-4 h-4 shrink-0" /> : <XCircle className="w-4 h-4 shrink-0" />}
            {notice.text}
          </div>
        )}
      </div>

      {/* Keywords */}
      <div className="bg-surface rounded-card border border-line shadow-card p-5 space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-ink flex items-center gap-2">
            <Search className="w-4 h-4 text-teal-600" /> Your position on Google ({keywords.length}/{data.maxKeywords})
          </h3>
          <p className="text-xs text-ink-muted">
            Approximate position for someone searching near your shop. Real results vary by person and where their phone
            is. Checked automatically every week.
          </p>
        </div>

        {keywords.length === 0 ? (
          <div className="p-6 rounded-card bg-surface-muted border border-dashed border-line text-center text-xs text-ink-muted">
            Add a phrase your customers would type into Google, like &quot;mobile shop near me&quot;.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-ink-subtle border-b border-line">
                  <th className="py-2 pr-3 font-semibold">Search phrase</th>
                  <th className="py-2 px-3 font-semibold">Position</th>
                  <th className="py-2 px-3 font-semibold">Change</th>
                  <th className="py-2 px-3 font-semibold">Best</th>
                  <th className="py-2 px-3 font-semibold">Last checked</th>
                  <th className="py-2 pl-3" />
                </tr>
              </thead>
              <tbody>
                {keywords.map((k) => (
                  <tr key={k.id} className="border-b border-slate-50 last:border-0 align-top">
                    <td className="py-3 pr-3">
                      <div className="font-semibold text-ink">{k.keyword}</div>
                      {k.ahead.length > 0 && (
                        <div className="text-xs text-ink-subtle">Ahead of you: {k.ahead.slice(0, 2).join(", ")}</div>
                      )}
                    </td>
                    <td className="py-3 px-3"><PositionBadge position={k.position} /></td>
                    <td className="py-3 px-3"><Movement current={k.position} previous={k.previousPosition} /></td>
                    <td className="py-3 px-3 text-xs font-semibold text-ink-muted">{k.best ? `#${k.best}` : "—"}</td>
                    <td className="py-3 px-3 text-xs text-ink-muted whitespace-nowrap">
                      {k.lastCheckedAt ? formatDate(k.lastCheckedAt) : "—"}
                    </td>
                    <td className="py-3 pl-3">
                      <div className="flex items-center gap-1 justify-end">
                        <button
                          aria-label={`Check ${k.keyword} now`}
                          title="Check now"
                          disabled={busy !== null || disabled}
                          onClick={() => act(`check:${k.id}`, { action: "check_keyword", keywordId: k.id })}
                          className="p-1.5 rounded-control text-ink-subtle hover:text-ink hover:bg-surface-muted cursor-pointer disabled:opacity-40"
                        >
                          {busy === `check:${k.id}` ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          aria-label={`Stop tracking ${k.keyword}`}
                          title="Remove"
                          disabled={busy !== null}
                          onClick={() => {
                            if (confirm(`Stop tracking "${k.keyword}"? Its history will be deleted.`)) {
                              act(`remove:${k.id}`, { action: "remove_keyword", keywordId: k.id });
                            }
                          }}
                          className="p-1.5 rounded-control text-ink-subtle hover:text-rose-600 hover:bg-rose-50 cursor-pointer disabled:opacity-40"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {canAdd && (
          <div className="space-y-2 pt-1">
            <form
              className="flex gap-2"
              onSubmit={async (e) => {
                e.preventDefault();
                if (await act("add", { action: "add_keyword", keyword: newKeyword })) setNewKeyword("");
              }}
            >
              <input
                value={newKeyword}
                onChange={(e) => setNewKeyword(e.target.value)}
                maxLength={80}
                placeholder="e.g. sports shop near me"
                aria-label="Search phrase to track"
                className="flex-1 px-3 py-2 rounded-control border border-line text-sm"
              />
              <button
                type="submit"
                disabled={busy !== null || disabled || newKeyword.trim().length < 2}
                className="px-4 py-2 rounded-control bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {busy === "add" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />} Track
              </button>
            </form>
            {suggestions.length > 0 && (
              <div className="space-y-1">
                <p className="text-xs text-ink-muted">
                  {searchTerms && searchTerms.length > 0
                    ? "What people actually searched to find you on Google (last 3 months), plus ideas:"
                    : "Ideas to start with:"}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {suggestions.map((s) => (
                    <button
                      key={s.keyword}
                      type="button"
                      disabled={busy !== null || disabled}
                      onClick={() => act("add", { action: "add_keyword", keyword: s.keyword })}
                      className="px-2.5 py-1 rounded-control border border-line bg-surface text-xs text-ink hover:border-teal-400 hover:bg-teal-50 cursor-pointer disabled:opacity-50"
                    >
                      + {s.keyword} <span className="text-ink-subtle">· {s.note}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Competitors */}
      <div className="bg-surface rounded-card border border-line shadow-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-ink flex items-center gap-2">
              <Swords className="w-4 h-4 text-teal-600" /> Competitors within {comp.radiusKm} km
            </h3>
            <p className="text-xs text-ink-muted">
              Real businesses from Google Maps for &quot;{comp.query}&quot;.{" "}
              {comp.fetchedAt ? `Updated ${formatDateTime(comp.fetchedAt)}; refreshes every week.` : "Not loaded yet."}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <input
              value={competitorQuery ?? comp.query}
              onChange={(e) => setCompetitorQuery(e.target.value)}
              maxLength={80}
              aria-label="Competitor search phrase"
              className="w-44 px-2.5 py-1.5 rounded-control border border-line text-xs"
            />
            {competitorQuery !== null && competitorQuery.trim() !== comp.query && (
              <button
                disabled={busy !== null}
                onClick={async () => {
                  if (await act("query", { action: "set_competitor_query", query: competitorQuery })) setCompetitorQuery(null);
                }}
                className="px-2.5 py-1.5 rounded-control border border-line text-xs font-semibold text-ink hover:bg-surface-muted cursor-pointer"
              >
                Save
              </button>
            )}
            <button
              disabled={busy !== null || disabled}
              onClick={() => act("refresh", { action: "refresh_competitors" })}
              className="px-3 py-1.5 rounded-control bg-primary text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
            >
              {busy === "refresh" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
              {comp.fetchedAt ? "Refresh" : "Load competitors"}
            </button>
          </div>
        </div>

        {comp.list.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-card border border-teal-200 bg-teal-50/50 p-3">
              <div className="text-xs font-semibold text-teal-800">You</div>
              <div className="text-lg font-semibold text-ink">
                {comp.you.rating !== null ? `${comp.you.rating} ★` : "—"}{" "}
                <span className="text-xs font-semibold text-ink-muted">({formatNumber(comp.you.reviewCount)} reviews)</span>
              </div>
            </div>
            <div className="rounded-card border border-line p-3">
              <div className="text-xs font-semibold text-ink-muted">Area average ({others.length} businesses)</div>
              <div className="text-lg font-semibold text-ink">
                {comp.areaAverage.rating !== null ? `${comp.areaAverage.rating} ★` : "—"}{" "}
                <span className="text-xs font-semibold text-ink-muted">
                  ({comp.areaAverage.reviewCount !== null ? formatNumber(comp.areaAverage.reviewCount) : "—"} reviews)
                </span>
              </div>
            </div>
            <div className="rounded-card border border-line p-3">
              <div className="text-xs font-semibold text-ink-muted">Your rank by number of reviews</div>
              <div className="text-lg font-semibold text-ink">
                {comp.you.rankByReviews ? `#${comp.you.rankByReviews} of ${comp.list.length}` : "Not in this list"}
              </div>
            </div>
          </div>
        )}

        {comp.list.length === 0 ? (
          <div className="p-6 rounded-card bg-surface-muted border border-dashed border-line text-center text-xs text-ink-muted">
            {comp.fetchedAt
              ? "Google found no matching businesses nearby. Try a broader phrase, like \"shop\" or your main product."
              : "Click Load competitors to see real businesses near you, with their Google rating and review count."}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-ink-subtle border-b border-line">
                  <th className="py-2 pr-3 font-semibold">Business</th>
                  <th className="py-2 px-3 font-semibold">Rating</th>
                  <th className="py-2 px-3 font-semibold">Reviews</th>
                  <th className="py-2 px-3 font-semibold">Distance</th>
                  <th className="py-2 pl-3" />
                </tr>
              </thead>
              <tbody>
                {comp.list.map((c) => (
                  <tr key={c.placeId} className={`border-b border-slate-50 last:border-0 ${c.isSelf ? "bg-teal-50/60" : ""}`}>
                    <td className="py-2.5 pr-3 font-semibold text-ink">
                      {c.name} {c.isSelf && <span className="ml-1 px-1.5 py-0.5 rounded bg-teal-600 text-white text-xs font-semibold">YOU</span>}
                    </td>
                    <td className="py-2.5 px-3 text-xs font-semibold text-amber-600 whitespace-nowrap">
                      {c.rating !== null ? (
                        <span className="inline-flex items-center gap-0.5"><Star className="w-3 h-3 fill-amber-400 text-amber-400" /> {c.rating}</span>
                      ) : (
                        <span className="text-ink-subtle">—</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-xs text-ink-muted">{formatNumber(c.reviewCount)}</td>
                    <td className="py-2.5 px-3 text-xs text-ink-muted whitespace-nowrap">
                      {c.distanceKm !== null ? (
                        <span className="inline-flex items-center gap-0.5"><MapPin className="w-3 h-3" /> {c.distanceKm} km</span>
                      ) : "—"}
                    </td>
                    <td className="py-2.5 pl-3 text-right">
                      {c.mapsUrl && (
                        <a href={c.mapsUrl} target="_blank" rel="noreferrer" aria-label={`Open ${c.name} on Google Maps`} className="text-ink-subtle hover:text-teal-700">
                          <ExternalLink className="w-3.5 h-3.5 inline" />
                        </a>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {data.usage.paid >= data.usage.paidLimit && (
          <p className="text-xs text-amber-700">
            Competitor updates are paused until the 1st of next month. Position checks keep working.
          </p>
        )}
      </div>
    </div>
  );
}
