"use client";

import React, { useState, useEffect } from "react";
import {
  ShieldCheck,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  ArrowUpRight,
  TrendingUp,
  TrendingDown,
  Minus,
  Sparkles,
  ArrowRight,
  Sliders,
  Calendar,
  MessageSquare,
  Camera,
  ExternalLink,
} from "lucide-react";

interface AuditCheckItem {
  id: string;
  title: string;
  category: "PROFILE" | "CONTENT" | "ENGAGEMENT";
  status: "PASS" | "WARN" | "FAIL";
  score: number;
  maxScore: number;
  details: string;
  fixAction?: string;
}

interface FixSuggestion {
  id: string;
  title: string;
  fixAction: string;
  priority: "HIGH" | "MEDIUM" | "LOW";
}

interface ProfileAuditViewProps {
  locationId?: string;
  onNavigateTab?: (tab: string) => void;
}

export default function ProfileAuditView({ locationId, onNavigateTab }: ProfileAuditViewProps) {
  const [loading, setLoading] = useState(true);
  const [isRunningAudit, setIsRunningAudit] = useState(false);
  const [auditData, setAuditData] = useState<{
    overallScore: number;
    previousScore: number | null;
    scoreDelta: number | null;
    checks: AuditCheckItem[];
    fixSuggestions: FixSuggestion[];
    auditedAt: string;
    locationTitle?: string;
  } | null>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [activeCategory, setActiveCategory] = useState<string>("ALL");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const fetchAudit = async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const url = locationId
        ? `/api/dashboard/google/audit?locationId=${encodeURIComponent(locationId)}`
        : "/api/dashboard/google/audit";
      const res = await fetch(url);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load audit");

      if (data.audit) {
        setAuditData({
          overallScore: data.audit.overallScore,
          previousScore: data.audit.previousScore,
          scoreDelta: data.audit.scoreDelta,
          checks: (data.audit.checksJson as AuditCheckItem[]) || [],
          fixSuggestions: (data.audit.fixSuggestions as FixSuggestion[]) || [],
          auditedAt: data.audit.auditedAt,
          locationTitle: data.location?.title,
        });
      }
      setHistory(data.history || []);
    } catch (err: any) {
      setErrorMessage(err.message || "Failed to load profile audit.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAudit();
  }, [locationId]);

  const handleRunAudit = async () => {
    setIsRunningAudit(true);
    setErrorMessage(null);
    try {
      const res = await fetch("/api/dashboard/google/audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locationId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to execute audit");

      if (data.result) {
        setAuditData({
          overallScore: data.result.overallScore,
          previousScore: data.result.previousScore,
          scoreDelta: data.result.scoreDelta,
          checks: data.result.checks,
          fixSuggestions: data.result.fixSuggestions,
          auditedAt: data.result.auditedAt,
          locationTitle: data.result.locationTitle,
        });
        // refresh history
        fetchAudit();
      }
    } catch (err: any) {
      setErrorMessage(err.message || "Failed to execute audit.");
    } finally {
      setIsRunningAudit(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-surface rounded-card border border-line shadow-card p-12 text-center space-y-3">
        <RefreshCw className="w-8 h-8 text-teal-600 animate-spin mx-auto" />
        <p className="text-sm font-semibold text-ink">Auditing Google Business Profile...</p>
        <p className="text-xs text-ink-subtle">Inspecting 13 profile dimensions, photos, hours & engagement.</p>
      </div>
    );
  }

  const score = auditData?.overallScore ?? 0;
  const scoreDelta = auditData?.scoreDelta;
  const checks = auditData?.checks ?? [];
  const fixSuggestions = auditData?.fixSuggestions ?? [];

  const scoreColor =
    score >= 80
      ? "text-emerald-600"
      : score >= 60
      ? "text-amber-500"
      : "text-rose-600";

  const scoreBadgeBg =
    score >= 80
      ? "bg-emerald-50 text-emerald-800 border-emerald-200"
      : score >= 60
      ? "bg-amber-50 text-amber-800 border-amber-200"
      : "bg-rose-50 text-rose-800 border-rose-200";

  const filteredChecks = checks.filter((c) => {
    if (activeCategory === "ALL") return true;
    if (activeCategory === "NEEDS_FIX") return c.status !== "PASS";
    return c.category === activeCategory;
  });

  const passedCount = checks.filter((c) => c.status === "PASS").length;
  const warnCount = checks.filter((c) => c.status === "WARN").length;
  const failCount = checks.filter((c) => c.status === "FAIL").length;

  return (
    <div className="space-y-6">
      {/* Header & Score Gauge Card */}
      <div className="bg-surface rounded-card border border-line shadow-card p-6 sm:p-7 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-line pb-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-card bg-teal-50 text-teal-600 flex items-center justify-center font-semibold">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-semibold text-ink">
                  Google Profile Completeness Audit
                </h2>
                <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-surface-muted text-ink-muted">
                  READ-ONLY ANALYSIS
                </span>
              </div>
              <p className="text-xs text-ink-subtle mt-0.5">
                Evaluates search ranking factors, metadata completeness, and customer engagement signals.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isRunningAudit}
            onClick={handleRunAudit}
            className="px-4 py-2 bg-primary hover:bg-primary-hover text-white rounded-control text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-all active:scale-98 disabled:opacity-50 self-start sm:self-auto"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRunningAudit ? "animate-spin" : ""}`} />
            <span>{isRunningAudit ? "Analyzing Profile..." : "Re-run Audit"}</span>
          </button>
        </div>

        {errorMessage && (
          <div className="p-4 bg-rose-50 border border-rose-200 text-rose-800 text-xs rounded-card flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Hero Score Display */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
          {/* Score Badge */}
          <div className="md:col-span-5 flex flex-col items-center justify-center p-6 bg-surface-muted/70 rounded-card border border-line text-center">
            <div className="relative flex items-center justify-center">
              <div className="w-32 h-32 rounded-full border-8 border-line flex flex-col items-center justify-center bg-surface shadow-card">
                <span className={`text-4xl font-semibold ${scoreColor} tracking-tight`}>
                  {score}
                </span>
                <span className="text-xs font-semibold text-ink-subtle -mt-1">
                  / 100 PTS
                </span>
              </div>
            </div>

            <div className="mt-4 flex items-center gap-2">
              <span className={`text-xs font-semibold px-3 py-1 rounded-full border ${scoreBadgeBg}`}>
                {score >= 80 ? "Excellent Profile" : score >= 60 ? "Good — Needs Improvement" : "Critical Fixes Needed"}
              </span>

              {typeof scoreDelta === "number" && scoreDelta !== 0 && (
                <span
                  className={`text-xs font-semibold px-2.5 py-1 rounded-full inline-flex items-center gap-1 ${
                    scoreDelta > 0
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-rose-100 text-rose-800"
                  }`}
                >
                  {scoreDelta > 0 ? (
                    <TrendingUp className="w-3.5 h-3.5" />
                  ) : (
                    <TrendingDown className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {scoreDelta > 0 ? `+${scoreDelta}` : scoreDelta} pts
                  </span>
                </span>
              )}
            </div>

            <p className="text-xs text-ink-subtle mt-2">
              Last audited:{" "}
              {auditData?.auditedAt
                ? new Date(auditData.auditedAt).toLocaleDateString("en-US", {
                    month: "short",
                    day: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })
                : "Just now"}
            </p>
          </div>

          {/* Breakdown summary */}
          <div className="md:col-span-7 space-y-4">
            <div className="grid grid-cols-3 gap-3">
              <div className="p-3.5 bg-emerald-50/70 border border-emerald-100 rounded-card text-center">
                <div className="text-xl font-semibold text-emerald-700">{passedCount}</div>
                <div className="text-xs font-semibold text-emerald-800">Passed</div>
              </div>
              <div className="p-3.5 bg-amber-50/70 border border-amber-100 rounded-card text-center">
                <div className="text-xl font-semibold text-amber-700">{warnCount}</div>
                <div className="text-xs font-semibold text-amber-800">Optimizations</div>
              </div>
              <div className="p-3.5 bg-rose-50/70 border border-rose-100 rounded-card text-center">
                <div className="text-xl font-semibold text-rose-700">{failCount}</div>
                <div className="text-xs font-semibold text-rose-800">Missing Critical</div>
              </div>
            </div>

            <p className="text-xs text-ink-muted leading-relaxed">
              Google algorithms reward complete, active profiles with higher local search map rankings. Complete the recommended fixes below to increase your profile strength.
            </p>

            {history.length > 1 && (
              <div className="pt-2 border-t border-line flex items-center gap-2 overflow-x-auto text-xs text-ink-muted">
                <span className="font-semibold text-ink shrink-0">Score History:</span>
                {history.slice(0, 5).map((h, i) => (
                  <span
                    key={h.id || i}
                    className="px-2 py-0.5 rounded-md bg-surface-muted font-mono text-xs text-ink whitespace-nowrap"
                  >
                    {new Date(h.auditedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}:{" "}
                    <strong>{h.overallScore}</strong>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Actionable What to Fix List */}
      {fixSuggestions.length > 0 && (
        <div className="bg-surface rounded-card border border-line shadow-card p-6 sm:p-7 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-500" />
              <h3 className="text-sm font-semibold text-ink">
                Recommended Fixes ({fixSuggestions.length})
              </h3>
            </div>
            <span className="text-xs text-ink-subtle">
              Ranked by local SEO impact
            </span>
          </div>

          <div className="space-y-2.5">
            {fixSuggestions.map((fix) => {
              const isHigh = fix.priority === "HIGH";
              return (
                <div
                  key={fix.id}
                  className={`p-4 rounded-card border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    isHigh
                      ? "bg-rose-50/40 border-rose-100"
                      : "bg-surface-muted/70 border-line"
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-xs font-semibold px-2 py-0.5 rounded-md ${
                          isHigh
                            ? "bg-rose-100 text-rose-800"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {isHigh ? "High Impact" : "Medium Impact"}
                      </span>
                      <h4 className="text-xs font-semibold text-ink">{fix.title}</h4>
                    </div>
                    <p className="text-xs text-ink-muted">{fix.fixAction}</p>
                  </div>

                  <div className="shrink-0 flex items-center gap-2">
                    {fix.id === "review_reply_rate" && onNavigateTab && (
                      <button
                        type="button"
                        onClick={() => onNavigateTab("reviews")}
                        className="px-3 py-1.5 bg-teal-600 hover:bg-teal-700 text-white rounded-control text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-all"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>Reply in Reviews</span>
                      </button>
                    )}

                    {fix.id === "post_recency" && onNavigateTab && (
                      <button
                        type="button"
                        onClick={() => onNavigateTab("posts")}
                        className="px-3 py-1.5 bg-teal-600 hover:bg-teal-700 text-white rounded-control text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-all"
                      >
                        <ArrowUpRight className="w-3.5 h-3.5" />
                        <span>Create Post</span>
                      </button>
                    )}

                    {fix.id === "photo_count" && onNavigateTab && (
                      <button
                        type="button"
                        onClick={() => onNavigateTab("photos")}
                        className="px-3 py-1.5 bg-teal-600 hover:bg-teal-700 text-white rounded-control text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-all"
                      >
                        <Camera className="w-3.5 h-3.5" />
                        <span>Upload Photos</span>
                      </button>
                    )}

                    {["description", "secondary_categories", "services", "regular_hours", "special_hours", "phone", "website"].includes(fix.id) && onNavigateTab && (
                      <button
                        type="button"
                        onClick={() => onNavigateTab("editor")}
                        className="px-3 py-1.5 bg-primary hover:bg-primary-hover text-white rounded-control text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-all"
                      >
                        <Sliders className="w-3.5 h-3.5" />
                        <span>Fix in Editor</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Detailed 13-Check Inspection Breakdown */}
      <div className="bg-surface rounded-card border border-line shadow-card p-6 sm:p-7 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-line pb-3">
          <h3 className="text-sm font-semibold text-ink">
            All 13 Audit Checks Breakdown
          </h3>

          <div className="flex items-center gap-1 overflow-x-auto">
            {[
              { id: "ALL", label: "All Checks" },
              { id: "NEEDS_FIX", label: `Needs Attention (${warnCount + failCount})` },
              { id: "PROFILE", label: "Profile" },
              { id: "CONTENT", label: "Content" },
              { id: "ENGAGEMENT", label: "Engagement" },
            ].map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategory(cat.id)}
                className={`px-3 py-1.5 rounded-control text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                  activeCategory === cat.id
                    ? "bg-primary text-white shadow-card"
                    : "text-ink-muted hover:bg-surface-muted"
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
        </div>

        <div className="divide-y divide-line">
          {filteredChecks.map((item) => {
            const isPass = item.status === "PASS";
            const isWarn = item.status === "WARN";
            return (
              <div key={item.id} className="py-3.5 flex items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="mt-0.5">
                    {isPass ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    ) : isWarn ? (
                      <AlertTriangle className="w-4 h-4 text-amber-500" />
                    ) : (
                      <XCircle className="w-4 h-4 text-rose-500" />
                    )}
                  </div>
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-ink">{item.title}</span>
                      <span className="text-xs font-semibold px-2 py-0.2 rounded-full bg-surface-muted text-ink-muted">
                        {item.category}
                      </span>
                    </div>
                    <p className="text-xs text-ink-muted">{item.details}</p>
                    {item.fixAction && (
                      <p className="text-xs text-amber-800 font-medium pt-0.5">
                        &rarr; Fix: {item.fixAction}
                      </p>
                    )}
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <span
                    className={`text-xs font-semibold px-2.5 py-1 rounded-control ${
                      isPass
                        ? "bg-emerald-50 text-emerald-700"
                        : isWarn
                        ? "bg-amber-50 text-amber-800"
                        : "bg-rose-50 text-rose-700"
                    }`}
                  >
                    {item.score} / {item.maxScore}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
