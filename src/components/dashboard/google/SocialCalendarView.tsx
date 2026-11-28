"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  ImageOff,
  Loader2,
  Plus,
  RefreshCw,
  Send,
  Settings2,
  Sparkles,
  Trash2,
  Undo2,
  XCircle,
} from "lucide-react";

// ─── Types ─────────────────────────────────────────────────

interface CalendarPost {
  id: string;
  summary: string;
  status: string;
  source: string;
  mediaUrl: string | null;
  callToAction: string | null;
  actionUrl: string | null;
  scheduledAt: string | null;
  publishedAt: string | null;
  errorMessage: string | null;
  searchUrl: string | null;
}

interface AutoSettings {
  enabled: boolean;
  postDays: string[];
  postTime: string;
  requireApproval: boolean;
  topics: string[];
  callToAction: string | null;
  actionUrl: string | null;
  useOwnPhotos: boolean;
  extraInstructions: string | null;
  lastGeneratedWeek: string | null;
  lastError: string | null;
}

interface CalendarData {
  hasLocation: boolean;
  message?: string;
  location?: { id: string; title: string };
  isLiveGoogle: boolean;
  planAllowed: boolean;
  hasGeminiKey: boolean;
  schedulerConfigured: boolean;
  settings: AutoSettings;
  posts: CalendarPost[];
  photos: Array<{ id: string; url: string; thumbnailUrl: string }>;
  pendingApproval: number;
  failed: number;
}

// ─── Constants & helpers ───────────────────────────────────

const DAYS = [
  { id: "MON", label: "Mon" },
  { id: "TUE", label: "Tue" },
  { id: "WED", label: "Wed" },
  { id: "THU", label: "Thu" },
  { id: "FRI", label: "Fri" },
  { id: "SAT", label: "Sat" },
  { id: "SUN", label: "Sun" },
];

const TOPICS = [
  { id: "PRODUCT", label: "Products & services" },
  { id: "OFFER", label: "Visit invitations" },
  { id: "TIP", label: "Helpful tips" },
  { id: "UPDATE", label: "Business updates" },
  { id: "FESTIVAL", label: "Festival greetings" },
];

const CTA_OPTIONS = [
  { id: "", label: "No button" },
  { id: "CALL", label: "Call now" },
  { id: "LEARN_MORE", label: "Learn more" },
  { id: "BOOK", label: "Book" },
  { id: "ORDER", label: "Order online" },
  { id: "SHOP", label: "Shop" },
  { id: "SIGN_UP", label: "Sign up" },
];

const TZ = "Asia/Kolkata";
const dateKeyFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
const timeKeyFmt = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false });
const timeLabelFmt = new Intl.DateTimeFormat("en-IN", { timeZone: TZ, hour: "numeric", minute: "2-digit" });

function toDateKey(d: Date): string {
  return dateKeyFmt.format(d);
}
function toTimeKey(d: Date): string {
  return timeKeyFmt.format(d).replace(/^24:/, "00:");
}
function postMoment(p: CalendarPost): Date | null {
  const v = p.scheduledAt || p.publishedAt;
  return v ? new Date(v) : null;
}
function formatDateLabel(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-IN", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
  });
}
function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-IN", { timeZone: "UTC", month: "long", year: "numeric" });
}
function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
function weekLabel(weekStart: string): string {
  const [y, m, d] = weekStart.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-IN", { timeZone: "UTC", day: "numeric", month: "short" });
}

type StatusKey = "NEEDS_APPROVAL" | "SCHEDULED" | "POSTED" | "FAILED" | "MISSED" | "PUBLISHING" | "DRAFT";

