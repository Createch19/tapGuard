"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSearch,
  History,
  Loader2,
  MapPin,
  Plus,
  Search,
  Star,
  Wrench,
  X,
  XCircle,
} from "lucide-react";
import { formatDate, formatDateTime } from "@/lib/format-date";
import type { AuditCheck, SalesAuditReport } from "@/lib/sales-audit";

interface SearchResult {
  placeId: string;
  name: string;
  address: string;
  category: string | null;
  suggestedKeywords: string[];
}

interface RecentAudit {
  id: string;
  businessName: string;
  address: string | null;
  score: number;
  createdAt: string;
  createdByName: string | null;
}

interface Usage {
  paid: number;
  paidLimit: number;
}

const MAX_KEYWORDS = 3;

function scoreTone(score: number) {
  if (score >= 80) return { label: "Strong", ring: "#10b981", text: "text-emerald-700", bg: "bg-emerald-50" };
  if (score >= 60) return { label: "Needs some work", ring: "#f59e0b", text: "text-amber-700", bg: "bg-amber-50" };
  return { label: "Needs attention", ring: "#ef4444", text: "text-rose-700", bg: "bg-rose-50" };
}

function StatusIcon({ status }: { status: AuditCheck["status"] }) {
  if (status === "good") return <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" aria-label="Good" />;
  if (status === "warn") return <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0" aria-label="Could be better" />;
  return <XCircle className="w-5 h-5 text-rose-600 shrink-0" aria-label="Missing or weak" />;
}

