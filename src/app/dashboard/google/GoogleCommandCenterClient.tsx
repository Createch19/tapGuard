"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  MapPin,
  Sparkles,
  Star,
  MessageSquare,
  HelpCircle,
  UtensilsCrossed,
  Clock,
  Send,
  Camera,
  BarChart3,
  Settings,
  RefreshCw,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Terminal,
  Flag,
  Plus,
  ChevronDown,
  Globe,
  Phone,
  Eye,
  Sliders,
  Check,
  Smartphone,
  Tag,
  Share2,
  Calendar,
  Building2,
  Store,
  Layers,
  Percent,
  Lock,
  ArrowRight,
  Activity,
  ShieldCheck,
  XCircle,
  Swords,
} from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import { GoogleHubData } from "@/lib/google-business";
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, Notice, PageHeader, Segmented, Select, StatCard, Tabs } from "@/components/ui";
import ProfileAuditView from "@/components/dashboard/google/ProfileAuditView";
import ProfileEditorView from "@/components/dashboard/google/ProfileEditorView";
import RankingsView from "@/components/dashboard/google/RankingsView";
import SocialCalendarView from "@/components/dashboard/google/SocialCalendarView";
import { formatDate, formatTime, formatNumber } from "@/lib/format-date";

interface GoogleCommandCenterProps {
  tenant: {
    id: string;
    name: string;
    plan: string;
    businessType: string;
    googleReviewUrl: string | null;
    googleBusinessEmail?: string | null;
    googleLocationId?: string | null;
    hasGeminiKey?: boolean;
    primaryColor: string;
    isPlanAllowed: boolean;
  };
  initialData: GoogleHubData;
}

type ActiveTab =
  | "audit"
  | "editor"
  | "reviews"
  | "competitors"
  | "qa"
  | "menu"
  | "hours"
  | "posts"
  | "photos"
  | "analytics"
  | "settings";