const STATUS_STYLE: Record<StatusKey, { label: string; chip: string; dot: string }> = {
  NEEDS_APPROVAL: { label: "Needs approval", chip: "bg-amber-50 text-amber-800 border-amber-200", dot: "bg-amber-400" },
  SCHEDULED: { label: "Scheduled", chip: "bg-sky-50 text-sky-800 border-sky-200", dot: "bg-sky-500" },
  POSTED: { label: "Posted", chip: "bg-emerald-50 text-emerald-800 border-emerald-200", dot: "bg-emerald-500" },
  FAILED: { label: "Failed", chip: "bg-rose-50 text-rose-800 border-rose-200", dot: "bg-rose-500" },
  MISSED: { label: "Missed (not approved)", chip: "bg-slate-100 text-slate-500 border-slate-200", dot: "bg-slate-300" },
  PUBLISHING: { label: "Publishing…", chip: "bg-violet-50 text-violet-800 border-violet-200", dot: "bg-violet-500" },
  DRAFT: { label: "Draft", chip: "bg-slate-50 text-slate-700 border-slate-200", dot: "bg-slate-400" },
};

function statusOf(p: CalendarPost, now: number): StatusKey {
  if (p.status === "PUBLISHED") return "POSTED";
  if (p.status === "FAILED") return "FAILED";
  if (p.status === "PUBLISHING") return "PUBLISHING";
  if (p.status === "APPROVED") return "SCHEDULED";
  if (p.status === "GENERATED") {
    return p.scheduledAt && new Date(p.scheduledAt).getTime() < now ? "MISSED" : "NEEDS_APPROVAL";
  }
  return "DRAFT";
}

const EDITABLE = ["DRAFT", "GENERATED", "APPROVED", "FAILED"];

// ─── Component ─────────────────────────────────────────────

