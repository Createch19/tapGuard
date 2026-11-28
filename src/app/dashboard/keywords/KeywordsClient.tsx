"use client";

import React, { useState } from "react";
import {
  Tag,
  Save,
  CheckCircle,
  Sparkles,
  Smartphone,
  RefreshCw,
  Copy,
  Plus,
  X,
  Languages,
  Sliders,
  ExternalLink,
  MessageSquare,
  AlertCircle,
  Lock,
  ArrowRight,
  MapPin,
  Flame,
  Zap,
  TrendingUp,
  Check,
  Edit3,
  Compass,
} from "lucide-react";
import { SUPPORTED_LANGUAGES, SupportedLanguage } from "@/lib/sentence-generator";
import { MAX_PICKED_ASPECTS, MAX_REVIEW_ASPECTS, getReviewAspects } from "@/lib/review-aspects";

export interface LocationSuggestionItem {
  keyword: string;
  type: "TRENDING" | "LOCAL_GEO" | "HIGH_INTENT";
  tag: string;
  searchIntent: string;
}

interface KeywordsClientProps {
  tenant: {
    id: string;
    name: string;
    plan: string;
    businessType?: string | null;
    googleReviewUrl?: string | null;
    primaryColor: string;
    logoUrl?: string | null;
    isPlanAllowed: boolean;
  };
  initialConfig: {
    isEnabled: boolean;
    primaryLanguage: SupportedLanguage;
    enabledLanguages: string[];
    keywords: string[];
    customSentences: string[];
    tone: "CASUAL" | "ENTHUSIASTIC" | "SHORT" | "DETAILED";
    presets: string[];
    businessDescription: string;
    detectedLocation?: string | null;
  };
}

const TONE_OPTIONS: {
  value: "CASUAL" | "ENTHUSIASTIC" | "SHORT" | "DETAILED";
  label: string;
  desc: string;
}[] = [
  {
    value: "CASUAL",
    label: "Casual & Authentic",
    desc: "Two or three natural, everyday sentences",
  },
  {
    value: "ENTHUSIASTIC",
    label: "Enthusiastic & Hype",
    desc: "Warm and happy, without sounding like an advert",
  },
  {
    value: "SHORT",
    label: "Short & Punchy",
    desc: "One or two short sentences",
  },
  {
    value: "DETAILED",
    label: "Detailed Experience",
    desc: "Three or four sentences about the picked points",
  },
];