export default function GoogleCommandCenterClient({
  tenant,
  initialData,
}: GoogleCommandCenterProps) {
  const [data, setData] = useState<GoogleHubData>(initialData);
  const [activeTab, setActiveTab] = useState<ActiveTab>("audit");
  const [selectedLocationId, setSelectedLocationId] = useState<string>(
    initialData.locations[0]?.id || ""
  );
  const [isResyncing, setIsResyncing] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [showRawGoogleResponse, setShowRawGoogleResponse] = useState(false);

  // Q&A Tab state
  const [generatingQAId, setGeneratingQAId] = useState<string | null>(null);
  const [publishingQAId, setPublishingQAId] = useState<string | null>(null);
  const [qaDrafts, setQaDrafts] = useState<Record<string, string>>({});

  // Menu Tab state
  const [togglingItemId, setTogglingItemId] = useState<string | null>(null);
  const [showAddMenuModal, setShowAddMenuModal] = useState(false);
  const [newMenuItem, setNewMenuItem] = useState({
    name: "",
    description: "",
    price: "",
    sectionId: data.menuSections[0]?.id || "",
    categoryName: "",
    dietaryTag: "VEGETARIAN",
  });

  // Hours Tab state
  const [weeklyHours, setWeeklyHours] = useState(
    data.locations[0]?.regularHours || {
      monday: { open: "08:00", close: "22:00" },
      tuesday: { open: "08:00", close: "22:00" },
      wednesday: { open: "08:00", close: "22:00" },
      thursday: { open: "08:00", close: "22:00" },
      friday: { open: "08:00", close: "23:00" },
      saturday: { open: "08:00", close: "23:30" },
      sunday: { open: "08:30", close: "22:30" },
    }
  );
  const [isSavingHours, setIsSavingHours] = useState(false);

  // Sync hours if activeLocation changes
  useEffect(() => {
    if (data.locations[0]?.regularHours && Object.keys(data.locations[0].regularHours).length > 0) {
      setWeeklyHours(data.locations[0].regularHours);
    }
  }, [data.locations]);

  // Posts Tab state
  const [showAddPostModal, setShowAddPostModal] = useState(false);
  const [newPost, setNewPost] = useState({
    topicType: "OFFER",
    summary: "",
    couponCode: "",
    callToAction: "VIEW_ITEM",
    actionUrl: tenant.googleReviewUrl || "https://tapgenie.io",
    daysValid: "7",
  });
  const [isPublishingPost, setIsPublishingPost] = useState(false);

  // Photos Tab state
  const [photoCategoryFilter, setPhotoCategoryFilter] = useState("all");
  const [flaggingMediaId, setFlaggingMediaId] = useState<string | null>(null);

  // Gemini Settings Tab state
  // Retired 1.5 / 2.0 model names are upgraded server-side (see normalizeGeminiModel); mirror that here.
  const [geminiModel, setGeminiModel] = useState(
    !data.geminiConfig.model || /^gemini-(1\.5|2\.0)/.test(data.geminiConfig.model)
      ? "gemini-3.5-flash"
      : data.geminiConfig.model
  );
  const [geminiTone, setGeminiTone] = useState(data.geminiConfig.brandTone || "SOFT");
  const [geminiLength, setGeminiLength] = useState(data.geminiConfig.replyLength || "2_SENTENCES");
  const [knowledgeBase, setKnowledgeBase] = useState(data.geminiConfig.knowledgeBase || "");
  const [escalationPhone, setEscalationPhone] = useState(data.geminiConfig.escalationPhone || "");
  const [autoPilot5Star, setAutoPilot5Star] = useState(data.geminiConfig.autoPilot5Star);
  const [customApiKey, setCustomApiKey] = useState("");
  const [isSavingGemini, setIsSavingGemini] = useState(false);

  // Simulator Toggle
  const [showMobileSimulator, setShowMobileSimulator] = useState(true);

  // Health check diagnostic state
  const [healthData, setHealthData] = useState<{
    overall: "HEALTHY" | "DEGRADED" | "DISCONNECTED" | "MISCONFIGURED";
    checks: {
      name: string;
      status: "PASS" | "FAIL" | "WARN" | "SKIP";
      detail: string;
    }[];
    needsReconnect?: boolean;
    checkedAt: string;
  } | null>(null);
  const [isRunningHealthCheck, setIsRunningHealthCheck] = useState(false);
  const [showHealthCard, setShowHealthCard] = useState(false);

  const handleRunHealthCheck = async () => {
    setIsRunningHealthCheck(true);
    setShowHealthCard(true);
    try {
      const res = await fetch("/api/dashboard/google/health");
      const json = await res.json();
      if (json.success && json.data) {
        setHealthData(json.data);
      }
    } catch (e) {
      console.error("Health check error:", e);
    } finally {
      setIsRunningHealthCheck(false);
    }
  };

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  // Re-sync with Google
  const handleResync = async () => {
    setIsResyncing(true);
    try {
      const res = await fetch("/api/dashboard/google", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "resync" }),
      });
      const json = await res.json();
      if (json.success && json.data) {
        setData(json.data);
        showToast("Google Profile and Maps metrics re-synced successfully!");
      }
    } catch {
      showToast("Failed to re-sync with Google.");
    } finally {
      setIsResyncing(false);
    }
  };

  // Generate Answer for Google Question
  const handleGenerateQA = async (questionId: string) => {
    setGeneratingQAId(questionId);
    try {
      const res = await fetch("/api/dashboard/google/qa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "generate_answer", questionId }),
      });
      const json = await res.json();
      if (json.success && json.draft) {
        setQaDrafts((prev) => ({ ...prev, [questionId]: json.draft }));
        showToast("Gemini drafted a grounded answer!");
      } else {
        showToast(json.error || "Could not generate an answer.");
      }
    } catch {
      showToast("Failed to generate answer.");
    } finally {
      setGeneratingQAId(null);
    }
  };

  // Publish Answer to Google Q&A
  const handlePublishQA = async (questionId: string, shownText?: string) => {
    const text = qaDrafts[questionId] ?? shownText;
    if (!text || !text.trim()) {
      showToast("Write an answer first.");
      return;
    }

    setPublishingQAId(questionId);
    try {
      const res = await fetch("/api/dashboard/google/qa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "publish_answer",
          questionId,
          answerText: text,
        }),
      });
      const json = await res.json();
      if (json.success) {
        setData((prev) => ({
          ...prev,
          questions: prev.questions.map((q) =>
            q.id === questionId
              ? { ...q, officialAnswer: text, isAnswered: true }
              : q
          ),
        }));
        showToast(json.message || "Answer saved.");
      } else {
        showToast(json.error || "Failed to save answer.");
      }
    } catch {
      showToast("Failed to publish answer.");
    } finally {
      setPublishingQAId(null);
    }
  };

  // Toggle Menu Item Stock Availability
  const handleToggleStock = async (itemId: string) => {
    setTogglingItemId(itemId);
    try {
      const res = await fetch("/api/dashboard/google/menu", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "toggle_stock", itemId }),
      });
      const json = await res.json();
      if (json.success && json.item) {
        setData((prev) => ({
          ...prev,
          menuSections: prev.menuSections.map((sec) => ({
            ...sec,
            items: sec.items.map((it) =>
              it.id === itemId ? { ...it, isAvailable: json.item.isAvailable } : it
            ),
          })),
        }));
        showToast(json.message);
      } else {
        showToast(json.error || "Error updating stock availability.");
      }
    } catch {
      showToast("Error updating stock availability.");
    } finally {
      setTogglingItemId(null);
    }
  };

  // Add Menu Item
  const handleAddMenuItem = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch("/api/dashboard/google/menu", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add_item",
          sectionId: newMenuItem.sectionId === "NEW" ? "" : newMenuItem.sectionId,
          categoryName: newMenuItem.categoryName,
          name: newMenuItem.name,
          description: newMenuItem.description,
          price: Number(newMenuItem.price),
          dietaryTags: [newMenuItem.dietaryTag],
        }),
      });
      const json = await res.json();
      if (json.success && json.item) {
        // Re-fetch complete data bundle to reflect updated sections & items
        const refreshRes = await fetch("/api/dashboard/google");
        const refreshJson = await refreshRes.json();
        if (refreshJson.success && refreshJson.data) {
          setData(refreshJson.data);
        }
        setShowAddMenuModal(false);
        setNewMenuItem({
          name: "",
          description: "",
          price: "",
          sectionId: data.menuSections[0]?.id || "",
          categoryName: "",
          dietaryTag: "VEGETARIAN",
        });
        showToast(json.message || "Menu item added.");
      } else {
        showToast(json.error || "Failed to add menu item.");
      }
    } catch {
      showToast("Failed to add menu item.");
    }
  };

  // Save Operating Hours
  const handleSaveHours = async () => {
    setIsSavingHours(true);
    try {
      const res = await fetch("/api/dashboard/google/hours", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          locationId: selectedLocationId,
          regularHours: weeklyHours,
        }),
      });
      const json = await res.json();
      if (json.success) {
        showToast(json.message || "Operating hours saved.");
      } else {
        showToast(json.error || "Failed to save hours.");
      }
    } catch {
      showToast("Failed to save hours.");
    } finally {
      setIsSavingHours(false);
    }
  };

  // Create & Publish Google Post
  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsPublishingPost(true);
    try {
      const endDate = new Date(Date.now() + Number(newPost.daysValid) * 86400000);
      const res = await fetch("/api/dashboard/google/posts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          locationId: selectedLocationId,
          topicType: newPost.topicType,
          summary: newPost.summary,
          couponCode: newPost.couponCode,
          callToAction: newPost.callToAction,
          actionUrl: newPost.actionUrl,
          endDate: endDate.toISOString(),
        }),
      });
      const json = await res.json();
      if (json.success && json.post) {
        setData((prev) => ({
          ...prev,
          posts: [json.post, ...prev.posts],
        }));
        setShowAddPostModal(false);
        setNewPost({
          topicType: "OFFER",
          summary: "",
          couponCode: "",
          callToAction: "VIEW_ITEM",
          actionUrl: tenant.googleReviewUrl || "https://tapgenie.io",
          daysValid: "7",
        });
        showToast(json.message || "Google Post published.");
      } else {
        showToast(json.error || "Failed to publish Google Post.");
      }
    } catch {
      showToast("Failed to publish Google Post.");
    } finally {
      setIsPublishingPost(false);
    }
  };

  // Flag Customer Photo
  const handleFlagPhoto = async (mediaId: string) => {
    setFlaggingMediaId(mediaId);
    try {
      const res = await fetch("/api/dashboard/google/media", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "flag_photo",
          mediaId,
          flagReason: "Inappropriate / Not relevant to business",
        }),
      });
      const json = await res.json();
      if (json.success) {
        setData((prev) => ({
          ...prev,
          mediaItems: prev.mediaItems.map((m) =>
            m.id === mediaId ? { ...m, flaggedForRemoval: true } : m
          ),
        }));
        showToast(json.message || "Photo marked in TapGenie.");
      } else {
        showToast(json.error || "Failed to flag image.");
      }
    } catch {
      showToast("Failed to flag image.");
    } finally {
      setFlaggingMediaId(null);
    }
  };

  // Save Gemini Configuration
  const handleSaveGemini = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingGemini(true);
    try {
      const res = await fetch("/api/dashboard/google/gemini", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: geminiModel,
          brandTone: geminiTone,
          replyLength: geminiLength,
          knowledgeBase,
          escalationPhone,
          autoPilot5Star,
          customApiKey: customApiKey || undefined,
        }),
      });
      const json = await res.json();
      if (json.success) {
        showToast("Gemini AI grounding configuration updated successfully!");
      }
    } catch {
      showToast("Failed to update Gemini settings.");
    } finally {
      setIsSavingGemini(false);
    }
  };

  // Filter photos
  const filteredPhotos = data.mediaItems.filter((p) => {
    if (photoCategoryFilter === "all") return true;
    if (photoCategoryFilter === "customer") return p.isCustomerUser;
    return p.category.toLowerCase() === photoCategoryFilter.toLowerCase();
  });

  // 1. Plan check
  if (!tenant.isPlanAllowed) {
    const features = [
      { icon: <Sparkles />, title: "AI review replies", text: "Draft replies to Google reviews in your brand's tone in seconds." },
      { icon: <HelpCircle />, title: "Google questions", text: "See new customer questions on Google and answer them with AI help." },
      { icon: <UtensilsCrossed />, title: "Menu & stock", text: "Keep your menu and out-of-stock items up to date on Google." },
      { icon: <BarChart3 />, title: "Search performance", text: "See how people find you, and how many call, visit your site or ask for directions." },
    ];
    return (
      <div className="space-y-6 pb-16">
        <PageHeader
          eyebrow={
            <Badge tone="warning">
              <Lock />
              Paid plan feature
            </Badge>
          }
          title="Google Profile"
          description="Manage your Google Business Profile, reviews and questions from one place."
          actions={
            <Button asChild>
              <Link href="/dashboard/subscription">
                See plans
                <ArrowRight />
              </Link>
            </Button>
          }
        />
        <div className="grid gap-4 md:grid-cols-2">
          {features.map((f) => (
            <Card key={f.title}>
              <CardHeader icon={f.icon} title={f.title} description={f.text} className="pb-5" />
            </Card>
          ))}
        </div>
      </div>
    );
  }

  // 2. Connection check
  if (!data.connection.isConnected || data.locations.length === 0) {
    const steps = [
      {
        done: Boolean(tenant.googleReviewUrl),
        title: "Google review link",
        text: tenant.googleReviewUrl
          ? tenant.googleReviewUrl
          : "Add your Google “write a review” link (for example https://g.page/r/…/review).",
        required: true,
      },
      {
        done: Boolean(tenant.googleBusinessEmail),
        title: "Google account",
        text: tenant.googleBusinessEmail
          ? `Connected: ${tenant.googleBusinessEmail}`
          : "Connect the Google account that manages your Business Profile.",
        required: true,
      },
      {
        done: Boolean(tenant.hasGeminiKey),
        title: "Gemini AI key",
        text: tenant.hasGeminiKey
          ? "Your own Gemini key is active for AI replies."
          : "Optional: add your Google AI Studio key for AI replies.",
        required: false,
      },
    ];
    return (
      <div className="space-y-6 pb-16">
        <PageHeader
          title="Connect your Google Business Profile"
          description="Finish these steps in Settings to start managing your profile here."
          actions={
            <>
              <Button variant="secondary" onClick={handleResync} disabled={isResyncing}>
                <RefreshCw className={isResyncing ? "animate-spin" : ""} />
                {isResyncing ? "Checking…" : "Check again"}
              </Button>
              <Button asChild>
                <Link href="/dashboard/settings">
                  <Settings />
                  Open Settings
                </Link>
              </Button>
            </>
          }
        />
        <Card>
          <ul className="divide-y divide-line">
            {steps.map((step) => (
              <li key={step.title} className="flex items-start gap-3 px-5 py-4">
                {step.done ? (
                  <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" />
                ) : (
                  <AlertCircle className={`mt-0.5 size-5 shrink-0 ${step.required ? "text-warning" : "text-ink-subtle"}`} />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-medium text-ink">{step.title}</p>
                    {step.done ? (
                      <Badge tone="success">Done</Badge>
                    ) : step.required ? (
                      <Badge tone="warning">To do</Badge>
                    ) : (
                      <Badge>Optional</Badge>
                    )}
                  </div>
                  <p className="mt-0.5 break-all text-sm text-ink-muted">{step.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    );
  }

  const activeLocation =
    data.locations.find((l) => l.id === selectedLocationId) || data.locations[0];

  const totalQACount = data.questions.length;
  const unansweredQACount = data.questions.filter((q) => !q.isAnswered).length;
  const unrepliedReviewsCount = data.reviews.filter((r) => !r.replyComment).length;

  // Dynamic review metrics
  const totalReviewsCount = data.reviews.length;
  const averageRatingNum =
    totalReviewsCount > 0
      ? data.reviews.reduce((acc, r) => acc + (r.rating || 5), 0) / totalReviewsCount
      : 0;
  const averageRating = totalReviewsCount > 0 ? averageRatingNum.toFixed(1) : "0.0";

  // Recent reviews (last 30 days)
  const nowMs = Date.now();
  const thirtyDaysMs = 30 * 86400000;
  const recentReviewsThisMonth = data.reviews.filter(
    (r) => nowMs - new Date(r.reviewCreatedAt).getTime() < thirtyDaysMs
  ).length;

  const repliedReviewsCount = totalReviewsCount - unrepliedReviewsCount;
  const responseRatePercent =
    totalReviewsCount > 0
      ? Math.round((repliedReviewsCount / totalReviewsCount) * 100)
      : 100;

  // Monthly impressions & trend
  const monthlyImpressionsRaw = data.performance?.monthlyImpressions || 0;
  const monthlyImpressionsFormatted =
    monthlyImpressionsRaw >= 1000
      ? `${(monthlyImpressionsRaw / 1000).toFixed(1)}K`
      : `${monthlyImpressionsRaw}`;
  const impressionsTrend = data.performance?.impressionsTrendPercent ?? 0;

  // Operating status for today (used in mobile preview)
  const daysOfWeek = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
  const currentDayName = daysOfWeek[new Date().getDay()];
  const todaySchedule = weeklyHours?.[currentDayName] || { open: "08:00", close: "22:00", isClosed: false };

  let hoursStatusText = "Open · Closes 10:00 PM";
  let isStoreOpen = true;
  if (todaySchedule?.isClosed) {
    hoursStatusText = "Closed today";
    isStoreOpen = false;
  } else if (todaySchedule?.open && todaySchedule?.close) {
    const formatTimeStr = (t: string) => {
      const [hStr, mStr] = t.split(":");
      const h = parseInt(hStr, 10);
      if (isNaN(h)) return t;
      const ampm = h >= 12 ? "PM" : "AM";
      const h12 = h % 12 || 12;
      return `${h12}:${mStr || "00"} ${ampm}`;
    };
    hoursStatusText = `Open · Closes ${formatTimeStr(todaySchedule.close)}`;
  }

  // Photo categories dynamically extracted from mediaItems
  const availablePhotoCategories = Array.from(
    new Set(data.mediaItems.map((m) => m.category).filter(Boolean))
  );
  const hasCustomerPhotos = data.mediaItems.some((m) => m.isCustomerUser);

  const renderStars = (rating: number) => {
    const rounded = Math.round(rating);
    const clamped = Math.min(5, Math.max(0, rounded));
    return "★".repeat(clamped) + "☆".repeat(5 - clamped);
  };

  return (
    <div className="space-y-6 pb-16">
      {/* Toast Notification */}
      {toastMessage && (
        <div role="status" className="fixed bottom-6 right-6 z-50 flex items-center gap-2 rounded-control bg-ink px-4 py-3 text-sm text-white shadow-pop">
          <CheckCircle2 className="size-4 shrink-0 text-teal-300" />
          <span>{toastMessage}</span>
        </div>
      )}

      <PageHeader
        eyebrow={
          <>
            {data.connection.isVerified ? (
              <Badge tone="success">
                <CheckCircle2 />
                Verified on Google
              </Badge>
            ) : (
              <Badge tone="warning">Verification pending</Badge>
            )}
            {data.connection.connectedEmail && <span className="truncate">{data.connection.connectedEmail}</span>}
          </>
        }
        title={
          <span className="flex flex-wrap items-center gap-3">
            {activeLocation?.title || tenant.name}
            {data.locations.length > 1 && (
              <Select
                value={selectedLocationId}
                onChange={(e) => setSelectedLocationId(e.target.value)}
                className="w-auto text-sm font-normal"
                aria-label="Choose branch"
              >
                {data.locations.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.title}
                  </option>
                ))}
              </Select>
            )}
          </span>
        }
        description="Manage your Google Business Profile: details, reviews, questions, posts, photos and search performance."
        actions={
          <>
            <Button variant="secondary" onClick={handleResync} disabled={isResyncing}>
              <RefreshCw className={isResyncing ? "animate-spin" : ""} />
              {isResyncing ? "Syncing…" : "Sync with Google"}
            </Button>
            {tenant.googleReviewUrl && (
              <Button asChild variant="secondary">
                <a href={tenant.googleReviewUrl} target="_blank" rel="noopener noreferrer">
                  View on Google
                  <ExternalLink />
                </a>
              </Button>
            )}
            <Button
              variant="ghost"
              className="hidden lg:inline-flex"
              onClick={() => setShowMobileSimulator(!showMobileSimulator)}
            >
              <Smartphone />
              {showMobileSimulator ? "Hide preview" : "Show preview"}
            </Button>
          </>
        }
      />

      {/* Live Google API Diagnostic Banner (Shown when Google account is connected but returns empty accounts/locations or error) */}
      {data.connection.syncDiagnostic && data.connection.syncDiagnostic.status !== "LIVE_CONNECTED" && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-card p-6 sm:p-7 space-y-4 shadow-card">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-card bg-amber-500/20 text-amber-700 flex items-center justify-center shrink-0 mt-0.5">
                <AlertTriangle className="w-5 h-5 text-amber-600" />
              </div>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base sm:text-lg font-semibold text-ink tracking-tight">
                    {data.connection.syncDiagnostic.errorTitle}
                  </h2>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-200/70 text-amber-900 tracking-wide">
                    Live Google API Status
                  </span>
                </div>
                <p className="text-sm text-ink font-medium">
                  {data.connection.syncDiagnostic.errorMessage}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                onClick={handleRunHealthCheck}
                disabled={isRunningHealthCheck}
                className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-control bg-primary hover:bg-primary-hover text-white text-xs font-semibold transition-all shadow-card cursor-pointer disabled:opacity-50"
              >
                <Activity className={`w-3.5 h-3.5 ${isRunningHealthCheck ? "animate-spin" : "text-emerald-400"}`} />
                <span>{isRunningHealthCheck ? "Diagnosing..." : "Run Diagnostics"}</span>
              </button>
              <button
                onClick={handleResync}
                disabled={isResyncing}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-control bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold transition-all shadow-card cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isResyncing ? "animate-spin" : ""}`} />
                <span>{isResyncing ? "Verifying..." : "Re-check Google API"}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
            {/* Root Cause Card */}
            <div className="bg-white/90 p-4 rounded-card border border-amber-200/80 space-y-2">
              <div className="text-xs font-semibold text-amber-900 flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 text-amber-600" />
                Root Cause Analysis
              </div>
              <p className="text-xs text-ink leading-relaxed font-normal">
                {data.connection.syncDiagnostic.rootCause}
              </p>
              {data.connection.syncDiagnostic.endpoint && (
                <div className="pt-2 border-t border-line flex flex-wrap items-center gap-2 text-xs text-ink-muted font-mono">
                  <span className="font-semibold text-ink">Endpoint:</span>
                  <span className="bg-surface-muted px-1.5 py-0.5 rounded text-xs break-all">
                    {data.connection.syncDiagnostic.endpoint}
                  </span>
                  {data.connection.syncDiagnostic.httpStatus && (
                    <span className="bg-slate-200 text-ink px-1.5 py-0.5 rounded text-xs font-semibold">
                      HTTP {data.connection.syncDiagnostic.httpStatus}
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Resolution Steps Card */}
            <div className="bg-white/90 p-4 rounded-card border border-amber-200/80 space-y-2">
              <div className="text-xs font-semibold text-ink flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                Actionable Fix (Live Google Sync)
              </div>
              <ol className="text-xs text-ink space-y-1.5 list-decimal list-inside leading-relaxed font-medium">
                {data.connection.syncDiagnostic.resolutionSteps.map((step, idx) => (
                  <li key={idx} className="pl-1">
                    {step.includes("http") ? (
                      (() => {
                        const match = step.match(/(https?:\/\/[^\s)]+)/);
                        if (match) {
                          const url = match[1];
                          const [before, after] = step.split(url);
                          return (
                            <>
                              {before}
                              <a
                                href={url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-teal-700 font-semibold underline inline-flex items-center gap-0.5"
                              >
                                {url.includes("business.google.com") ? "business.google.com" : url.includes("request-access") ? "Google Access Request Form" : url}{" "}
                                <ExternalLink className="w-3 h-3 shrink-0" />
                              </a>
                              {after}
                            </>
                          );
                        }
                        return step;
                      })()
                    ) : (
                      step
                    )}
                  </li>
                ))}
              </ol>
            </div>
          </div>

          {/* Live Diagnostic Health Check Result */}
          {showHealthCard && (
            <div className="bg-slate-900 text-white rounded-card p-5 border border-slate-800 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Activity className="w-4 h-4 text-emerald-400" />
                  <span className="text-xs font-semibold text-slate-200">
                    Live System Connection Health
                  </span>
                  {healthData && (
                    <span
                      className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                        healthData.overall === "HEALTHY"
                          ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                          : healthData.overall === "DEGRADED"
                          ? "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                          : "bg-rose-500/20 text-rose-300 border border-rose-500/30"
                      }`}
                    >
                      {healthData.overall}
                    </span>
                  )}
                </div>
                {healthData && (
                  <span className="text-xs font-mono text-ink-subtle">
                    Checked {formatTime(healthData.checkedAt)}
                  </span>
                )}
              </div>

              {healthData?.needsReconnect && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-rose-500/10 border border-rose-500/30 rounded-control p-3.5">
                  <div className="flex items-start gap-2.5">
                    <XCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <p className="text-xs font-semibold text-rose-200">Google access needs to be renewed</p>
                      <p className="text-xs text-slate-300 leading-relaxed">
                        Google stopped accepting TapGenie&apos;s saved access for this business. Reconnect and
                        allow the Business Profile permission to restore reviews, posts and sync.
                      </p>
                    </div>
                  </div>
                  <a
                    href="/api/auth/google/connect"
                    className="shrink-0 inline-flex items-center justify-center gap-1.5 bg-surface text-ink hover:bg-surface-muted text-xs font-semibold px-3.5 py-2 rounded-control transition-colors"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Reconnect Google</span>
                  </a>
                </div>
              )}

              {isRunningHealthCheck && !healthData && (
                <div className="flex items-center gap-2 text-xs text-ink-subtle py-3">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-teal-400" />
                  <span>Validating OAuth credentials, API quota, and token state...</span>
                </div>
              )}

              {healthData && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  {healthData.checks.map((check, idx) => (
                    <div
                      key={idx}
                      className="bg-slate-800/80 rounded-control p-3 border border-slate-700/60 flex items-start gap-2.5"
                    >
                      <div className="mt-0.5 shrink-0">
                        {check.status === "PASS" && (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                        )}
                        {check.status === "FAIL" && (
                          <XCircle className="w-4 h-4 text-rose-400" />
                        )}
                        {check.status === "WARN" && (
                          <AlertTriangle className="w-4 h-4 text-amber-400" />
                        )}
                        {check.status === "SKIP" && (
                          <AlertCircle className="w-4 h-4 text-ink-subtle" />
                        )}
                      </div>
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-slate-200">
                            {check.name}
                          </span>
                          <span
                            className={`text-xs font-semibold px-1.5 py-0.5 rounded ${
                              check.status === "PASS"
                                ? "bg-emerald-500/20 text-emerald-300"
                                : check.status === "FAIL"
                                ? "bg-rose-500/20 text-rose-300"
                                : check.status === "WARN"
                                ? "bg-amber-500/20 text-amber-300"
                                : "bg-slate-700 text-ink-subtle"
                            }`}
                          >
                            {check.status}
                          </span>
                        </div>
                        <p className="text-xs text-ink-subtle leading-relaxed break-words">
                          {check.detail}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Google Cloud Console Setup Checklist */}
          <div className="bg-white/95 rounded-card p-5 border border-amber-300/60 space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-xs font-semibold text-ink flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-teal-600" />
                Google Cloud Production Setup Checklist (Project tapgate-512713)
              </div>
              <span className="text-xs font-mono text-ink-muted">Project #22466671945</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs text-ink">
              <div className="p-3 bg-surface-muted rounded-control border border-line space-y-1">
                <div className="font-semibold text-ink flex items-center gap-1.5">
                  <span className="w-4 h-4 rounded-full bg-teal-100 text-teal-800 flex items-center justify-center text-xs font-semibold">1</span>
                  API Enablement
                </div>
                <p className="text-xs text-ink-muted">
                  Ensure <strong>My Business Account Management API</strong> &amp; <strong>Business Information API</strong> are enabled in Google Cloud.
                </p>
                <a
                  href="https://console.cloud.google.com/apis/library?project=tapgate-512713"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-teal-700 font-semibold hover:underline inline-flex items-center gap-1 text-xs pt-1"
                >
                  Open API Library <ExternalLink className="w-3 h-3" />
                </a>
              </div>

              <div className="p-3 bg-surface-muted rounded-control border border-line space-y-1">
                <div className="font-semibold text-ink flex items-center gap-1.5">
                  <span className="w-4 h-4 rounded-full bg-teal-100 text-teal-800 flex items-center justify-center text-xs font-semibold">2</span>
                  Access Request Form
                </div>
                <p className="text-xs text-ink-muted">
                  Google defaults API quota to 0. Submit access form for Project #<strong>22466671945</strong> to unlock live GBP API calls.
                </p>
                <a
                  href="https://developers.google.com/my-business/content/prereqs#request-access"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-teal-700 font-semibold hover:underline inline-flex items-center gap-1 text-xs pt-1"
                >
                  GBP Access Form <ExternalLink className="w-3 h-3" />
                </a>
              </div>

              <div className="p-3 bg-surface-muted rounded-control border border-line space-y-1">
                <div className="font-semibold text-ink flex items-center gap-1.5">
                  <span className="w-4 h-4 rounded-full bg-teal-100 text-teal-800 flex items-center justify-center text-xs font-semibold">3</span>
                  Business Verification
                </div>
                <p className="text-xs text-ink-muted">
                  Ensure the connected Google account is listed as Owner/Manager of the verified listing on Google Business.
                </p>
                <a
                  href="https://business.google.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-teal-700 font-semibold hover:underline inline-flex items-center gap-1 text-xs pt-1"
                >
                  business.google.com <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          </div>

          {/* Raw Google Response Accordion */}
          {data.connection.syncDiagnostic.googleResponseText && (
            <div className="pt-1">
              <button
                onClick={() => setShowRawGoogleResponse(!showRawGoogleResponse)}
                className="text-xs font-semibold text-ink-muted hover:text-ink flex items-center gap-1.5 cursor-pointer"
              >
                <Terminal className="w-3 h-3 text-ink-muted" />
                <span>
                  {showRawGoogleResponse ? "Hide verbatim Google API response" : "Inspect verbatim Google API response JSON"}
                </span>
                <ChevronDown className={`w-3 h-3 transition-transform ${showRawGoogleResponse ? "rotate-180" : ""}`} />
              </button>

              {showRawGoogleResponse && (
                <div className="mt-2 p-3 bg-slate-900 text-emerald-400 font-mono text-xs rounded-control overflow-x-auto border border-slate-800 space-y-1">
                  <div className="text-ink-subtle text-xs">
                    // Verbatim Google API response checked at {data.connection.syncDiagnostic.checkedAt}:
                  </div>
                  <pre className="whitespace-pre-wrap">{data.connection.syncDiagnostic.googleResponseText}</pre>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard
          label="Google rating"
          value={
            <span className="flex items-baseline gap-2">
              {totalReviewsCount > 0 ? averageRating : "0.0"}
              <span className="text-sm font-normal text-amber-400">{renderStars(averageRatingNum)}</span>
            </span>
          }
          hint={
            totalReviewsCount > 0
              ? `Based on ${totalReviewsCount} review${totalReviewsCount === 1 ? "" : "s"}`
              : "No reviews yet"
          }
          icon={<Star />}
        />
        <StatCard
          label="Total reviews"
          value={formatNumber(totalReviewsCount)}
          hint={
            totalReviewsCount > 0
              ? `+${recentReviewsThisMonth} this month · ${responseRatePercent}% replied`
              : "No reviews imported yet"
          }
          hintTone={totalReviewsCount > 0 && recentReviewsThisMonth > 0 ? "success" : "neutral"}
          icon={<MessageSquare />}
        />
        <StatCard
          label="Unanswered questions"
          value={<span className={unansweredQACount > 0 ? "text-warning" : undefined}>{unansweredQACount}</span>}
          hint={
            totalQACount === 0
              ? "No questions on Google yet"
              : unansweredQACount > 0
                ? "AI drafts are ready to review"
                : "All questions answered"
          }
          hintTone={unansweredQACount > 0 ? "warning" : "neutral"}
          icon={<HelpCircle />}
        />
        <StatCard
          label="Views this month"
          value={monthlyImpressionsFormatted}
          hint={
            monthlyImpressionsRaw > 0 && impressionsTrend !== 0
              ? `${impressionsTrend > 0 ? "+" : ""}${impressionsTrend}% vs previous 30 days`
              : monthlyImpressionsRaw > 0
                ? "Last 30 days"
                : "From Google search and Maps"
          }
          hintTone={monthlyImpressionsRaw > 0 && impressionsTrend !== 0 ? (impressionsTrend > 0 ? "success" : "danger") : "neutral"}
          icon={<Eye />}
        />
      </div>

      {/* Sections and their tools */}
      {(() => {
        const sections: {
          id: string;
          label: string;
          icon: React.ReactNode;
          tabs: { id: ActiveTab; label: string; count?: number }[];
        }[] = [
          {
            id: "profile",
            label: "Profile",
            icon: <Store />,
            tabs: [
              { id: "audit", label: "Audit" },
              { id: "editor", label: "Edit details" },
              { id: "hours", label: "Hours" },
              { id: "photos", label: "Photos" },
              { id: "menu", label: "Menu & stock" },
            ],
          },
          {
            id: "engage",
            label: "Customers",
            icon: <MessageSquare />,
            tabs: [
              { id: "reviews", label: "Reviews", count: unrepliedReviewsCount },
              { id: "qa", label: "Questions", count: unansweredQACount },
              { id: "posts", label: "Posts" },
            ],
          },
          {
            id: "insights",
            label: "Insights",
            icon: <BarChart3 />,
            tabs: [
              { id: "competitors", label: "Rankings & competitors" },
              { id: "analytics", label: "Search performance" },
            ],
          },
          {
            id: "settings",
            label: "AI settings",
            icon: <Sparkles />,
            tabs: [{ id: "settings", label: "AI settings" }],
          },
        ];
        const current = sections.find((sec) => sec.tabs.some((t) => t.id === activeTab)) ?? sections[0];

        return (
          <div className="space-y-3">
            <Tabs
              aria-label="Google Profile sections"
              value={current.id}
              onChange={(id) => {
                const next = sections.find((sec) => sec.id === id);
                if (next) setActiveTab(next.tabs[0].id);
              }}
              items={sections.map((sec) => ({
                id: sec.id,
                label: sec.label,
                icon: sec.icon,
                count: sec.tabs.reduce((sum, t) => sum + (t.count || 0), 0),
              }))}
            />
            {current.tabs.length > 1 && (
              <div className="overflow-x-auto [scrollbar-width:none]">
                <Segmented value={activeTab} onChange={setActiveTab} items={current.tabs} />
              </div>
            )}
          </div>
        );
      })()}

      {/* Main Workspace Layout (Left: Selected Tool, Right: Live Simulator) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Command Tab Body */}
        <div className={showMobileSimulator ? "lg:col-span-8 space-y-6" : "lg:col-span-12 space-y-6"}>
          {/* TAB: PROFILE AUDIT SCORE */}
          {activeTab === "audit" && (
            <ProfileAuditView
              locationId={activeLocation?.id}
              onNavigateTab={(tab) => setActiveTab(tab as ActiveTab)}
            />
          )}

          {/* TAB: PROFILE EDITOR */}
          {activeTab === "editor" && (
            <ProfileEditorView
              locationId={activeLocation?.id}
              tenantName={tenant.name}
              onAuditUpdated={() => {
                // audit updated
              }}
            />
          )}

          {/* TAB: REVIEWS — summary only; replying happens on the Reviews page */}
          {activeTab === "reviews" && (
            <Card>
              <CardHeader
                icon={<Star />}
                title="Reviews"
                description="Read and reply to your Google reviews, with AI drafts, on the Reviews page."
                action={
                  <Button asChild>
                    <Link href="/dashboard/reviews">
                      Open Reviews
                      <ArrowRight />
                    </Link>
                  </Button>
                }
              />
              <CardBody className="space-y-4">
                {unrepliedReviewsCount > 0 ? (
                  <Notice tone="warning" icon={<MessageSquare />} title={`${unrepliedReviewsCount} ${unrepliedReviewsCount === 1 ? "review is" : "reviews are"} waiting for a reply`} />
                ) : totalReviewsCount > 0 ? (
                  <Notice tone="success" icon={<CheckCircle2 />} title="You've replied to every review" />
                ) : null}

                {data.reviews.length === 0 ? (
                  <EmptyState icon={<Star />} title="No reviews yet" description="Reviews from Google will show here after the next sync." />
                ) : (
                  <ul className="divide-y divide-line">
                    {data.reviews.slice(0, 3).map((r) => (
                      <li key={r.id} className="flex items-start justify-between gap-4 py-3">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-ink">
                            {r.reviewerName} <span className="ml-1 text-amber-400">{"★".repeat(r.rating || 0)}</span>
                          </p>
                          <p className="mt-0.5 line-clamp-2 text-sm text-ink-muted">
                            {r.comment || <span className="italic text-ink-subtle">Star rating only</span>}
                          </p>
                        </div>
                        {r.replyComment ? <Badge tone="success">Replied</Badge> : <Badge tone="warning">Needs reply</Badge>}
                      </li>
                    ))}
                  </ul>
                )}
              </CardBody>
            </Card>
          )}

          {/* TAB: RANKINGS & REAL COMPETITORS */}
          {activeTab === "competitors" && <RankingsView />}

          {/* TAB 2: MAPS Q&A */}
          {activeTab === "qa" && (
            <div className="bg-surface rounded-card border border-line shadow-card p-6 space-y-6">
              <div className="flex items-center justify-between border-b border-line pb-4">
                <div>
                  <h2 className="text-lg font-semibold text-ink">
                    Google Maps Public Q&A Manager
                  </h2>
                  <p className="text-xs text-ink-muted">
                    Monitor public customer questions and publish accurate answers grounded in your store policies
                  </p>
                </div>
                <span className="text-xs font-semibold px-3 py-1 bg-sky-50 text-sky-800 border border-sky-200 rounded-full">
                  {unansweredQACount} Questions Pending
                </span>
              </div>

              {data.questions.length === 0 ? (
                <div className="p-10 text-center bg-surface-muted rounded-card border border-dashed border-line space-y-4">
                  <div className="w-12 h-12 rounded-card bg-sky-50 text-sky-600 flex items-center justify-center mx-auto">
                    <HelpCircle className="w-6 h-6" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold text-ink">No pending public questions</h3>
                    <p className="text-xs text-ink-muted max-w-md mx-auto">
                      Google Search & Maps now automatically synthesize answers for customer questions using verified business Ground Truth. Configure your store policies and FAQ in the Gemini AI tab so Google delivers 100% accurate information to searchers.
                    </p>
                  </div>
                  <button
                    onClick={() => setActiveTab("settings")}
                    className="px-4 py-2 bg-primary hover:bg-primary-hover text-white font-semibold text-xs rounded-control shadow-card inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                    <span>Configure Gemini Ground Truth</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  {data.questions.map((q) => {
                    const draftAnswer = qaDrafts[q.id] ?? q.geminiDraftAnswer ?? "";
                    const isGenerating = generatingQAId === q.id;
                    const isPublishing = publishingQAId === q.id;

                    return (
                      <div
                        key={q.id}
                        className="p-5 rounded-card border border-line hover:border-slate-300 transition-all space-y-3 bg-surface"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-semibold text-ink">
                                {q.authorName}
                              </span>
                              <span className="text-xs text-ink-subtle">
                                · asked {formatDate(q.questionCreatedAt)}
                              </span>
                              <span className="text-xs bg-surface-muted text-ink-muted px-2 py-0.5 rounded-full font-semibold">
                                ▲ {q.upvoteCount} upvotes
                              </span>
                            </div>
                            <h3 className="text-sm font-semibold text-ink">
                              "{q.questionText}"
                            </h3>
                          </div>

                          {q.isAnswered ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              <CheckCircle2 className="w-3 h-3" />
                              Official Answer Live
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                              Unanswered
                            </span>
                          )}
                        </div>

                        {/* Official Live Answer if already published */}
                        {q.officialAnswer && (
                          <div className="p-3.5 bg-surface-muted rounded-control border border-line text-xs space-y-1">
                            <div className="font-semibold text-ink flex items-center gap-1.5">
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                              <span>Official Owner Answer on Google Maps</span>
                            </div>
                            <p className="text-ink-muted leading-relaxed">{q.officialAnswer}</p>
                          </div>
                        )}

                        {/* Gemini Answer Drafting Section */}
                        {!q.isAnswered && (
                          <div className="p-4 bg-sky-50/50 rounded-card border border-sky-100 space-y-3">
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-950">
                                <Sparkles className="w-3.5 h-3.5 text-sky-600" />
                                <span>Gemini Grounded Answer (Based on Store Policies)</span>
                              </div>
                              <button
                                onClick={() => handleGenerateQA(q.id)}
                                disabled={isGenerating}
                                className="text-xs font-semibold text-sky-700 hover:text-sky-900 inline-flex items-center gap-1 cursor-pointer"
                              >
                                <RefreshCw className={`w-3 h-3 ${isGenerating ? "animate-spin" : ""}`} />
                                <span>{isGenerating ? "Drafting..." : "Re-draft with Gemini"}</span>
                              </button>
                            </div>

                            <textarea
                              value={draftAnswer}
                              onChange={(e) =>
                                setQaDrafts((prev) => ({
                                  ...prev,
                                  [q.id]: e.target.value,
                                }))
                              }
                              placeholder="Gemini will craft an accurate answer grounded in your business details..."
                              rows={2}
                              className="w-full text-xs text-ink p-3 bg-surface rounded-control border border-sky-200 focus:outline-none focus:ring-2 focus:ring-sky-500 leading-relaxed"
                            />

                            <div className="flex items-center justify-between pt-1">
                              <span className="text-xs text-ink-subtle">
                                Grounded in FAQs, menu items, and opening hours
                              </span>
                              <button
                                onClick={() => handlePublishQA(q.id, draftAnswer)}
                                disabled={isPublishing || !draftAnswer.trim()}
                                className="px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white font-semibold text-xs rounded-control shadow-card inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                              >
                                <Send className="w-3.5 h-3.5" />
                                <span>{isPublishing ? "Posting..." : "Approve & Post to Google Maps"}</span>
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: LIVE MENU & STOCK */}
          {activeTab === "menu" && (
            <div className="bg-surface rounded-card border border-line shadow-card p-6 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-line pb-4">
                <div>
                  <h2 className="text-lg font-semibold text-ink">
                    Google Structured Menu & Real-Time Stock
                  </h2>
                  <p className="text-xs text-ink-muted">
                    Pushes categories, prices, and instant Out-of-Stock toggles directly into Google Maps & Search
                  </p>
                </div>
                <button
                  onClick={() => setShowAddMenuModal(true)}
                  className="px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white font-semibold text-xs rounded-control shadow-card inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Menu Item</span>
                </button>
              </div>

              {/* Menu Sections */}
              {data.menuSections.length === 0 ? (
                <div className="p-12 text-center bg-surface-muted rounded-card border border-dashed border-line space-y-3">
                  <div className="w-12 h-12 rounded-card bg-teal-50 text-teal-600 flex items-center justify-center mx-auto">
                    <UtensilsCrossed className="w-6 h-6" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold text-ink">No menu or catalogue items yet</h3>
                    <p className="text-xs text-ink-muted max-w-sm mx-auto">
                      Add items and sections to showcase your offerings directly on Google Maps and search results.
                    </p>
                  </div>
                  <button
                    onClick={() => setShowAddMenuModal(true)}
                    className="px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white font-semibold text-xs rounded-control shadow-card inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add First Menu Item</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-6">
                  {data.menuSections.map((section) => (
                    <div key={section.id} className="space-y-3">
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-teal-600" />
                        <h3 className="font-semibold text-sm text-ink">
                          {section.title}
                        </h3>
                        <span className="text-xs text-ink-subtle">
                          ({section.items.length} items synced)
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {section.items.map((item) => (
                          <div
                            key={item.id}
                            className={`p-4 rounded-card border transition-all flex items-center justify-between gap-3 ${
                              item.isAvailable
                                ? "bg-surface border-line hover:border-slate-300"
                                : "bg-surface-muted/80 border-line opacity-60"
                            }`}
                          >
                            <div className="flex items-center gap-3">
                              {item.imageUrl && (
                                <img
                                  src={item.imageUrl}
                                  alt={item.name}
                                  className="w-12 h-12 rounded-control object-cover border border-line shrink-0"
                                />
                              )}
                              <div>
                                <div className="font-semibold text-sm text-ink">
                                  {item.name}
                                </div>
                                <div className="text-xs font-semibold text-teal-700 mt-0.5">
                                  ₹{item.price}
                                </div>
                                <div className="flex gap-1 mt-1">
                                  {item.dietaryTags.map((tag) => (
                                    <span
                                      key={tag}
                                      className="text-xs bg-emerald-50 text-emerald-800 border border-emerald-200 px-1.5 py-0.2 rounded font-semibold"
                                    >
                                      {tag}
                                    </span>
                                  ))}
                                </div>
                              </div>
                            </div>

                            <button
                              onClick={() => handleToggleStock(item.id)}
                              disabled={togglingItemId === item.id}
                              className={`px-3 py-1.5 rounded-control text-xs font-semibold transition-all cursor-pointer ${
                                item.isAvailable
                                  ? "bg-emerald-100 text-emerald-800 hover:bg-rose-100 hover:text-rose-800"
                                  : "bg-rose-100 text-rose-800 hover:bg-emerald-100 hover:text-emerald-800"
                              }`}
                            >
                              {togglingItemId === item.id
                                ? "Updating..."
                                : item.isAvailable
                                ? "● In Stock"
                                : "✕ Out of Stock"}
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: STORE HOURS */}
          {activeTab === "hours" && (
            <div className="bg-surface rounded-card border border-line shadow-card p-6 space-y-6">
              <div className="flex items-center justify-between border-b border-line pb-4">
                <div>
                  <h2 className="text-lg font-semibold text-ink">
                    Store Operating Hours & Special Days
                  </h2>
                  <p className="text-xs text-ink-muted">
                    Keep your opening schedule accurate across Google Maps and Search Knowledge Panels
                  </p>
                </div>
                <button
                  onClick={handleSaveHours}
                  disabled={isSavingHours}
                  className="px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white font-semibold text-xs rounded-control shadow-card inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>{isSavingHours ? "Saving..." : "Save & Sync to Google"}</span>
                </button>
              </div>

              {/* Timetable Editor */}
              <div className="grid grid-cols-1 gap-2">
                {Object.entries(weeklyHours).map(([day, hours]: any) => (
                  <div
                    key={day}
                    className="p-3.5 rounded-card bg-surface-muted border border-line flex items-center justify-between gap-3"
                  >
                    <span className="font-semibold text-xs text-ink capitalize w-24">
                      {day}
                    </span>
                    <div className="flex items-center gap-2 text-xs">
                      <input
                        type="time"
                        value={hours.open}
                        onChange={(e) =>
                          setWeeklyHours((prev: any) => ({
                            ...prev,
                            [day]: { ...prev[day], open: e.target.value },
                          }))
                        }
                        className="bg-surface px-2 py-1 border border-line rounded-control text-xs font-mono"
                      />
                      <span className="text-ink-subtle">to</span>
                      <input
                        type="time"
                        value={hours.close}
                        onChange={(e) =>
                          setWeeklyHours((prev: any) => ({
                            ...prev,
                            [day]: { ...prev[day], close: e.target.value },
                          }))
                        }
                        className="bg-surface px-2 py-1 border border-line rounded-control text-xs font-mono"
                      />
                    </div>
                  </div>
                ))}
              </div>

              {/* Special Holidays */}
              <div className="p-4 rounded-card bg-teal-50/50 border border-teal-100 space-y-2">
                <div className="text-xs font-semibold text-teal-900 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-teal-600" />
                  <span>Upcoming Special / Holiday Hours</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  {(activeLocation?.specialHours || []).length === 0 ? (
                    <div className="col-span-full py-2 text-ink-subtle text-xs italic">
                      No upcoming special or holiday hours configured.
                    </div>
                  ) : (
                    (activeLocation?.specialHours || []).map((sh, idx) => (
                      <div
                        key={idx}
                        className="p-2.5 bg-surface rounded-control border border-teal-200/80 flex items-center justify-between"
                      >
                        <div>
                          <span className="font-semibold text-ink">{sh.note}</span>
                          <div className="text-xs text-ink-subtle font-mono">{sh.date}</div>
                        </div>
                        <span className="text-xs font-semibold text-teal-700">
                          {sh.open} – {sh.close}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: GOOGLE POSTS */}
          {activeTab === "posts" && (
            <SocialCalendarView key={activeLocation?.id || "primary"} locationId={activeLocation?.id} />
          )}
          {activeTab === "posts" && (
            <div className="bg-surface rounded-card border border-line shadow-card p-6 space-y-6">
              <div className="flex items-center justify-between border-b border-line pb-4">
                <div>
                  <h2 className="text-lg font-semibold text-ink">
                    Live Google Posts
                  </h2>
                  <p className="text-xs text-ink-muted">
                    Posts already on your Google profile. Use &quot;Create Google Post&quot; to publish one immediately.
                  </p>
                </div>
                <button
                  onClick={() => setShowAddPostModal(true)}
                  className="px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white font-semibold text-xs rounded-control shadow-card inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Create Google Post</span>
                </button>
              </div>

              {/* Posts Cards Grid */}
              {data.posts.length === 0 ? (
                <div className="p-12 text-center bg-surface-muted rounded-card border border-dashed border-line space-y-3">
                  <div className="w-12 h-12 rounded-card bg-teal-50 text-teal-600 flex items-center justify-center mx-auto">
                    <Send className="w-6 h-6" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold text-ink">No Google Posts published yet</h3>
                    <p className="text-xs text-ink-muted max-w-sm mx-auto">
                      Publish offers, announcements, and events directly to your Google Search and Maps profile to engage visitors.
                    </p>
                  </div>
                  <button
                    onClick={() => setShowAddPostModal(true)}
                    className="px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white font-semibold text-xs rounded-control shadow-card inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Create Your First Post</span>
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {data.posts.map((post) => (
                    <div
                      key={post.id}
                      className="rounded-card border border-line overflow-hidden bg-surface shadow-card space-y-3"
                    >
                      {post.mediaUrl && (
                        <img
                          src={post.mediaUrl}
                          alt="Post media"
                          className="w-full h-36 object-cover"
                        />
                      )}
                      <div className="p-4 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-teal-50 text-teal-800 border border-teal-200">
                            {post.topicType}
                          </span>
                          <span className="text-xs text-ink-subtle">
                            {post.publishedAt ? formatDate(post.publishedAt) : "Draft"}
                          </span>
                        </div>

                        <p className="text-xs font-medium text-ink leading-relaxed">
                          {post.summary}
                        </p>

                        {post.couponCode && (
                          <div className="p-2 bg-amber-50 rounded-control border border-amber-200 text-xs font-mono font-semibold text-amber-900 text-center">
                            Promo Code: {post.couponCode}
                          </div>
                        )}

                        <div className="pt-2 border-t border-line flex items-center justify-between text-xs">
                          <span className="text-ink-subtle">Action: {post.callToAction || "View"}</span>
                          <span className="text-emerald-600 font-semibold flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Live on Google
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 6: PHOTOS */}
          {activeTab === "photos" && (
            <div className="bg-surface rounded-card border border-line shadow-card p-6 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-line pb-4">
                <div>
                  <h2 className="text-lg font-semibold text-ink">
                    Google Maps Media & Customer Photo Moderation
                  </h2>
                  <p className="text-xs text-ink-muted">
                    Manage high-resolution showcase photos and flag irrelevant customer uploads for Google removal
                  </p>
                </div>
                <div className="flex gap-2">
                  <select
                    value={photoCategoryFilter}
                    onChange={(e) => setPhotoCategoryFilter(e.target.value)}
                    className="text-xs font-semibold bg-surface-muted border border-line rounded-control px-3 py-1.5 focus:outline-none capitalize"
                  >
                    <option value="all">All Photos ({data.mediaItems.length})</option>
                    {availablePhotoCategories.map((cat) => (
                      <option key={cat} value={cat.toLowerCase()}>
                        {cat.replace(/_/g, " ")} ({data.mediaItems.filter((m) => m.category.toLowerCase() === cat.toLowerCase()).length})
                      </option>
                    ))}
                    {hasCustomerPhotos && (
                      <option value="customer">
                        Customer Uploads ({data.mediaItems.filter((m) => m.isCustomerUser).length})
                      </option>
                    )}
                  </select>
                </div>
              </div>

              {filteredPhotos.length === 0 ? (
                <div className="p-12 text-center bg-surface-muted rounded-card border border-dashed border-line space-y-3">
                  <div className="w-12 h-12 rounded-card bg-teal-50 text-teal-600 flex items-center justify-center mx-auto">
                    <Camera className="w-6 h-6" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold text-ink">No photos in this category</h3>
                    <p className="text-xs text-ink-muted max-w-sm mx-auto">
                      {photoCategoryFilter !== "all"
                        ? "Try choosing another category or viewing all photos."
                        : "Showcase photos synced from your Google Business Profile will appear here."}
                    </p>
                  </div>
                  {photoCategoryFilter !== "all" && (
                    <button
                      onClick={() => setPhotoCategoryFilter("all")}
                      className="text-xs text-teal-600 font-semibold hover:underline cursor-pointer"
                    >
                      View all photos
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  {filteredPhotos.map((photo) => (
                    <div
                      key={photo.id}
                      className="group relative rounded-card overflow-hidden border border-line bg-surface-muted aspect-square"
                    >
                      <img
                        src={photo.thumbnailUrl || photo.sourceUrl}
                        alt="Google Maps photo"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />

                      <div className="absolute top-2 left-2">
                        <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-black/60 text-white backdrop-blur-xs">
                          {photo.category}
                        </span>
                      </div>

                      {photo.isCustomerUser && (
                        <div className="absolute top-2 right-2">
                          <span className="text-xs font-semibold px-1.5 py-0.5 rounded-md bg-amber-500 text-white shadow-card">
                            Customer
                          </span>
                        </div>
                      )}

                      {photo.isCustomerUser && !photo.flaggedForRemoval && (
                        <div className="absolute bottom-2 inset-x-2 opacity-0 group-hover:opacity-100 transition-opacity">
                          <button
                            onClick={() => handleFlagPhoto(photo.id)}
                            disabled={flaggingMediaId === photo.id}
                            className="w-full py-1.5 bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs rounded-control shadow-card inline-flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <Flag className="w-3 h-3" />
                            <span>Flag for Removal</span>
                          </button>
                        </div>
                      )}

                      {photo.flaggedForRemoval && (
                        <div className="absolute inset-0 bg-rose-950/70 backdrop-blur-xs flex flex-col items-center justify-center p-2 text-center text-white">
                          <Flag className="w-5 h-5 text-rose-300 mb-1" />
                          <span className="text-xs font-semibold">Removal Requested</span>
                          <span className="text-xs text-rose-200 mt-0.5">Under Google Review</span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 7: SEARCH ANALYTICS */}
          {activeTab === "analytics" && (
            <div className="bg-surface rounded-card border border-line shadow-card p-6 space-y-6">
              <div className="border-b border-line pb-4">
                <h2 className="text-lg font-semibold text-ink">
                  Google Search & Maps Performance Analytics
                </h2>
                <p className="text-xs text-ink-muted">
                  Daily tracking of search impressions, call button taps, direction requests, and discovery queries
                </p>
              </div>

              {/* Performance Metrics */}
              {data.performance.dailyMetrics.length === 0 ? (
                <div className="p-12 text-center bg-surface-muted rounded-card border border-dashed border-line space-y-3">
                  <div className="w-12 h-12 rounded-card bg-teal-50 text-teal-600 flex items-center justify-center mx-auto">
                    <BarChart3 className="w-6 h-6" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold text-ink">No live performance metrics yet</h3>
                    <p className="text-xs text-ink-muted max-w-md mx-auto">
                      Daily search impressions, direction requests, and call taps will be populated directly from the Google Business Profile Performance API once live traffic is recorded for this listing.
                    </p>
                  </div>
                </div>
              ) : (
                <>
                  {/* Impressions Area Chart */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-ink">
                        Profile Impressions: Google Search vs. Google Maps (Last 14 Days)
                      </span>
                      <div className="flex items-center gap-3 text-xs">
                        <span className="flex items-center gap-1 text-teal-700 font-semibold">
                          <span className="w-2.5 h-2.5 rounded-full bg-teal-500" /> Google Maps ({data.performance.searchVsMaps.mapsPercent}%)
                        </span>
                        <span className="flex items-center gap-1 text-ink-muted font-semibold">
                          <span className="w-2.5 h-2.5 rounded-full bg-slate-500" /> Google Search ({data.performance.searchVsMaps.searchPercent}%)
                        </span>
                      </div>
                    </div>

                    <div className="h-64 w-full pt-2">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={data.performance.dailyMetrics}>
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                          <XAxis dataKey="date" tick={{ fontSize: 12, fill: "#64748B" }} />
                          <YAxis tick={{ fontSize: 12, fill: "#64748B" }} />
                          <Tooltip />
                          <Area
                            type="monotone"
                            dataKey="mapsImpressions"
                            name="Google Maps"
                            stroke="#0D9488"
                            fill="#CCFBF1"
                            strokeWidth={2}
                          />
                          <Area
                            type="monotone"
                            dataKey="searchImpressions"
                            name="Google Search"
                            stroke="#64748B"
                            fill="#F1F5F9"
                            strokeWidth={2}
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  {/* Customer Actions Bar Chart */}
                  <div className="pt-4 border-t border-line space-y-2">
                    <span className="text-xs font-semibold text-ink">
                      Direct Customer Actions (Calls, Directions, Website Taps)
                    </span>
                    <div className="h-56 w-full pt-2">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={data.performance.dailyMetrics}>
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                          <XAxis dataKey="date" tick={{ fontSize: 12, fill: "#64748B" }} />
                          <YAxis tick={{ fontSize: 12, fill: "#64748B" }} />
                          <Tooltip />
                          <Bar dataKey="directionsRequests" name="Directions" fill="#0D9488" radius={[4, 4, 0, 0]} />
                          <Bar dataKey="callClicks" name="Phone Calls" fill="#F59E0B" radius={[4, 4, 0, 0]} />
                          <Bar dataKey="websiteClicks" name="Website Clicks" fill="#94A3B8" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </>
              )}

              {/* Top Search Queries Table */}
              <div className="pt-4 border-t border-line space-y-3">
                <span className="text-xs font-semibold text-ink">
                  Top Customer Search Discovery Queries
                </span>
                {data.performance.topSearchQueries.length === 0 ? (
                  <div className="p-6 text-center text-xs text-ink-subtle bg-surface-muted rounded-card border border-dashed border-line">
                    No search query keyword impressions recorded by Google yet.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="bg-surface-muted border-b border-line text-ink-muted font-semibold text-xs">
                          <th className="py-2.5 px-3">Search Query</th>
                          <th className="py-2.5 px-3 text-right">Searches</th>
                          <th className="py-2.5 px-3 text-right">Trend</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line font-medium">
                        {data.performance.topSearchQueries.map((item, idx) => (
                          <tr key={idx} className="hover:bg-surface-muted/60">
                            <td className="py-2.5 px-3 font-semibold text-ink">
                              "{item.query}"
                            </td>
                            <td className="py-2.5 px-3 text-right text-ink">
                              {item.count}
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              <span
                                className={`text-xs font-semibold ${
                                  item.changePercent >= 0 ? "text-emerald-600" : "text-rose-600"
                                }`}
                              >
                                {item.changePercent >= 0 ? `+${item.changePercent}%` : `${item.changePercent}%`}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 8: GEMINI AI & ACCOUNT SETTINGS */}
          {activeTab === "settings" && (
            <div className="bg-surface rounded-card border border-line shadow-card p-6 space-y-6">
              <div className="border-b border-line pb-4">
                <h2 className="text-lg font-semibold text-ink">
                  Gemini AI Grounding & Google Business Connection
                </h2>
                <p className="text-xs text-ink-muted">
                  Fine-tune your brand voice, store knowledge policies, and auto-reply rules
                </p>
              </div>

              <form onSubmit={handleSaveGemini} className="space-y-6">
                {/* Engine Selector */}
                <div className="space-y-2">
                  <label className="text-xs font-semibold text-ink block">
                    Gemini AI Model
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label
                      onClick={() => setGeminiModel("gemini-3.5-flash")}
                      className={`p-4 rounded-card border cursor-pointer transition-all flex items-start gap-3 ${
                        geminiModel === "gemini-3.5-flash"
                          ? "bg-teal-50/60 border-teal-500 ring-1 ring-teal-500"
                          : "bg-surface border-line hover:bg-surface-muted"
                      }`}
                    >
                      <Sparkles className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
                      <div>
                        <div className="font-semibold text-xs text-ink">
                          Gemini 3.5 Flash (Recommended)
                        </div>
                        <p className="text-xs text-ink-muted mt-0.5">
                          Best quality for review replies, Q&A answers and competitor insights
                        </p>
                      </div>
                    </label>

                    <label
                      onClick={() => setGeminiModel("gemini-3.5-flash-lite")}
                      className={`p-4 rounded-card border cursor-pointer transition-all flex items-start gap-3 ${
                        geminiModel === "gemini-3.5-flash-lite"
                          ? "bg-teal-50/60 border-teal-500 ring-1 ring-teal-500"
                          : "bg-surface border-line hover:bg-surface-muted"
                      }`}
                    >
                      <Sparkles className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
                      <div>
                        <div className="font-semibold text-xs text-ink">
                          Gemini 3.5 Flash-Lite
                        </div>
                        <p className="text-xs text-ink-muted mt-0.5">
                          Fastest and cheapest; good for high-volume reply drafting
                        </p>
                      </div>
                    </label>
                  </div>
                </div>

                {/* Tone Persona & Length */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="text-xs font-semibold text-ink block">
                      Brand Voice & Reply Tone
                    </label>
                    <select
                      value={geminiTone}
                      onChange={(e) => setGeminiTone(e.target.value)}
                      className="w-full text-xs font-semibold p-3 bg-surface-muted border border-line rounded-control focus:outline-none focus:ring-2 focus:ring-teal-500 cursor-pointer"
                    >
                      <option value="SOFT">🌸 Soft, Humble & Gentle (Modest & Deeply Polite)</option>
                      <option value="WARM">☀️ Warm & Hospitable (Friendly & Welcoming)</option>
                      <option value="PROFESSIONAL">💼 Professional & Courteous (Formal & Reassuring)</option>
                      <option value="ENTHUSIASTIC">⚡ Enthusiastic & Energetic (High Energy & Passionate)</option>
                      <option value="CASUAL">☕ Friendly & Casual (Modern & Approachable)</option>
                      <option value="SHORT">🎯 Short & Direct (Concise & Punchy)</option>
                    </select>
                  </div>

                  <div className="space-y-2">
                    <label className="text-xs font-semibold text-ink block">
                      Reply Sentence Length
                    </label>
                    <select
                      value={geminiLength}
                      onChange={(e) => setGeminiLength(e.target.value)}
                      className="w-full text-xs font-semibold p-3 bg-surface-muted border border-line rounded-control focus:outline-none focus:ring-2 focus:ring-teal-500 cursor-pointer"
                    >
                      <option value="1_SENTENCE">1 Sentence (Quick & punchy)</option>
                      <option value="2_SENTENCES">2 Sentences (Standard & balanced)</option>
                      <option value="3_4_SENTENCES">3 to 4 Sentences (Detailed & in-depth)</option>
                    </select>
                  </div>
                </div>

                {/* Store Grounding Knowledge Base */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-ink block">
                      Ground Truth Knowledge Base (Zero Hallucination Context)
                    </label>
                    <span className="text-xs text-ink-subtle">
                      Grounded for Q&A and Reviews
                    </span>
                  </div>
                  <textarea
                    value={knowledgeBase}
                    onChange={(e) => setKnowledgeBase(e.target.value)}
                    rows={5}
                    placeholder="Enter store policies, parking instructions, pet rules, dietary info (Halal/Vegan), and escalation instructions..."
                    className="w-full text-xs text-ink p-3 bg-surface-muted border border-line rounded-control focus:outline-none focus:ring-2 focus:ring-teal-500 font-mono leading-relaxed"
                  />
                </div>

                {/* Escalation Contact */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-ink block">
                      Escalation Phone (for negative reviews & Q&A)
                    </label>
                    <input
                      type="text"
                      value={escalationPhone}
                      onChange={(e) => setEscalationPhone(e.target.value)}
                      placeholder="+91 98765 43210"
                      className="w-full text-xs p-3 bg-surface-muted border border-line rounded-control focus:outline-none focus:ring-2 focus:ring-teal-500"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-ink block">
                      Custom Gemini API Key (Optional)
                    </label>
                    <input
                      type="password"
                      value={customApiKey}
                      onChange={(e) => setCustomApiKey(e.target.value)}
                      placeholder="Leave blank to use platform-managed Gemini"
                      className="w-full text-xs p-3 bg-surface-muted border border-line rounded-control focus:outline-none focus:ring-2 focus:ring-teal-500 font-mono"
                    />
                  </div>
                </div>

                {/* Auto-Pilot Rules */}
                <div className="p-4 bg-surface-muted rounded-card border border-line space-y-3">
                  <label className="flex items-center justify-between cursor-pointer">
                    <div>
                      <span className="text-xs font-semibold text-ink block">
                        5-Star Review Auto-Pilot
                      </span>
                      <span className="text-xs text-ink-muted">
                        Automatically draft and publish Gemini replies for 5-star reviews with positive sentiment
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={autoPilot5Star}
                      onChange={(e) => setAutoPilot5Star(e.target.checked)}
                      className="w-4 h-4 text-teal-600 rounded border-slate-300 focus:ring-teal-500"
                    />
                  </label>
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={isSavingGemini}
                    className="px-5 py-2.5 bg-teal-600 hover:bg-teal-700 text-white font-semibold text-xs rounded-control shadow-card inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{isSavingGemini ? "Saving..." : "Save Gemini Grounding Configuration"}</span>
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>

        {/* Right Column: Live Google Maps Mobile Simulator */}
        {showMobileSimulator && (
          <div className="lg:col-span-4 sticky top-6">
            <div className="bg-slate-900 p-3.5 rounded-[42px] border-4 border-slate-800 shadow-2xl max-w-sm mx-auto">
              {/* iPhone Island / Speaker */}
              <div className="w-24 h-4 bg-slate-800 rounded-full mx-auto mb-2" />

              {/* Simulator Screen */}
              <div className="bg-white rounded-[32px] overflow-hidden text-slate-900 min-h-[580px] flex flex-col justify-between text-xs">
                {/* Google Maps Search Bar Mock */}
                <div className="bg-slate-100 p-2.5 m-2.5 rounded-2xl flex items-center justify-between shadow-2xs">
                  <div className="flex items-center gap-2 text-slate-500">
                    <Globe className="w-3.5 h-3.5 text-blue-600" />
                    <span className="font-semibold text-[11px] truncate max-w-[170px]">
                      {activeLocation?.title || tenant.name}
                    </span>
                  </div>
                  <div className="w-5 h-5 rounded-full bg-blue-600 text-white text-[10px] font-bold flex items-center justify-center">
                    G
                  </div>
                </div>

                {/* Hero Header */}
                <div className="px-4 space-y-1">
                  <div className="flex items-center gap-1.5">
                    <span className="font-black text-sm text-slate-900">
                      {activeLocation?.title || tenant.name}
                    </span>
                    <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                  </div>

                  <div className="flex items-center gap-1.5 text-[11px]">
                    <span className="font-bold text-amber-500">
                      {totalReviewsCount > 0 ? averageRating : "0.0"}
                    </span>
                    <div className="flex text-amber-400 text-[10px]">
                      {renderStars(averageRatingNum)}
                    </div>
                    <span className="text-slate-400">({formatNumber(totalReviewsCount)})</span>
                    <span className="text-slate-400">·</span>
                    <span className="text-slate-600 font-semibold">{tenant.businessType}</span>
                  </div>

                  <div className="text-[11px] text-slate-500 flex items-center gap-1 pt-0.5">
                    <MapPin className="w-3 h-3 text-rose-500 shrink-0" />
                    <span className="truncate">
                      {activeLocation?.address?.addressLines?.[0] || "Main Store"}, {activeLocation?.address?.locality || ""}
                    </span>
                  </div>

                  <div className={`text-[11px] font-bold flex items-center gap-1 ${isStoreOpen ? "text-emerald-600" : "text-rose-600"}`}>
                    <Clock className="w-3 h-3 shrink-0" />
                    <span>{hoursStatusText}</span>
                  </div>
                </div>

                {/* Action Buttons Mock */}
                <div className="flex items-center justify-around py-3 px-2 border-y border-slate-100 text-[10px] font-bold text-blue-600">
                  <div className="flex flex-col items-center gap-1">
                    <div className="w-8 h-8 rounded-full bg-blue-50 flex items-center justify-center">
                      <Phone className="w-3.5 h-3.5 text-blue-600" />
                    </div>
                    <span>Call</span>
                  </div>
                  <div className="flex flex-col items-center gap-1">
                    <div className="w-8 h-8 rounded-full bg-blue-50 flex items-center justify-center">
                      <MapPin className="w-3.5 h-3.5 text-blue-600" />
                    </div>
                    <span>Directions</span>
                  </div>
                  <div className="flex flex-col items-center gap-1">
                    <div className="w-8 h-8 rounded-full bg-blue-50 flex items-center justify-center">
                      <Globe className="w-3.5 h-3.5 text-blue-600" />
                    </div>
                    <span>Website</span>
                  </div>
                  <div className="flex flex-col items-center gap-1">
                    <div className="w-8 h-8 rounded-full bg-blue-50 flex items-center justify-center">
                      <Share2 className="w-3.5 h-3.5 text-blue-600" />
                    </div>
                    <span>Share</span>
                  </div>
                </div>

                {/* Latest Google Post Showcase */}
                {data.posts[0] && (
                  <div className="p-3 mx-2.5 my-1.5 bg-gradient-to-br from-teal-50 to-blue-50 rounded-2xl border border-teal-100 space-y-1.5">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="font-bold text-teal-800 uppercase">
                        📢 Latest Post
                      </span>
                      {data.posts[0].couponCode && (
                        <span className="font-mono bg-white px-1.5 py-0.2 rounded border border-teal-200 text-teal-700 font-bold">
                          {data.posts[0].couponCode}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-700 leading-tight font-medium line-clamp-2">
                      {data.posts[0].summary}
                    </p>
                  </div>
                )}

                {/* Structured Menu Live Highlight */}
                <div className="p-3 mx-2.5 my-1 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-1.5">
                  <div className="flex items-center justify-between text-[10px] font-bold text-slate-500 uppercase">
                    <span>Live Google Menu</span>
                    <span className="text-teal-700">Real-Time Sync</span>
                  </div>
                  <div className="space-y-1">
                    {data.menuSections[0]?.items.slice(0, 2).map((item) => (
                      <div key={item.id} className="flex items-center justify-between text-[11px]">
                        <span className="font-medium text-slate-800">{item.name}</span>
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold">₹{item.price}</span>
                          <span
                            className={`w-2 h-2 rounded-full ${
                              item.isAvailable ? "bg-emerald-500" : "bg-rose-500"
                            }`}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Top Review Highlight */}
                {data.reviews[0] && (
                  <div className="p-3 m-2.5 bg-white rounded-2xl border border-slate-200 space-y-1">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="font-bold text-slate-900">
                        {data.reviews[0].reviewerName}
                      </span>
                      <div className="flex text-amber-400 text-[9px]">{renderStars(data.reviews[0].rating)}</div>
                    </div>
                    <p className="text-[10px] text-slate-600 line-clamp-2">
                      "{data.reviews[0].comment}"
                    </p>
                    {data.reviews[0].replyComment && (
                      <div className="pl-2 border-l-2 border-teal-500 text-[9px] text-teal-900 font-medium">
                        Owner: {data.reviews[0].replyComment.slice(0, 70)}...
                      </div>
                    )}
                  </div>
                )}

                {/* Footer indicator */}
                <div className="p-2 bg-slate-50 border-t border-slate-100 text-center text-[10px] text-slate-400">
                  Live Google Maps Mobile Preview
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Modal: Add Menu Item */}
      {showAddMenuModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-surface rounded-card max-w-md w-full p-6 shadow-2xl border border-line space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-ink">Add Menu Item to Google</h3>
              <button
                onClick={() => setShowAddMenuModal(false)}
                className="text-ink-subtle hover:text-ink-muted cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleAddMenuItem} className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-ink block mb-1">Item Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Pistachio Cardamom Danish"
                  value={newMenuItem.name}
                  onChange={(e) => setNewMenuItem({ ...newMenuItem, name: e.target.value })}
                  className="w-full text-xs p-2.5 bg-surface-muted border border-line rounded-control focus:outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-ink block mb-1">Category</label>
                {data.menuSections.length > 0 ? (
                  <select
                    value={newMenuItem.sectionId}
                    onChange={(e) => setNewMenuItem({ ...newMenuItem, sectionId: e.target.value })}
                    className="w-full text-xs p-2.5 bg-surface-muted border border-line rounded-control focus:outline-none font-semibold mb-2"
                  >
                    {data.menuSections.map((sec) => (
                      <option key={sec.id} value={sec.id}>
                        {sec.title}
                      </option>
                    ))}
                    <option value="NEW">+ Create New Category...</option>
                  </select>
                ) : null}

                {(data.menuSections.length === 0 || newMenuItem.sectionId === "NEW") && (
                  <input
                    type="text"
                    required
                    placeholder="e.g. Starters, Main Course, Beverages, Services"
                    value={newMenuItem.categoryName}
                    onChange={(e) => setNewMenuItem({ ...newMenuItem, categoryName: e.target.value })}
                    className="w-full text-xs p-2.5 bg-surface-muted border border-line rounded-control focus:outline-none"
                  />
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-ink block mb-1">Price (₹)</label>
                  <input
                    type="number"
                    required
                    placeholder="220"
                    value={newMenuItem.price}
                    onChange={(e) => setNewMenuItem({ ...newMenuItem, price: e.target.value })}
                    className="w-full text-xs p-2.5 bg-surface-muted border border-line rounded-control focus:outline-none font-mono"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-ink block mb-1">Dietary Tag</label>
                  <select
                    value={newMenuItem.dietaryTag}
                    onChange={(e) => setNewMenuItem({ ...newMenuItem, dietaryTag: e.target.value })}
                    className="w-full text-xs p-2.5 bg-surface-muted border border-line rounded-control focus:outline-none font-semibold"
                  >
                    <option value="VEGETARIAN">Vegetarian</option>
                    <option value="VEGAN">Vegan</option>
                    <option value="HALAL">Halal</option>
                    <option value="GLUTEN_FREE">Gluten-Free</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-ink block mb-1">Description (Optional)</label>
                <textarea
                  placeholder="Ingredients and culinary preparation details..."
                  rows={2}
                  value={newMenuItem.description}
                  onChange={(e) => setNewMenuItem({ ...newMenuItem, description: e.target.value })}
                  className="w-full text-xs p-2.5 bg-surface-muted border border-line rounded-control focus:outline-none"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddMenuModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-ink-muted hover:bg-surface-muted rounded-control cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold bg-teal-600 hover:bg-teal-700 text-white rounded-control shadow-card cursor-pointer"
                >
                  Add to Google Menu
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Create Google Post */}
      {showAddPostModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-surface rounded-card max-w-md w-full p-6 shadow-2xl border border-line space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-ink">Publish Google Post</h3>
              <button
                onClick={() => setShowAddPostModal(false)}
                className="text-ink-subtle hover:text-ink-muted cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreatePost} className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-ink block mb-1">Post Type</label>
                <div className="grid grid-cols-3 gap-2">
                  {["OFFER", "STANDARD", "EVENT"].map((type) => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => setNewPost({ ...newPost, topicType: type })}
                      className={`py-2 rounded-control text-xs font-semibold border transition-colors cursor-pointer ${
                        newPost.topicType === type
                          ? "bg-teal-50 text-teal-800 border-teal-500"
                          : "bg-surface-muted text-ink-muted border-line"
                      }`}
                    >
                      {type}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-ink block mb-1">Post Announcement</label>
                <textarea
                  required
                  rows={3}
                  placeholder="Share a seasonal offer, chef special, or announcement..."
                  value={newPost.summary}
                  onChange={(e) => setNewPost({ ...newPost, summary: e.target.value })}
                  className="w-full text-xs p-2.5 bg-surface-muted border border-line rounded-control focus:outline-none leading-relaxed"
                />
              </div>

              {newPost.topicType === "OFFER" && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-semibold text-ink block mb-1">Promo Code</label>
                    <input
                      type="text"
                      placeholder="e.g. TASTE20"
                      value={newPost.couponCode}
                      onChange={(e) => setNewPost({ ...newPost, couponCode: e.target.value })}
                      className="w-full text-xs p-2.5 bg-surface-muted border border-line rounded-control focus:outline-none font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-ink block mb-1">Valid Days</label>
                    <select
                      value={newPost.daysValid}
                      onChange={(e) => setNewPost({ ...newPost, daysValid: e.target.value })}
                      className="w-full text-xs p-2.5 bg-surface-muted border border-line rounded-control focus:outline-none font-semibold"
                    >
                      <option value="3">3 Days</option>
                      <option value="7">7 Days</option>
                      <option value="14">14 Days</option>
                      <option value="30">30 Days</option>
                    </select>
                  </div>
                </div>
              )}

              <div>
                <label className="text-xs font-semibold text-ink block mb-1">Call to Action Button</label>
                <select
                  value={newPost.callToAction}
                  onChange={(e) => setNewPost({ ...newPost, callToAction: e.target.value })}
                  className="w-full text-xs p-2.5 bg-surface-muted border border-line rounded-control focus:outline-none font-semibold"
                >
                  <option value="VIEW_ITEM">View Offer / Menu</option>
                  <option value="BOOK">Book Appointment / Table</option>
                  <option value="ORDER">Order Online</option>
                  <option value="LEARN_MORE">Learn More</option>
                </select>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddPostModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-ink-muted hover:bg-surface-muted rounded-control cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPublishingPost}
                  className="px-4 py-2 text-xs font-semibold bg-teal-600 hover:bg-teal-700 text-white rounded-control shadow-card cursor-pointer disabled:opacity-50"
                >
                  {isPublishingPost ? "Publishing..." : "Publish to Google Maps"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export { GoogleCommandCenterClient };