export default function SocialCalendarView({ locationId }: { locationId?: string }) {
  const [todayKey] = useState(() => toDateKey(new Date()));
  const [now, setNow] = useState(() => Date.now());
  const [month, setMonth] = useState(todayKey.slice(0, 7));
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [data, setData] = useState<CalendarData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: "ok" | "warn" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [settingsDraft, setSettingsDraft] = useState<AutoSettings | null>(null);
  const [edits, setEdits] = useState<Record<string, { summary: string; time: string; date: string; mediaUrl: string | null }>>({});
  const [newPost, setNewPost] = useState({ summary: "", time: "10:00", mediaUrl: null as string | null, callToAction: "", actionUrl: "" });

  const load = useCallback(async () => {
    try {
      const qs = new URLSearchParams({ month });
      if (locationId) qs.set("locationId", locationId);
      const res = await fetch(`/api/dashboard/google/auto-posts?${qs.toString()}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Could not load the calendar.");
      setLoadError(null);
      setNow(Date.now());
      setData(json);
      setSettingsDraft((prev) => prev ?? json.settings);
    } catch (err) {
      setLoadError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [month, locationId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(t);
  }, [notice]);

  const postsByDate = useMemo(() => {
    const map: Record<string, CalendarPost[]> = {};
    for (const p of data?.posts || []) {
      const m = postMoment(p);
      if (!m) continue;
      const key = toDateKey(m);
      (map[key] ||= []).push(p);
    }
    return map;
  }, [data]);

  const calendarCells = useMemo(() => {
    const [y, m] = month.split("-").map(Number);
    const first = new Date(Date.UTC(y, m - 1, 1));
    const lead = (first.getUTCDay() + 6) % 7;
    const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const cells: Array<string | null> = Array(lead).fill(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(`${month}-${String(d).padStart(2, "0")}`);
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [month]);

  async function call(
    key: string,
    url: string,
    method: string,
    body?: Record<string, unknown>
  ): Promise<boolean> {
    setBusy(key);
    setNotice(null);
    try {
      const res = await fetch(url, {
        method,
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify({ locationId: data?.location?.id, ...body }) : undefined,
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

  function editOf(p: CalendarPost) {
    const m = postMoment(p) || new Date();
    return edits[p.id] || { summary: p.summary, time: toTimeKey(m), date: toDateKey(m), mediaUrl: p.mediaUrl };
  }
  function setEdit(p: CalendarPost, patch: Partial<{ summary: string; time: string; date: string; mediaUrl: string | null }>) {
    setEdits((prev) => ({ ...prev, [p.id]: { ...editOf(p), ...patch } }));
  }
  function isDirty(p: CalendarPost) {
    const e = edits[p.id];
    if (!e) return false;
    const m = postMoment(p) || new Date();
    return e.summary !== p.summary || e.time !== toTimeKey(m) || e.date !== toDateKey(m) || e.mediaUrl !== p.mediaUrl;
  }
  async function savePost(p: CalendarPost, action?: string) {
    const e = editOf(p);
    const body: Record<string, unknown> = { action };
    if (isDirty(p) || action === "retry") {
      body.summary = e.summary;
      body.date = e.date;
      body.time = e.time;
      body.mediaUrl = e.mediaUrl;
    }
    const ok = await call(`${action || "save"}:${p.id}`, `/api/dashboard/google/auto-posts/${p.id}`, "PATCH", body);
    if (ok) setEdits((prev) => {
      const next = { ...prev };
      delete next[p.id];
      return next;
    });
  }

  // ─── Render ──────────────────────────────────────────────

  if (loading) {
    return (
      <div className="bg-white rounded-3xl border border-slate-200/90 shadow-2xs p-10 flex items-center justify-center gap-2 text-sm text-slate-500">
        <Loader2 className="w-4 h-4 animate-spin" /> Loading post calendar…
      </div>
    );
  }
  if (loadError || !data) {
    return (
      <div className="bg-white rounded-3xl border border-rose-200 p-6 text-sm text-rose-700 flex items-center justify-between gap-3">
        <span>{loadError || "Could not load the calendar."}</span>
        <button onClick={load} className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-bold cursor-pointer">
          Retry
        </button>
      </div>
    );
  }
  if (!data.hasLocation) {
    return (
      <div className="bg-white rounded-3xl border border-slate-200/90 p-6 text-sm text-slate-600">
        {data.message || "Connect Google first to schedule posts."}
      </div>
    );
  }

  const s = settingsDraft || data.settings;
  const dayPosts = (postsByDate[selectedDate] || []).sort(
    (a, b) => (postMoment(a)?.getTime() || 0) - (postMoment(b)?.getTime() || 0)
  );
  const canScheduleOnSelected = selectedDate >= todayKey;
  const firstPendingDate = (data.posts || [])
    .filter((p) => statusOf(p, now) === "NEEDS_APPROVAL")
    .map((p) => toDateKey(postMoment(p) as Date))
    .sort()[0];

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="bg-white rounded-3xl border border-slate-200/90 shadow-2xs p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-slate-900 flex items-center gap-2">
              <CalendarDays className="w-5 h-5 text-teal-600" /> Social Calendar
            </h2>
            <p className="text-xs text-slate-500">
              Weekly AI posts and your own scheduled posts for {data.location?.title}. Times are India time (IST).
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`px-2.5 py-1 rounded-full text-[11px] font-bold border whitespace-nowrap ${
                data.settings.enabled
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                  : "bg-slate-50 text-slate-500 border-slate-200"
              }`}
            >
              Auto posts {data.settings.enabled ? "ON" : "OFF"}
            </span>
            <button
              onClick={() => setShowSettings((v) => !v)}
              className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Settings2 className="w-3.5 h-3.5" /> Auto post settings
            </button>
          </div>
        </div>

        {/* Alerts */}
        {data.pendingApproval > 0 && (
          <div className="rounded-2xl bg-gradient-to-r from-violet-600 to-orange-500 text-white px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span className="text-sm font-bold flex items-center gap-2">
              <Clock className="w-4 h-4" /> {data.pendingApproval} post{data.pendingApproval === 1 ? "" : "s"} waiting for
              your approval
            </span>
            <div className="flex gap-2">
              {firstPendingDate && (
                <button
                  onClick={() => {
                    setMonth(firstPendingDate.slice(0, 7));
                    setSelectedDate(firstPendingDate);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-white/20 hover:bg-white/30 text-xs font-bold cursor-pointer"
                >
                  Review
                </button>
              )}
              <button
                disabled={busy !== null}
                onClick={() => call("approve_all", "/api/dashboard/google/auto-posts", "POST", { action: "approve_all" })}
                className="px-3 py-1.5 rounded-lg bg-white text-violet-700 text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {busy === "approve_all" ? "Approving…" : "Approve all"}
              </button>
            </div>
          </div>
        )}
        {data.failed > 0 && (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800 flex items-center gap-2">
            <XCircle className="w-4 h-4 shrink-0" />
            {data.failed} post{data.failed === 1 ? "" : "s"} failed in the last 2 weeks. Open the red days to see why and retry.
          </div>
        )}
        {!data.schedulerConfigured && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            Scheduled sending isn&apos;t switched on for this server yet, so scheduled posts won&apos;t go out on their own.
            &quot;Publish now&quot; still works.
          </div>
        )}
        {!data.hasGeminiKey && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            No Gemini API key is set, so AI can&apos;t write weekly posts. You can still schedule your own posts.
          </div>
        )}
        {!data.isLiveGoogle && (
          <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-600 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            Sandbox mode: posts are marked as posted here but are not sent to Google until you connect a real Google account.
          </div>
        )}
        {data.settings.enabled && data.settings.lastError && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" /> Last attempt to write posts: {data.settings.lastError}
          </div>
        )}
        {notice && (
          <div
            className={`rounded-2xl px-4 py-2.5 text-xs font-semibold flex items-center gap-2 ${
              notice.kind === "ok"
                ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                : notice.kind === "warn"
                  ? "bg-amber-50 text-amber-900 border border-amber-200"
                  : "bg-rose-50 text-rose-800 border border-rose-200"
            }`}
          >
            {notice.kind === "ok" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : notice.kind === "warn" ? (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            ) : (
              <XCircle className="w-4 h-4 shrink-0" />
            )}
            {notice.text}
          </div>
        )}
      </div>

      {/* Settings */}
      {showSettings && s && (
        <div className="bg-white rounded-3xl border border-slate-200/90 shadow-2xs p-5 space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-black text-slate-900">Automatic weekly posts</h3>
              <p className="text-xs text-slate-500">
                AI writes posts from your business details, products and photos. Nothing is invented: no fake prices or offers.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <span className="text-xs font-bold text-slate-700">{s.enabled ? "On" : "Off"}</span>
              <input
                type="checkbox"
                className="sr-only peer"
                checked={s.enabled}
                onChange={(e) => setSettingsDraft({ ...s, enabled: e.target.checked })}
              />
              <span className="w-10 h-6 rounded-full bg-slate-200 peer-checked:bg-teal-600 relative transition-colors after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:w-5 after:h-5 after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-4" />
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="space-y-2">
              <p className="text-xs font-bold text-slate-700">Post on these days ({s.postDays.length} a week)</p>
              <div className="flex flex-wrap gap-1.5">
                {DAYS.map((d) => {
                  const on = s.postDays.includes(d.id);
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() =>
                        setSettingsDraft({
                          ...s,
                          postDays: on ? s.postDays.filter((x) => x !== d.id) : [...s.postDays, d.id],
                        })
                      }
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                        on ? "bg-teal-600 text-white border-teal-600" : "bg-white text-slate-600 border-slate-200"
                      }`}
                    >
                      {d.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="space-y-2">
              <p className="text-xs font-bold text-slate-700">Posting time (IST)</p>
              <input
                type="time"
                value={s.postTime}
                onChange={(e) => setSettingsDraft({ ...s, postTime: e.target.value })}
                className="px-3 py-2 rounded-xl border border-slate-200 text-sm"
              />
            </div>

            <div className="space-y-2 md:col-span-2">
              <p className="text-xs font-bold text-slate-700">Kinds of posts</p>
              <div className="flex flex-wrap gap-1.5">
                {TOPICS.map((t) => {
                  const on = s.topics.includes(t.id);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() =>
                        setSettingsDraft({ ...s, topics: on ? s.topics.filter((x) => x !== t.id) : [...s.topics, t.id] })
                      }
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                        on ? "bg-slate-900 text-white border-slate-900" : "bg-white text-slate-600 border-slate-200"
                      }`}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-slate-400">
                Festival greetings cover fixed-date days (Pongal, Republic Day, Independence Day, Christmas…). For Diwali, Eid
                and other moving festivals, mention them in the instructions below.
              </p>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-bold text-slate-700">Button on each post</p>
              <select
                value={s.callToAction || ""}
                onChange={(e) => setSettingsDraft({ ...s, callToAction: e.target.value || null })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
              >
                {CTA_OPTIONS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
              {s.callToAction && s.callToAction !== "CALL" && (
                <input
                  type="url"
                  placeholder="https://your-website-or-order-link"
                  value={s.actionUrl || ""}
                  onChange={(e) => setSettingsDraft({ ...s, actionUrl: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              )}
              {s.callToAction === "CALL" && (
                <p className="text-[11px] text-slate-400">Uses the phone number on your Google profile.</p>
              )}
            </div>

            <div className="space-y-3">
              <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={s.requireApproval}
                  onChange={(e) => setSettingsDraft({ ...s, requireApproval: e.target.checked })}
                />
                <span>
                  <b>I approve each post before it goes live</b> (recommended). Unapproved posts are skipped.
                </span>
              </label>
              <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={s.useOwnPhotos}
                  onChange={(e) => setSettingsDraft({ ...s, useOwnPhotos: e.target.checked })}
                />
                <span>
                  Add one of my own Google photos to each post ({data.photos.length} available)
                </span>
              </label>
            </div>

            <div className="space-y-2 md:col-span-2">
              <p className="text-xs font-bold text-slate-700">Instructions for the AI (optional)</p>
              <textarea
                rows={3}
                maxLength={600}
                value={s.extraInstructions || ""}
                onChange={(e) => setSettingsDraft({ ...s, extraInstructions: e.target.value })}
                placeholder="e.g. Promote our new cricket bats. 10% off on Diwali week (1–7 Nov). Write in simple English, sometimes Tanglish."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-100">
            <p className="text-[11px] text-slate-400">
              {data.settings.lastGeneratedWeek
                ? `Posts written up to the week of ${weekLabel(data.settings.lastGeneratedWeek)}. New posts are written every week.`
                : "Turn it on and save: posts for this week and next are written right away."}
            </p>
            <div className="flex gap-2">
              <button
                disabled={busy !== null || !data.settings.enabled}
                title={data.settings.enabled ? "" : "Turn auto posts on and save first"}
                onClick={() => call("generate", "/api/dashboard/google/auto-posts", "POST", { action: "generate" })}
                className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {busy === "generate" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                Write missing posts now
              </button>
              <button
                disabled={busy !== null}
                onClick={async () => {
                  const ok = await call("settings", "/api/dashboard/google/auto-posts", "PUT", { ...s });
                  if (ok) setSettingsDraft(null);
                }}
                className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {busy === "settings" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                {busy === "settings" && s.enabled && !data.settings.enabled ? "Saving & writing posts…" : "Save settings"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Calendar + day panel */}
      <div className="grid grid-cols-1 2xl:grid-cols-12 gap-4 items-start">
        <div className="2xl:col-span-7 bg-white rounded-3xl border border-slate-200/90 shadow-2xs p-4 sm:p-5">
          <div className="flex items-center justify-between mb-4">
            <button
              onClick={() => setMonth(shiftMonth(month, -1))}
              aria-label="Previous month"
              className="w-8 h-8 rounded-full border border-slate-200 flex items-center justify-center hover:bg-slate-50 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-black text-slate-900">{monthLabel(month)}</h3>
              <button onClick={load} aria-label="Refresh" className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>
            <button
              onClick={() => setMonth(shiftMonth(month, 1))}
              aria-label="Next month"
              className="w-8 h-8 rounded-full border border-slate-200 flex items-center justify-center hover:bg-slate-50 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center">
            {DAYS.map((d) => (
              <div key={d.id} className="text-[10px] font-black uppercase tracking-wider text-slate-400 pb-1">
                {d.label}
              </div>
            ))}
            {calendarCells.map((key, i) => {
              if (!key) return <div key={`blank-${i}`} />;
              const posts = postsByDate[key] || [];
              const isToday = key === todayKey;
              const isSelected = key === selectedDate;
              return (
                <button
                  key={key}
                  aria-label={`${formatDateLabel(key)}${posts.length ? `, ${posts.length} post${posts.length === 1 ? "" : "s"}` : ""}`}
                  aria-pressed={isSelected}
                  onClick={() => setSelectedDate(key)}
                  className={`min-h-[64px] sm:min-h-[76px] rounded-xl border p-1 sm:p-1.5 text-left flex flex-col gap-1 cursor-pointer transition-colors ${
                    isSelected
                      ? "border-teal-500 bg-teal-50/60"
                      : "border-slate-100 hover:border-slate-300 hover:bg-slate-50"
                  }`}
                >
                  <span
                    className={`text-[11px] font-bold w-6 h-6 rounded-full flex items-center justify-center ${
                      isToday ? "bg-teal-600 text-white" : key < todayKey ? "text-slate-400" : "text-slate-700"
                    }`}
                  >
                    {Number(key.slice(8))}
                  </span>
                  <div className="flex flex-wrap gap-1">
                    {posts.slice(0, 3).map((p) => (
                      <span
                        key={p.id}
                        title={STATUS_STYLE[statusOf(p, now)].label}
                        className={`w-2.5 h-2.5 rounded-full ${STATUS_STYLE[statusOf(p, now)].dot}`}
                      />
                    ))}
                    {posts.length > 3 && <span className="text-[9px] font-bold text-slate-500">+{posts.length - 3}</span>}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap gap-3 mt-4 pt-3 border-t border-slate-100">
            {(["NEEDS_APPROVAL", "SCHEDULED", "POSTED", "FAILED", "MISSED"] as StatusKey[]).map((k) => (
              <span key={k} className="inline-flex items-center gap-1.5 text-[11px] text-slate-500">
                <span className={`w-2.5 h-2.5 rounded-full ${STATUS_STYLE[k].dot}`} /> {STATUS_STYLE[k].label}
              </span>
            ))}
          </div>
        </div>

        {/* Day panel */}
        <div className="2xl:col-span-5 bg-white rounded-3xl border border-slate-200/90 shadow-2xs p-4 sm:p-5 space-y-4">
          <div>
            <h3 className="text-sm font-black text-slate-900">{formatDateLabel(selectedDate)}</h3>
            <p className="text-[11px] text-slate-400">
              {dayPosts.length === 0 ? "No posts on this day." : `${dayPosts.length} post${dayPosts.length === 1 ? "" : "s"}`}
            </p>
          </div>

          {dayPosts.map((p) => {
            const st = statusOf(p, now);
            const style = STATUS_STYLE[st];
            const editable = EDITABLE.includes(p.status);
            const e = editOf(p);
            const m = postMoment(p);
            return (
              <div key={p.id} className="rounded-2xl border border-slate-200 p-3 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className={`px-2 py-0.5 rounded-md border text-[10px] font-black uppercase tracking-wide ${style.chip}`}>
                    {style.label}
                  </span>
                  <span className="text-[11px] text-slate-500 flex items-center gap-1">
                    {p.source === "AUTO" && <Sparkles className="w-3 h-3 text-violet-500" />}
                    {p.source === "AUTO" ? "AI draft" : "Written by you"}
                    {m && ` · ${timeLabelFmt.format(m)}`}
                  </span>
                </div>

                {p.errorMessage && st === "FAILED" && (
                  <p className="text-[11px] text-rose-700 bg-rose-50 border border-rose-100 rounded-lg px-2 py-1.5">
                    {p.errorMessage}
                  </p>
                )}

                {(editable ? e.mediaUrl : p.mediaUrl) && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={(editable ? e.mediaUrl : p.mediaUrl) as string} alt="" className="w-full h-36 object-cover rounded-xl" />
                )}

                {editable ? (
                  <>
                    <textarea
                      rows={5}
                      maxLength={1500}
                      value={e.summary}
                      onChange={(ev) => setEdit(p, { summary: ev.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs leading-relaxed"
                    />
                    <div className="flex items-center justify-between text-[10px] text-slate-400">
                      <span>{e.summary.length}/1500</span>
                      <span>Avoid phone numbers and links in the text; Google may reject them.</span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="date"
                        value={e.date}
                        min={todayKey}
                        onChange={(ev) => setEdit(p, { date: ev.target.value })}
                        className="px-2 py-1.5 rounded-lg border border-slate-200 text-xs"
                      />
                      <input
                        type="time"
                        value={e.time}
                        onChange={(ev) => setEdit(p, { time: ev.target.value })}
                        className="px-2 py-1.5 rounded-lg border border-slate-200 text-xs"
                      />
                    </div>

                    {data.photos.length > 0 && (
                      <PhotoPicker photos={data.photos} value={e.mediaUrl} onChange={(url) => setEdit(p, { mediaUrl: url })} />
                    )}

                    <div className="flex flex-wrap gap-2 pt-1">
                      {(p.status === "GENERATED" || p.status === "DRAFT") && st !== "MISSED" && (
                        <ActionButton busy={busy === `approve:${p.id}`} disabled={busy !== null} onClick={() => savePost(p, "approve")} primary>
                          <Check className="w-3.5 h-3.5" /> Approve
                        </ActionButton>
                      )}
                      {p.status === "APPROVED" && (
                        <ActionButton busy={busy === `unapprove:${p.id}`} disabled={busy !== null} onClick={() => savePost(p, "unapprove")}>
                          <Undo2 className="w-3.5 h-3.5" /> Back to draft
                        </ActionButton>
                      )}
                      {(st === "FAILED" || st === "MISSED") && (
                        <ActionButton busy={busy === `retry:${p.id}`} disabled={busy !== null} onClick={() => savePost(p, "retry")} primary>
                          <RefreshCw className="w-3.5 h-3.5" /> Reschedule at new time
                        </ActionButton>
                      )}
                      {isDirty(p) && (
                        <ActionButton busy={busy === `save:${p.id}`} disabled={busy !== null} onClick={() => savePost(p)}>
                          Save changes
                        </ActionButton>
                      )}
                      <ActionButton
                        busy={busy === `publish_now:${p.id}`}
                        disabled={busy !== null}
                        onClick={() => {
                          if (confirm("Publish this post to Google now?")) savePost(p, "publish_now");
                        }}
                      >
                        <Send className="w-3.5 h-3.5" /> Publish now
                      </ActionButton>
                      <ActionButton
                        busy={busy === `delete:${p.id}`}
                        disabled={busy !== null}
                        danger
                        onClick={() => {
                          if (confirm("Delete this post? This can't be undone.")) {
                            call(`delete:${p.id}`, `/api/dashboard/google/auto-posts/${p.id}`, "DELETE");
                          }
                        }}
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Delete
                      </ActionButton>
                    </div>
                  </>
                ) : (
                  <>
                    <p className="text-xs text-slate-800 leading-relaxed whitespace-pre-line">{p.summary}</p>
                    {p.searchUrl && (
                      <a
                        href={p.searchUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-bold text-teal-700 hover:underline"
                      >
                        View on Google <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </>
                )}
              </div>
            );
          })}

          {canScheduleOnSelected && (
            <div className="rounded-2xl border border-dashed border-slate-300 p-3 space-y-2">
              <p className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                <Plus className="w-3.5 h-3.5" /> Schedule your own post on this day
              </p>
              <textarea
                rows={4}
                maxLength={1500}
                value={newPost.summary}
                onChange={(e) => setNewPost({ ...newPost, summary: e.target.value })}
                placeholder="What do you want to tell customers?"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
              />
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="time"
                  value={newPost.time}
                  onChange={(e) => setNewPost({ ...newPost, time: e.target.value })}
                  className="px-2 py-1.5 rounded-lg border border-slate-200 text-xs"
                />
                <select
                  value={newPost.callToAction}
                  onChange={(e) => setNewPost({ ...newPost, callToAction: e.target.value })}
                  className="px-2 py-1.5 rounded-lg border border-slate-200 text-xs bg-white"
                >
                  {CTA_OPTIONS.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              {newPost.callToAction && newPost.callToAction !== "CALL" && (
                <input
                  type="url"
                  placeholder="https://link-for-the-button"
                  value={newPost.actionUrl}
                  onChange={(e) => setNewPost({ ...newPost, actionUrl: e.target.value })}
                  className="w-full px-2 py-1.5 rounded-lg border border-slate-200 text-xs"
                />
              )}
              {data.photos.length > 0 && (
                <PhotoPicker photos={data.photos} value={newPost.mediaUrl} onChange={(url) => setNewPost({ ...newPost, mediaUrl: url })} />
              )}
              <ActionButton
                primary
                busy={busy === "schedule"}
                disabled={busy !== null || newPost.summary.trim().length < 10}
                onClick={async () => {
                  const ok = await call("schedule", "/api/dashboard/google/auto-posts", "POST", {
                    action: "schedule",
                    summary: newPost.summary,
                    date: selectedDate,
                    time: newPost.time,
                    mediaUrl: newPost.mediaUrl,
                    callToAction: newPost.callToAction || null,
                    actionUrl: newPost.actionUrl,
                  });
                  if (ok) setNewPost({ summary: "", time: "10:00", mediaUrl: null, callToAction: "", actionUrl: "" });
                }}
              >
                <CalendarDays className="w-3.5 h-3.5" /> Schedule post
              </ActionButton>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Small parts ───────────────────────────────────────────

function ActionButton({
  children,
  onClick,
  busy,
  disabled,
  primary,
  danger,
}: {
  children: React.ReactNode;
  onClick: () => void;
  busy?: boolean;
  disabled?: boolean;
  primary?: boolean;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
        primary
          ? "bg-teal-600 hover:bg-teal-700 text-white"
          : danger
            ? "border border-rose-200 text-rose-700 hover:bg-rose-50"
            : "border border-slate-200 text-slate-700 hover:bg-slate-50"
      }`}
    >
      {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
      {children}
    </button>
  );
}

function PhotoPicker({
  photos,
  value,
  onChange,
}: {
  photos: Array<{ id: string; url: string; thumbnailUrl: string }>;
  value: string | null;
  onChange: (url: string | null) => void;
}) {
  return (
    <div className="space-y-1">
      <p className="text-[11px] font-bold text-slate-500">Photo</p>
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => onChange(null)}
          className={`w-12 h-12 shrink-0 rounded-lg border flex items-center justify-center cursor-pointer ${
            value === null ? "border-teal-500 ring-2 ring-teal-200" : "border-slate-200"
          }`}
          title="No photo"
        >
          <ImageOff className="w-4 h-4 text-slate-400" />
        </button>
        {photos.map((ph) => (
          <button
            key={ph.id}
            type="button"
            onClick={() => onChange(ph.url)}
            className={`w-12 h-12 shrink-0 rounded-lg overflow-hidden border cursor-pointer ${
              value === ph.url ? "border-teal-500 ring-2 ring-teal-200" : "border-slate-200"
            }`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={ph.thumbnailUrl} alt="" className="w-full h-full object-cover" />
          </button>
        ))}
      </div>
    </div>
  );
}