export default function KeywordsClient({ tenant, initialConfig }: KeywordsClientProps) {
  const [isEnabled, setIsEnabled] = useState(initialConfig.isEnabled);
  const [primaryLanguage, setPrimaryLanguage] = useState<SupportedLanguage>(
    initialConfig.primaryLanguage
  );
  const [enabledLanguages, setEnabledLanguages] = useState<string[]>(
    initialConfig.enabledLanguages
  );
  const [keywords, setKeywords] = useState<string[]>(initialConfig.keywords);
  const [keywordInput, setKeywordInput] = useState("");
  const [tone, setTone] = useState<"CASUAL" | "ENTHUSIASTIC" | "SHORT" | "DETAILED">(
    initialConfig.tone
  );
  // Saved for backwards compatibility; customers no longer see these sentences.
  const [customSentences] = useState<string[]>(initialConfig.customSentences);
  const [businessDescription, setBusinessDescription] = useState(initialConfig.businessDescription);

  // Live customer preview state
  const [simLanguage, setSimLanguage] = useState<SupportedLanguage>(
    initialConfig.primaryLanguage
  );
  const [simPicks, setSimPicks] = useState<string[]>([]);
  const [simDraft, setSimDraft] = useState("");
  const [simDraftSource, setSimDraftSource] = useState<"ai" | "basic" | "">("");
  const [isSimDrafting, setIsSimDrafting] = useState(false);
  const [simCopied, setSimCopied] = useState(false);

  // Status & loading
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  // AI Location & City Trending Keywords state
  const [serviceLocation, setServiceLocation] = useState(
    initialConfig.detectedLocation || ""
  );
  const [tempLocationInput, setTempLocationInput] = useState(
    initialConfig.detectedLocation || ""
  );
  const [isEditingLocation, setIsEditingLocation] = useState(false);
  const [locationSuggestions, setLocationSuggestions] = useState<LocationSuggestionItem[]>([]);
  const [isFetchingLocationKw, setIsFetchingLocationKw] = useState(false);
  const [locationFilter, setLocationFilter] = useState<"ALL" | "TRENDING" | "LOCAL_GEO" | "HIGH_INTENT">("ALL");
  const [locationSuccessMsg, setLocationSuccessMsg] = useState("");
  const [locationErrorMsg, setLocationErrorMsg] = useState("");

  const handleAddKeyword = (kwToAdd?: string) => {
    const target = (kwToAdd || keywordInput).trim().toLowerCase();
    if (!target) return;
    if (keywords.includes(target)) {
      setKeywordInput("");
      return;
    }
    const updated = [...keywords, target];
    setKeywords(updated);
    setKeywordInput("");
  };

  const handleRemoveKeyword = (indexToRemove: number) => {
    const updated = keywords.filter((_, i) => i !== indexToRemove);
    setKeywords(updated);
  };

  const handleAddMultipleKeywords = (kws: string[]) => {
    const toAdd = kws
      .map((k) => k.trim().toLowerCase())
      .filter((k) => k && !keywords.includes(k));
    if (toAdd.length === 0) return;
    const updated = [...keywords, ...toAdd];
    setKeywords(updated);
  };

  const handleFetchLocationKeywords = async (locOverride?: string) => {
    setIsFetchingLocationKw(true);
    setLocationSuccessMsg("");
    setLocationErrorMsg("");
    setErrorMessage("");
    try {
      const locToUse = (locOverride !== undefined ? locOverride : serviceLocation) || initialConfig.detectedLocation || "";
      const res = await fetch("/api/dashboard/keywords/suggest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          serviceLocation: locToUse,
          existingKeywords: keywords,
        }),
      });
      const data = await res.json();
      if (data.success && Array.isArray(data.suggestions)) {
        setLocationSuggestions(data.suggestions);
        if (data.serviceLocation && !serviceLocation) {
          setServiceLocation(data.serviceLocation);
          setTempLocationInput(data.serviceLocation);
        }
        setLocationSuccessMsg(
          `Discovered ${data.suggestions.length} high-intent local & trending keywords for ${data.serviceLocation || "your area"}!`
        );
      } else {
        const err = data.error || "Failed to fetch location keywords.";
        setLocationErrorMsg(err);
        setErrorMessage(err);
      }
    } catch (e) {
      console.error("Location keyword fetch error:", e);
      const err = "Could not load location keywords. Please check your connection.";
      setLocationErrorMsg(err);
      setErrorMessage(err);
    } finally {
      setIsFetchingLocationKw(false);
    }
  };

  const handleToggleLanguage = (code: string) => {
    let updated: string[];
    if (enabledLanguages.includes(code)) {
      if (enabledLanguages.length === 1) return; // Keep at least one
      updated = enabledLanguages.filter((l) => l !== code);
    } else {
      updated = [...enabledLanguages, code];
    }
    setEnabledLanguages(updated);

    // If active preview language was disabled, reset it
    if (!updated.includes(simLanguage)) {
      setSimLanguage((updated[0] as SupportedLanguage) || "EN");
    }
  };

  // Options customers will see (same rules as the live review page)
  const previewAspects = getReviewAspects(keywords);

  const toggleSimPick = (aspect: string) => {
    setSimPicks((prev) =>
      prev.includes(aspect)
        ? prev.filter((a) => a !== aspect)
        : prev.length >= MAX_PICKED_ASPECTS
          ? prev
          : [...prev, aspect]
    );
  };

  const handlePreviewDraft = async () => {
    if (simPicks.length === 0) return;
    setIsSimDrafting(true);
    setErrorMessage("");
    try {
      const res = await fetch("/api/dashboard/keywords/draft-preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          aspects: simPicks,
          language: simLanguage,
          tone,
          businessDescription,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.draft) {
        setSimDraft(data.draft);
        setSimCopied(false);
        setSimDraftSource(data.source === "ai" ? "ai" : "basic");
      } else {
        setErrorMessage(data.error || "Could not write a preview draft.");
      }
    } catch {
      setErrorMessage("Could not write a preview draft. Please check your connection.");
    } finally {
      setIsSimDrafting(false);
    }
  };

  const handleCopySimDraft = async () => {
    if (!simDraft) return;
    try {
      await navigator.clipboard.writeText(simDraft);
      setSimCopied(true);
      setTimeout(() => setSimCopied(false), 2500);
    } catch {
      setErrorMessage("Could not copy. Select the text and copy it manually.");
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setSaveSuccess(false);
    setErrorMessage("");

    try {
      const res = await fetch("/api/dashboard/keywords", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          isEnabled,
          primaryLanguage,
          enabledLanguages,
          keywords,
          customSentences,
          tone,
          businessDescription,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to save keywords");
      }

      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 4000);
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error ? err.message : "Error saving keyword configuration"
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200 shadow-xs">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <div className="p-2 bg-teal-50 text-teal-700 rounded-xl">
              <Tag className="w-5 h-5" />
            </div>
            <h1 className="text-xl font-bold text-slate-900">
              Review Keywords & Local SEO
            </h1>
            <span className="px-2.5 py-0.5 text-xs font-semibold rounded-full bg-teal-100 text-teal-800">
              {isEnabled ? "Active on Gate" : "Disabled"}
            </span>
          </div>
          <p className="text-sm text-slate-500 max-w-2xl">
            Boost your Google Maps and local search rank. When customers rate 4–5
            stars, TapGenie suggests ready-to-copy, non-repeating sentences containing
            your high-value keywords in English, Tanglish, and regional languages.
          </p>
        </div>

        <button
          type="button"
          onClick={handleSave}
          disabled={isSaving}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-teal-600 hover:bg-teal-700 active:scale-98 text-white text-sm font-semibold rounded-xl shadow-xs transition-all disabled:opacity-50 shrink-0 cursor-pointer"
        >
          {isSaving ? (
            <>
              <RefreshCw className="w-4 h-4 animate-spin" />
              <span>Saving...</span>
            </>
          ) : (
            <>
              <Save className="w-4 h-4" />
              <span>Save Changes</span>
            </>
          )}
        </button>
      </div>

      {/* Save Success Banner */}
      {saveSuccess && (
        <div className="flex items-center gap-2 p-4 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-sm font-medium animate-in fade-in duration-200">
          <CheckCircle className="w-5 h-5 text-emerald-600 shrink-0" />
          <span>Keyword settings and review templates saved successfully!</span>
        </div>
      )}

      {/* Error Alert */}
      {errorMessage && (
        <div className="flex items-center gap-2 p-4 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-sm font-medium">
          <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Pro Plan Locked Notice */}
      {!tenant.isPlanAllowed && (
        <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-200/90 text-amber-950 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 animate-in fade-in">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0 mt-0.5">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <strong className="text-sm font-bold">Pro & Enterprise Feature</strong>
                <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 bg-amber-200 text-amber-900 rounded-md">
                  Current: {tenant.plan}
                </span>
              </div>
              <p className="text-xs text-amber-800/90 mt-1 leading-relaxed">
                Smart Keyword SEO Reviews are available on <strong>Pro</strong> and <strong>Enterprise</strong> plans. Upgrade your plan to activate keyword reviews on your customer gateway.
              </p>
            </div>
          </div>
          <a
            href="/dashboard/subscription"
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-amber-700 hover:bg-amber-800 text-white text-xs font-bold rounded-xl shrink-0 transition-colors shadow-xs"
          >
            <span>Upgrade to Pro</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </a>
        </div>
      )}

      {/* Main Grid: Settings (Left) + Interactive Mobile Simulator (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Configuration Controls */}
        <div className="lg:col-span-7 space-y-6">
          {/* Section 1: Activation Toggle & Tone */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-5">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold text-slate-900">
                    Smart Keyword Suggestions
                  </h3>
                  {!tenant.isPlanAllowed && (
                    <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 inline-flex items-center gap-1">
                      <Lock className="w-2.5 h-2.5" /> Pro Plan
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500">
                  Enable suggested review sentences on 4–5 star ratings
                </p>
              </div>
              <label className={`relative inline-flex items-center ${tenant.isPlanAllowed ? "cursor-pointer" : "opacity-60 cursor-not-allowed"}`}>
                <input
                  type="checkbox"
                  checked={isEnabled && tenant.isPlanAllowed}
                  disabled={!tenant.isPlanAllowed}
                  onChange={(e) => {
                    if (!tenant.isPlanAllowed) {
                      setErrorMessage("Smart Keyword Suggestions requires a Pro or Enterprise plan.");
                      return;
                    }
                    setIsEnabled(e.target.checked);
                  }}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-teal-600"></div>
              </label>
            </div>

            {/* Tone Selector */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                Sentence Tone & Style
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {TONE_OPTIONS.map((t) => {
                  const isSelected = tone === t.value;
                  return (
                    <button
                      key={t.value}
                      type="button"
                      onClick={() => {
                        setTone(t.value);
                      }}
                      className={`p-3 text-left rounded-xl border transition-all cursor-pointer ${
                        isSelected
                          ? "border-teal-600 bg-teal-50/60 ring-2 ring-teal-500/20"
                          : "border-slate-200 hover:border-slate-300 bg-white"
                      }`}
                    >
                      <div className="text-sm font-semibold text-slate-900">
                        {t.label}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5 leading-snug">
                        {t.desc}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Section 2: Languages Selection */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
            <div className="flex items-center gap-2">
              <Languages className="w-5 h-5 text-teal-600" />
              <h3 className="text-base font-bold text-slate-900">
                Languages & Regional Dialects
              </h3>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              Enable the languages your customers use. In Tamil Nadu,{" "}
              <strong>Tanglish</strong> (e.g., &quot;Food taste vera level!&quot;) has high
              authenticity and converts exceptionally well on Google Reviews.
            </p>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {SUPPORTED_LANGUAGES.map((lang) => {
                const isChecked = enabledLanguages.includes(lang.code);
                const isDefault = primaryLanguage === lang.code;
                return (
                  <div
                    key={lang.code}
                    className={`p-3 rounded-xl border transition-all ${
                      isChecked
                        ? "border-teal-500 bg-teal-50/30"
                        : "border-slate-200 bg-slate-50/50 opacity-60"
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-base">{lang.flag}</span>
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => handleToggleLanguage(lang.code)}
                        className="w-4 h-4 text-teal-600 rounded-sm border-slate-300 focus:ring-teal-500 cursor-pointer"
                      />
                    </div>
                    <div className="text-sm font-bold text-slate-900">
                      {lang.name}
                    </div>
                    <div className="text-xs text-slate-500 truncate">
                      {lang.nativeName}
                    </div>

                    {isChecked && (
                      <button
                        type="button"
                        onClick={() => {
                          setPrimaryLanguage(lang.code);
                          setSimLanguage(lang.code);
                        }}
                        className={`mt-2 text-[11px] font-semibold px-2 py-0.5 rounded-md transition-colors cursor-pointer ${
                          isDefault
                            ? "bg-teal-600 text-white"
                            : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                        }`}
                      >
                        {isDefault ? "Primary Default" : "Set as Default"}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Section 3: Keyword Tag Manager */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Tag className="w-5 h-5 text-teal-600" />
                <h3 className="text-base font-bold text-slate-900">
                  Target Business Keywords
                </h3>
              </div>
              <span className="text-xs text-slate-400 font-medium">
                {keywords.length} keywords configured
              </span>
            </div>

            <p className="text-xs text-slate-500 leading-relaxed">
              Customers see these as &quot;What did you like?&quot; options after rating you (first{" "}
              {MAX_REVIEW_ASPECTS} shown). Use short phrases a customer would tap, like
              &quot;screen replacement&quot; or &quot;fast service&quot;.
            </p>

            {/* Keyword Input Bar */}
            <div className="flex gap-2">
              <div className="relative flex-1">
                <input
                  type="text"
                  value={keywordInput}
                  onChange={(e) => setKeywordInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddKeyword();
                    }
                  }}
                  placeholder="e.g., crispy ghee dosa, filter coffee, friendly staff..."
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 focus:bg-white text-slate-900"
                />
              </div>
              <button
                type="button"
                onClick={() => handleAddKeyword()}
                disabled={!keywordInput.trim()}
                className="px-4 py-2.5 bg-teal-600 hover:bg-teal-700 disabled:opacity-40 text-white rounded-xl text-sm font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add</span>
              </button>
            </div>

            {/* Keyword Chips */}
            <div className="flex flex-wrap gap-2 pt-1">
              {keywords.map((kw, i) => (
                <span
                  key={i}
                  className="inline-flex items-center gap-1.5 px-3 py-1 bg-teal-50 text-teal-900 border border-teal-200 rounded-full text-xs font-semibold group animate-in fade-in"
                >
                  <span>{kw}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveKeyword(i)}
                    className="p-0.5 text-teal-500 hover:text-teal-900 rounded-full hover:bg-teal-100 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
              {keywords.length === 0 && (
                <div className="text-xs text-slate-400 italic py-2">
                  No keywords added yet. Click one of the suggestions below!
                </div>
              )}
            </div>

            {/* 1-Click Suggestions based on Business Type */}
            {initialConfig.presets.length > 0 && (
              <div className="pt-3 border-t border-slate-100">
                <span className="block text-xs font-bold text-slate-500 mb-2">
                  💡 Popular Suggestions for {tenant.businessType || "Your Business"}:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {initialConfig.presets
                    .filter((p) => !keywords.includes(p))
                    .slice(0, 8)
                    .map((preset, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => handleAddKeyword(preset)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 hover:bg-teal-100 hover:text-teal-900 text-slate-700 text-xs rounded-lg transition-colors cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>{preset}</span>
                      </button>
                    ))}
                </div>
              </div>
            )}
          </div>

          {/* Section 3.5: AI Local Area & City Trending Keywords */}
          <div className="bg-gradient-to-br from-amber-50/50 via-white to-teal-50/40 p-6 rounded-2xl border border-amber-200/80 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <div className="p-2 bg-amber-100 text-amber-700 rounded-xl mt-0.5">
                  <Compass className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold text-slate-900">
                      Local Area & City Trending Keywords
                    </h3>
                    <span className="px-2 py-0.5 bg-amber-100 text-amber-800 text-[10px] font-extrabold rounded-full tracking-wide uppercase">
                      AI Local SEO
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Discover high-velocity searches and trending customer queries in your service location.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleFetchLocationKeywords()}
                disabled={isFetchingLocationKw}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-gradient-to-r from-amber-500 to-teal-600 hover:from-amber-600 hover:to-teal-700 text-white rounded-xl text-xs font-bold shadow-xs transition-all cursor-pointer disabled:opacity-50 shrink-0"
              >
                {isFetchingLocationKw ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Analyzing Trends...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>✨ Fetch Trending Keywords</span>
                  </>
                )}
              </button>
            </div>

            {/* Service Location Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 p-3 rounded-xl bg-white/80 border border-amber-200/60 text-xs">
              <div className="flex items-center gap-2 flex-1 min-w-[240px]">
                <MapPin className="w-4 h-4 text-teal-600 shrink-0" />
                {!isEditingLocation ? (
                  <div className="flex items-center gap-2">
                    <span className="text-slate-500">Service Location:</span>
                    <strong className="text-slate-800 font-bold">
                      {serviceLocation || initialConfig.detectedLocation || "Tirukazhukundram, Tamil Nadu"}
                    </strong>
                    <button
                      type="button"
                      onClick={() => {
                        setTempLocationInput(serviceLocation || initialConfig.detectedLocation || "");
                        setIsEditingLocation(true);
                      }}
                      className="text-teal-700 hover:text-teal-900 underline font-semibold cursor-pointer text-[11px] ml-1"
                    >
                      Change
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 flex-1">
                    <input
                      type="text"
                      value={tempLocationInput}
                      onChange={(e) => setTempLocationInput(e.target.value)}
                      placeholder="e.g. Tirukazhukundram, Chengalpattu, Chennai..."
                      className="px-2.5 py-1 text-xs bg-slate-50 border border-slate-300 rounded-lg flex-1 focus:outline-none focus:ring-2 focus:ring-teal-500 text-slate-800"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setServiceLocation(tempLocationInput);
                        setIsEditingLocation(false);
                        handleFetchLocationKeywords(tempLocationInput);
                      }}
                      className="px-2.5 py-1 bg-teal-600 text-white rounded-lg font-semibold hover:bg-teal-700 cursor-pointer"
                    >
                      Save & Search
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsEditingLocation(false)}
                      className="px-2 py-1 text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>

              {locationSuggestions.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const toAdd = locationSuggestions.map((s) => s.keyword);
                    handleAddMultipleKeywords(toAdd);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1 bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 rounded-lg font-bold text-xs cursor-pointer transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add All ({locationSuggestions.length})</span>
                </button>
              )}
            </div>

            {/* Success message notice */}
            {locationSuccessMsg && (
              <div className="text-xs text-teal-800 bg-teal-50 border border-teal-200 rounded-xl p-2.5 animate-in fade-in flex items-center justify-between">
                <span>{locationSuccessMsg}</span>
                <button
                  type="button"
                  onClick={() => setLocationSuccessMsg("")}
                  className="text-teal-600 hover:text-teal-900"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Error message notice */}
            {locationErrorMsg && (
              <div className="text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-xl p-2.5 animate-in fade-in flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                  <span>{locationErrorMsg}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setLocationErrorMsg("")}
                  className="text-rose-600 hover:text-rose-900"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Keyword Filter Tabs */}
            {locationSuggestions.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                {(
                  [
                    { id: "ALL", label: `All Suggestions (${locationSuggestions.length})` },
                    {
                      id: "TRENDING",
                      label: `🔥 City Trending (${
                        locationSuggestions.filter((s) => s.type === "TRENDING").length
                      })`,
                    },
                    {
                      id: "LOCAL_GEO",
                      label: `📍 Local Geo (${
                        locationSuggestions.filter((s) => s.type === "LOCAL_GEO").length
                      })`,
                    },
                    {
                      id: "HIGH_INTENT",
                      label: `⚡ High Intent (${
                        locationSuggestions.filter((s) => s.type === "HIGH_INTENT").length
                      })`,
                    },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setLocationFilter(tab.id)}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                      locationFilter === tab.id
                        ? "bg-slate-900 text-white shadow-2xs"
                        : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            )}

            {/* Suggestions Chips Grid */}
            {locationSuggestions.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
                {locationSuggestions
                  .filter((s) => locationFilter === "ALL" || s.type === locationFilter)
                  .map((item, idx) => {
                    const isAlreadyAdded = keywords.includes(item.keyword);
                    return (
                      <div
                        key={idx}
                        className={`flex items-center justify-between gap-3 p-3 rounded-xl border transition-all ${
                          isAlreadyAdded
                            ? "bg-emerald-50/40 border-emerald-200 opacity-80"
                            : "bg-white hover:border-teal-300 border-slate-200 shadow-2xs hover:shadow-xs"
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 mb-1">
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                                item.type === "TRENDING"
                                  ? "bg-amber-100 text-amber-900 border-amber-300"
                                  : item.type === "LOCAL_GEO"
                                  ? "bg-teal-100 text-teal-900 border-teal-300"
                                  : "bg-purple-100 text-purple-900 border-purple-300"
                              }`}
                            >
                              {item.tag}
                            </span>
                            <span className="text-[11px] text-slate-400 truncate">
                              {item.searchIntent}
                            </span>
                          </div>
                          <div className="font-bold text-xs sm:text-sm text-slate-900 capitalize">
                            {item.keyword}
                          </div>
                        </div>

                        {isAlreadyAdded ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-100/70 px-2.5 py-1 rounded-lg shrink-0">
                            <Check className="w-3.5 h-3.5" />
                            <span>Added</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleAddKeyword(item.keyword)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-xs font-semibold shadow-2xs transition-colors shrink-0 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Add</span>
                          </button>
                        )}
                      </div>
                    );
                  })}
              </div>
            ) : (
              !isFetchingLocationKw && (
                <div className="text-center py-6 px-4 bg-white/70 rounded-xl border border-dashed border-amber-200 text-xs text-slate-500 space-y-1">
                  <p className="font-semibold text-slate-700">
                    Tap <strong className="text-amber-700 font-bold">✨ Fetch Trending Keywords</strong> above
                  </p>
                  <p>
                    Gemini AI will scan your location and city to surface the most popular local search queries.
                  </p>
                </div>
              )
            )}
          </div>

          {/* Section 4: About the business (grounds the AI drafts) */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-3">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-5 h-5 text-teal-600" />
              <h3 className="text-base font-bold text-slate-900">About Your Business</h3>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              One or two lines on what you sell or do. The AI uses this as background so drafts fit
              your business. It only writes about what the customer picks, never invents extra details.
            </p>
            <textarea
              value={businessDescription}
              onChange={(e) => setBusinessDescription(e.target.value.slice(0, 600))}
              rows={3}
              placeholder="e.g., Mobile phone shop in Thoothukudi — new phones, accessories, screen replacement and battery repairs."
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 focus:bg-white text-slate-900"
            />
            <div className="text-right text-[11px] text-slate-400">{businessDescription.length}/600</div>
          </div>
        </div>

        {/* Right Column: Live Interactive Mobile Gateway Simulator */}
        <div className="lg:col-span-5 sticky top-6">
          <div className="bg-slate-900 text-white p-4 rounded-3xl shadow-xl border border-slate-800">
            {/* Simulator Header */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-800 mb-4">
              <div className="flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-teal-400" />
                <span className="text-xs font-bold tracking-wider uppercase text-slate-300">
                  Live Customer Gateway Preview
                </span>
              </div>
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-teal-950 text-teal-300 border border-teal-800/80">
                5-Star Screen
              </span>
            </div>

            {/* Mobile Screen Shell */}
            <div className="bg-white text-slate-900 rounded-2xl p-5 shadow-inner border border-slate-200 relative overflow-hidden">
              {/* Brand Avatar */}
              <div className="text-center mb-4">
                {tenant.logoUrl ? (
                  <img
                    src={tenant.logoUrl}
                    alt={tenant.name}
                    className="w-12 h-12 rounded-xl mx-auto mb-2 object-cover border border-slate-200 shadow-2xs"
                  />
                ) : (
                  <div
                    className="inline-flex items-center justify-center w-12 h-12 rounded-xl mb-2 font-bold text-lg text-white shadow-2xs"
                    style={{ backgroundColor: tenant.primaryColor }}
                  >
                    {tenant.name.slice(0, 1)}
                  </div>
                )}
                <div className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-slate-100 rounded-full text-[11px] font-semibold text-slate-700">
                  <span>{tenant.name}</span>
                  <CheckCircle className="w-3 h-3 text-teal-600" />
                </div>
                <h4 className="text-base font-bold text-slate-900 mt-2">
                  Thank You for 5 Stars!
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  Tap what you liked and we&apos;ll help you put it into words.
                </p>
              </div>

              {/* Language Switcher Tabs */}
              <div className="flex items-center justify-center gap-1 mb-3 overflow-x-auto p-1 bg-slate-100 rounded-xl">
                {enabledLanguages.map((code) => {
                  const lang = SUPPORTED_LANGUAGES.find((l) => l.code === code);
                  if (!lang) return null;
                  const isActive = simLanguage === code;
                  return (
                    <button
                      key={code}
                      type="button"
                      onClick={() => setSimLanguage(code as SupportedLanguage)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                        isActive
                          ? "bg-white text-slate-900 shadow-xs"
                          : "text-slate-500 hover:text-slate-900"
                      }`}
                    >
                      <span>{lang.flag}</span>{" "}
                      <span>{lang.code === "TANGLISH" ? "Tanglish" : lang.name}</span>
                    </button>
                  );
                })}
              </div>

              {/* What did you like? */}
              <p className="text-xs font-semibold text-slate-700 mb-2">
                What did you like? <span className="font-normal text-slate-400">(pick up to {MAX_PICKED_ASPECTS})</span>
              </p>
              <div className="flex flex-wrap gap-1.5 mb-3">
                {previewAspects.map((aspect) => {
                  const isPicked = simPicks.includes(aspect);
                  return (
                    <button
                      key={aspect}
                      type="button"
                      aria-pressed={isPicked}
                      onClick={() => toggleSimPick(aspect)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors cursor-pointer ${
                        isPicked
                          ? "text-white border-transparent"
                          : "bg-white text-slate-700 border-slate-200 hover:border-slate-300"
                      }`}
                      style={isPicked ? { backgroundColor: tenant.primaryColor } : undefined}
                    >
                      {isPicked && <Check className="w-3 h-3" />}
                      <span>{aspect}</span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={handlePreviewDraft}
                disabled={isSimDrafting || simPicks.length === 0}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-white font-semibold rounded-xl text-xs shadow-xs transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                style={{ backgroundColor: tenant.primaryColor }}
              >
                {isSimDrafting ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>{isSimDrafting ? "Writing draft..." : simDraft ? "Write another draft" : "Help me write it"}</span>
              </button>

              {simDraft && (
                <div className="mt-3 bg-slate-50 border border-slate-200 rounded-2xl p-3.5 text-left">
                  <p className="text-xs text-slate-800 leading-relaxed">{simDraft}</p>
                  <p className="text-[10px] text-slate-400 mt-2">
                    {simDraftSource === "ai"
                      ? "Written by AI from the picks. The customer can edit it before posting."
                      : "Basic draft (AI unavailable). Add a Gemini API key for better drafts."}
                  </p>
                </div>
              )}

              {simDraft && (
                <div className="grid grid-cols-2 gap-2 mt-2">
                  <button
                    type="button"
                    onClick={handleCopySimDraft}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold rounded-xl text-xs transition-colors cursor-pointer"
                  >
                    {simCopied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{simCopied ? "Copied" : "Copy"}</span>
                  </button>
                  {tenant.googleReviewUrl ? (
                    <a
                      href={tenant.googleReviewUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-white font-semibold rounded-xl text-xs transition-colors"
                      style={{ backgroundColor: tenant.primaryColor }}
                    >
                      <span>Open Google</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </a>
                  ) : (
                    <span className="inline-flex items-center justify-center px-3 py-2 bg-amber-50 text-amber-700 rounded-xl text-[11px] font-medium text-center">
                      Add your Google review link in Settings
                    </span>
                  )}
                </div>
              )}

              <div className="mt-3 text-center">
                <span className="text-[11px] text-slate-400">
                  Customer can also skip and write their own review
                </span>
              </div>
            </div>

            {/* Explanatory footer */}
            <div className="mt-3 p-3 bg-slate-800/80 rounded-xl text-[11px] text-slate-400 space-y-1">
              <div className="flex items-center gap-1.5 text-slate-200 font-semibold">
                <Sparkles className="w-3.5 h-3.5 text-teal-400" />
                <span>Every review is the customer&apos;s own</span>
              </div>
              <p>
                Customers choose what they liked from your keywords (first {MAX_REVIEW_ASPECTS} shown),
                then edit the draft. Reviews match each real visit and never repeat word for word.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export { KeywordsClient };