function Report({ report, onPrint }: { report: SalesAuditReport; onPrint: () => void }) {
  const tone = scoreTone(report.score);
  const r = 52;
  const circ = 2 * Math.PI * r;
  const fixes = report.checks.filter((c) => c.status !== "good");
  const b = report.business;

  return (
    <article className="bg-white rounded-3xl border border-slate-200/90 shadow-2xs p-5 sm:p-8 space-y-8 print:space-y-4 print:border-0 print:shadow-none print:p-0 print:rounded-none">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 border-b border-slate-100 pb-6 print:pb-4">
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/tapgenie-icon.png" alt="TapGenie" className="w-11 h-11 object-contain" />
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-teal-700">TapGenie</div>
            <div className="text-lg font-black text-slate-900">Google Presence Audit</div>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="text-sm text-slate-500 font-medium">{formatDate(report.generatedAt)}</div>
          <button
            onClick={onPrint}
            className="print:hidden inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white hover:bg-slate-800"
          >
            <Download className="w-4 h-4" /> Download PDF
          </button>
        </div>
      </header>

      {/* Business + score */}
      <section className="grid gap-6 sm:grid-cols-[1fr_auto] items-center break-inside-avoid">
        <div className="space-y-2">
          <h2 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">{b.name}</h2>
          {b.category && <div className="text-sm font-bold text-teal-700">{b.category}</div>}
          <div className="flex items-start gap-1.5 text-sm text-slate-600">
            <MapPin className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{b.address}</span>
          </div>
          <div className="flex flex-wrap gap-3 pt-2">
            <div className="rounded-2xl bg-slate-50 px-4 py-3">
              <div className="text-xs font-bold uppercase text-slate-500">Rating</div>
              <div className="text-xl font-black text-slate-900 flex items-center gap-1">
                {b.rating !== null ? b.rating.toFixed(1) : "–"} <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
              </div>
            </div>
            <div className="rounded-2xl bg-slate-50 px-4 py-3">
              <div className="text-xs font-bold uppercase text-slate-500">Reviews</div>
              <div className="text-xl font-black text-slate-900">{b.reviewCount.toLocaleString("en-IN")}</div>
            </div>
            {report.areaAverage.rating !== null && (
              <div className="rounded-2xl bg-slate-50 px-4 py-3">
                <div className="text-xs font-bold uppercase text-slate-500">Nearby average</div>
                <div className="text-xl font-black text-slate-900">
                  {report.areaAverage.rating.toFixed(1)}★ · {report.areaAverage.reviewCount?.toLocaleString("en-IN")} reviews
                </div>
              </div>
            )}
          </div>
        </div>
        <div className={`flex flex-col items-center rounded-3xl ${tone.bg} px-8 py-5`}>
          <svg width="132" height="132" viewBox="0 0 132 132" role="img" aria-label={`Score ${report.score} out of 100`}>
            <circle cx="66" cy="66" r={r} stroke="#e2e8f0" strokeWidth="12" fill="none" />
            <circle
              cx="66" cy="66" r={r} stroke={tone.ring} strokeWidth="12" fill="none" strokeLinecap="round"
              strokeDasharray={circ} strokeDashoffset={circ * (1 - report.score / 100)} transform="rotate(-90 66 66)"
            />
            <text x="66" y="72" textAnchor="middle" fontSize="34" fontWeight="900" fill="#0f172a">{report.score}</text>
            <text x="66" y="92" textAnchor="middle" fontSize="12" fontWeight="700" fill="#64748b">/ 100</text>
          </svg>
          <div className={`mt-1 text-sm font-black ${tone.text}`}>{tone.label}</div>
        </div>
      </section>

      {/* Checks */}
      <section className="space-y-3">
        <h3 className="text-lg font-black text-slate-900 break-after-avoid">Profile check</h3>
        <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200">
          {report.checks.map((c) => (
            <li key={c.id} className="flex items-start gap-3 p-4 print:py-2 break-inside-avoid">
              <StatusIcon status={c.status} />
              <div className="flex-1 min-w-0">
                <div className="font-bold text-slate-900">{c.label}</div>
                <div className="text-sm text-slate-600">{c.detail}</div>
              </div>
              <div className="text-sm font-bold text-slate-500 whitespace-nowrap">
                {c.points}/{c.max}
              </div>
            </li>
          ))}
        </ul>
      </section>

      {/* Rankings */}
      {report.rankings.length > 0 && (
        <section className="space-y-3 break-inside-avoid">
          <h3 className="text-lg font-black text-slate-900 break-after-avoid">Where you show up on Google</h3>
          <div className="overflow-x-auto rounded-2xl border border-slate-200">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs font-bold uppercase text-slate-500">
                <tr>
                  <th className="p-3">Search</th>
                  <th className="p-3">Position</th>
                  <th className="p-3">Shown above you</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.rankings.map((k) => (
                  <tr key={k.keyword} className="break-inside-avoid">
                    <td className="p-3 print:py-2 font-semibold text-slate-900">&ldquo;{k.keyword}&rdquo;</td>
                    <td className="p-3 print:py-2">
                      {k.position === null ? (
                        <span className="font-bold text-rose-600">Not in top 20</span>
                      ) : (
                        <span className={`font-black ${k.position <= 3 ? "text-emerald-700" : k.position <= 10 ? "text-amber-600" : "text-rose-600"}`}>
                          #{k.position}
                        </span>
                      )}
                    </td>
                    <td className="p-3 print:py-2 text-slate-600">{k.ahead.length ? k.ahead.join(", ") : k.position === 1 ? "No one" : "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-slate-500">
            Approximate positions for someone searching near the business. Real results vary with where the customer is.
          </p>
        </section>
      )}

      {/* Competitors */}
      {report.competitors.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-lg font-black text-slate-900 break-after-avoid">You vs nearby competitors</h3>
          <div className="overflow-x-auto rounded-2xl border border-slate-200">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs font-bold uppercase text-slate-500">
                <tr>
                  <th className="p-3">Business</th>
                  <th className="p-3">Rating</th>
                  <th className="p-3">Reviews</th>
                  <th className="p-3">Distance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <tr className="bg-teal-50/70">
                  <td className="p-3 print:py-2 font-black text-teal-800">{b.name} (you)</td>
                  <td className="p-3 print:py-2 font-bold">{b.rating !== null ? `${b.rating.toFixed(1)}★` : "–"}</td>
                  <td className="p-3 print:py-2 font-bold">{b.reviewCount.toLocaleString("en-IN")}</td>
                  <td className="p-3 print:py-2">–</td>
                </tr>
                {report.competitors.map((c, i) => (
                  <tr key={`${c.name}-${i}`} className="break-inside-avoid">
                    <td className="p-3 print:py-2 font-semibold text-slate-900">{c.name}</td>
                    <td className="p-3 print:py-2">{c.rating !== null ? `${c.rating.toFixed(1)}★` : "–"}</td>
                    <td className="p-3 print:py-2">{c.reviewCount.toLocaleString("en-IN")}</td>
                    <td className="p-3 print:py-2">{c.distanceKm !== null ? `${c.distanceKm} km` : "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Fixes */}
      {fixes.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-lg font-black text-slate-900 flex items-center gap-2">
            <Wrench className="w-5 h-5 text-teal-700" /> How TapGenie fixes this
          </h3>
          <ul className="grid gap-3 sm:grid-cols-2">
            {fixes.map((c) => (
              <li key={c.id} className="rounded-2xl border border-teal-100 bg-teal-50/60 p-4 print:p-3 break-inside-avoid">
                <div className="text-sm font-black text-teal-900">{c.label}</div>
                <div className="text-sm text-slate-700 mt-1">{c.fix}</div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <footer className="border-t border-slate-100 pt-5 space-y-2 text-xs text-slate-500 break-inside-avoid">
        <p>
          Based on public Google data on {formatDate(report.generatedAt)}. Owner replies, Google posts and search insights
          aren&rsquo;t public. Connect your Google profile with TapGenie to see the full audit.
        </p>
        <p className="text-sm font-black text-slate-800">TapGenie · More reviews. Higher ranking. More customers.</p>
      </footer>
    </article>
  );
}

export default function SalesAuditClient() {
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<SearchResult[] | null>(null);
  const [selected, setSelected] = useState<SearchResult | null>(null);
  const [keywords, setKeywords] = useState<string[]>([]);
  const [newKeyword, setNewKeyword] = useState("");
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<SalesAuditReport | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [recent, setRecent] = useState<RecentAudit[]>([]);
  const [usage, setUsage] = useState<Usage | null>(null);

  const loadRecent = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/sales-audit");
      if (!res.ok) return;
      const json = await res.json();
      setRecent(json.audits || []);
      setUsage(json.usage || null);
    } catch {
      /* the list is optional */
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadRecent();
  }, [loadRecent]);

  async function search(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSearching(true);
    setResults(null);
    setSelected(null);
    try {
      const res = await fetch("/api/admin/sales-audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "search", query }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Search failed");
      setResults(json.results || []);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSearching(false);
    }
  }

  function pick(r: SearchResult) {
    setSelected(r);
    setKeywords(r.suggestedKeywords.slice(0, MAX_KEYWORDS));
    setReport(null);
    setNotice(null);
  }

  function addKeyword() {
    const k = newKeyword.replace(/\s+/g, " ").trim().toLowerCase();
    if (k.length < 2 || keywords.includes(k) || keywords.length >= MAX_KEYWORDS) return;
    setKeywords([...keywords, k]);
    setNewKeyword("");
  }

  async function run() {
    if (!selected) return;
    setError(null);
    setNotice(null);
    setRunning(true);
    try {
      const res = await fetch("/api/admin/sales-audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "run", placeId: selected.placeId, keywords }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Audit failed");
      setReport(json.report);
      if (json.reused) setNotice("Showing the audit from the last 24 hours for this business, so no new Google calls were used.");
      loadRecent();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setRunning(false);
    }
  }

  async function openAudit(id: string) {
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/sales-audit/${id}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Could not open the audit");
      setReport(json.report);
      setSelected(null);
      setResults(null);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setError((err as Error).message);
    }
  }

  function printReport() {
    if (!report) return;
    const old = document.title;
    document.title = `TapGenie audit - ${report.business.name}`;
    window.print();
    document.title = old;
  }

  return (
    <div className="space-y-6 print:space-y-0">
      <div className="print:hidden bg-white p-6 rounded-3xl border border-slate-200/90 shadow-2xs space-y-1">
        <h1 className="text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2">
          <FileSearch className="w-6 h-6 text-teal-700" /> Sales Audit
        </h1>
        <p className="text-sm text-slate-600">
          Audit any business&rsquo;s Google presence before a demo, then download it as a PDF. Uses public Google data,
          so the business doesn&rsquo;t need to connect anything.
        </p>
        {usage && (
          <p className="text-xs text-slate-500">
            Google paid-tier calls this month: {usage.paid} of {usage.paidLimit} (each new audit uses 2).
          </p>
        )}
      </div>

      <div className="print:hidden grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="bg-white p-6 rounded-3xl border border-slate-200/90 shadow-2xs space-y-5">
          <form onSubmit={search} className="space-y-2">
            <label htmlFor="audit-q" className="text-sm font-bold text-slate-800">
              1. Find the business
            </label>
            <div className="flex gap-2">
              <input
                id="audit-q"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Business name and city, e.g. Sri Krishna Sweets Chennai"
                className="flex-1 rounded-xl border border-slate-200 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
              <button
                type="submit"
                disabled={searching || query.trim().length < 3}
                className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-teal-700 disabled:opacity-50"
              >
                {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />} Search
              </button>
            </div>
          </form>

          {results && results.length === 0 && (
            <p className="text-sm text-slate-600">No businesses found. Check the spelling, or add the area or city.</p>
          )}
          {results && results.length > 0 && !selected && (
            <ul className="space-y-2">
              {results.map((r) => (
                <li key={r.placeId}>
                  <button
                    onClick={() => pick(r)}
                    className="w-full text-left rounded-2xl border border-slate-200 p-4 hover:border-teal-400 hover:bg-teal-50/50"
                  >
                    <div className="font-bold text-slate-900">{r.name}</div>
                    <div className="text-xs text-slate-500">{[r.category, r.address].filter(Boolean).join(" · ")}</div>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {selected && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-teal-200 bg-teal-50/60 p-4 flex items-start justify-between gap-3">
                <div>
                  <div className="font-black text-slate-900">{selected.name}</div>
                  <div className="text-xs text-slate-600">{selected.address}</div>
                </div>
                <button onClick={() => setSelected(null)} className="text-xs font-bold text-teal-700 hover:underline">
                  Change
                </button>
              </div>

              <div className="space-y-2">
                <div className="text-sm font-bold text-slate-800">2. Searches to check (up to {MAX_KEYWORDS})</div>
                <div className="flex flex-wrap gap-2">
                  {keywords.map((k) => (
                    <span key={k} className="inline-flex items-center gap-1 rounded-full bg-slate-100 pl-3 pr-1.5 py-1 text-sm font-semibold text-slate-800">
                      {k}
                      <button
                        onClick={() => setKeywords(keywords.filter((x) => x !== k))}
                        aria-label={`Remove ${k}`}
                        className="rounded-full p-0.5 hover:bg-slate-200"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  ))}
                </div>
                {keywords.length < MAX_KEYWORDS && (
                  <div className="flex gap-2">
                    <input
                      value={newKeyword}
                      onChange={(e) => setNewKeyword(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addKeyword();
                        }
                      }}
                      placeholder="e.g. sweet shop near me"
                      aria-label="Add a search phrase"
                      className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                    />
                    <button onClick={addKeyword} className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50">
                      <Plus className="w-4 h-4" /> Add
                    </button>
                  </div>
                )}
              </div>

              <button
                onClick={run}
                disabled={running || keywords.length === 0}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-black text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileSearch className="w-4 h-4" />}
                {running ? "Checking Google…" : "3. Run audit"}
              </button>
            </div>
          )}

          {error && <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-sm font-semibold text-rose-700">{error}</div>}
          {notice && <div className="rounded-xl bg-sky-50 border border-sky-200 p-3 text-sm text-sky-800">{notice}</div>}
        </div>

        <aside className="bg-white p-6 rounded-3xl border border-slate-200/90 shadow-2xs space-y-3 h-fit">
          <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
            <History className="w-4 h-4" /> Recent audits
          </h2>
          {recent.length === 0 ? (
            <p className="text-sm text-slate-500">No audits yet.</p>
          ) : (
            <ul className="space-y-1">
              {recent.map((a) => (
                <li key={a.id}>
                  <button onClick={() => openAudit(a.id)} className="w-full text-left rounded-xl p-2.5 hover:bg-slate-50">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-sm text-slate-900 truncate">{a.businessName}</span>
                      <span className={`text-xs font-black ${scoreTone(a.score).text}`}>{a.score}</span>
                    </div>
                    <div className="text-xs text-slate-500">
                      {formatDateTime(a.createdAt)}
                      {a.createdByName ? ` · ${a.createdByName}` : ""}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>
      </div>

      {report && <Report report={report} onPrint={printReport} />}
    </div>
  );
}
