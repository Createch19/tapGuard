"use client";

import { Badge, PageHeader } from "@/components/ui";
import { formatDateTime } from "@/lib/format-date";
import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  Save,
  CheckCircle,
  ShieldCheck,
  Mail,
  Globe,
  HelpCircle,
  Sparkles,
  MapPin,
  ExternalLink,
  Key,
  Building2,
  Unlink,
  RefreshCw,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  Sliders,
  ChevronDown,
  ChevronUp,
  Copy,
  Check,
  Bell,
  Send,
} from "lucide-react";

interface SettingsClientProps {
  tenant: {
    id: string;
    name: string;
    googleReviewUrl?: string | null;
    smartGateEnabled: boolean;
    alertEmail?: string | null;
    webhookUrl?: string | null;
    reviewAlertFilter?: string | null;
    reviewAlertEmail?: string | null;
    reviewAlertWebhook?: boolean;
    googleBusinessEmail?: string | null;
    googleAccountId?: string | null;
    googleLocationId?: string | null;
    accountName?: string | null;
    lastSyncedAt?: string | null;
    isVerified?: boolean;
    geminiApiKey?: string | null;
    brandTone?: string | null;
    replyLength?: string | null;
    customGoogleClientId?: string | null;
    customGoogleClientSecret?: string | null;
    isGoogleConnected: boolean;
    connectionStatus?: "CONNECTED" | "NEEDS_RECONNECT" | "DISCONNECTED";
    locations?: Array<{
      id: string;
      googleLocationId: string;
      title: string;
      storeCode?: string | null;
      locality?: string;
      addressLine?: string;
      isPrimaryBranch?: boolean;
    }>;
    hasGoogleCredentials?: boolean;
    isTenantCustomCredential?: boolean;
    suggestedRedirectUri?: string;
  };
  initialQuery?: {
    googleConnected?: boolean;
    accountEmail?: string | null;
    error?: string | null;
    errorDetail?: string | null;
    redirectUri?: string | null;
  };
}

// Friendly explanations for error codes returned by /api/auth/google/callback
function describeGoogleConnectError(code: string, detail: string | null, email: string | null): string {
  switch (code) {
    case "sandbox_disabled":
      return "Sample (sandbox) Google data is turned off on this server. Connect your real Google Business account instead.";
    case "missing_business_scope":
      return (
        "Google did not grant permission to manage your Business Profile.\n\n" +
        "Click Connect again and, on Google's permission screen, tick the box to " +
        "\"See, edit, create, and delete your Google business listings\" before continuing."
      );
    case "no_business_accounts":
      return (
        `No Google Business Profile was found for ${email || "that Google account"}.\n\n` +
        "Sign in with the Google account that owns or manages the business listing, then try again."
      );
    case "google_business_api_error":
      return (
        "Google rejected the Business Profile request, so the connection was not saved." +
        (detail ? `\n\nDetails: ${detail}` : "")
      );
    case "missing_refresh_token":
      return (
        "Google did not return offline access, so the connection would stop working after an hour.\n\n" +
        "Remove TapGenie at myaccount.google.com/permissions, then click Connect again."
      );
    case "access_denied":
      return "Google sign-in was cancelled, so nothing was connected.";
    default:
      return `Google Connection Notice: ${code}`;
  }
}

export default function SettingsClient({ tenant, initialQuery }: SettingsClientProps) {
  const queryGoogleConnected = initialQuery?.googleConnected || false;
  const queryAccountEmail = initialQuery?.accountEmail || null;
  const queryError = initialQuery?.error || null;
  const queryErrorDetail = initialQuery?.errorDetail || null;
  const queryRedirectUri = initialQuery?.redirectUri || null;

  const [googleReviewUrl, setGoogleReviewUrl] = useState(
    tenant.googleReviewUrl || ""
  );
  const [smartGateEnabled, setSmartGateEnabled] = useState(
    tenant.smartGateEnabled
  );
  const [alertEmail, setAlertEmail] = useState(tenant.alertEmail || "");
  const [webhookUrl, setWebhookUrl] = useState(tenant.webhookUrl || "");

  // Review Alerts (F3)
  const [reviewAlertFilter, setReviewAlertFilter] = useState(
    tenant.reviewAlertFilter || "ALL"
  );
  const [reviewAlertEmail, setReviewAlertEmail] = useState(
    tenant.reviewAlertEmail || ""
  );
  const [reviewAlertWebhook, setReviewAlertWebhook] = useState(
    tenant.reviewAlertWebhook ?? true
  );
  const [isTestingAlert, setIsTestingAlert] = useState(false);
  const [testAlertSuccess, setTestAlertSuccess] = useState<string | null>(null);

  // Google Business Profile & Gmail provisioning
  const [googleBusinessEmail, setGoogleBusinessEmail] = useState(
    tenant.googleBusinessEmail || ""
  );
  const [googleAccountId, setGoogleAccountId] = useState(
    tenant.googleAccountId || ""
  );
  const [googleLocationId, setGoogleLocationId] = useState(
    tenant.googleLocationId || ""
  );
  const [customGoogleClientId, setCustomGoogleClientId] = useState(
    tenant.customGoogleClientId || ""
  );
  const [customGoogleClientSecret, setCustomGoogleClientSecret] = useState(
    tenant.customGoogleClientSecret || ""
  );
  const [isGoogleConnected, setIsGoogleConnected] = useState(
    tenant.isGoogleConnected
  );
  const [connectionStatus, setConnectionStatus] = useState<"CONNECTED" | "NEEDS_RECONNECT" | "DISCONNECTED">(
    tenant.connectionStatus || (tenant.isGoogleConnected ? "CONNECTED" : "DISCONNECTED")
  );
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(
    tenant.lastSyncedAt || null
  );
  const [isSyncingGoogle, setIsSyncingGoogle] = useState(false);
  const [showManualFields, setShowManualFields] = useState(false);

  // Multi-location mapping
  const locations = tenant.locations || [];
  const [mappedLocationId, setMappedLocationId] = useState(
    tenant.googleLocationId || locations[0]?.googleLocationId || ""
  );
  const [isMappingLocation, setIsMappingLocation] = useState(false);

  const handleMapLocation = async (newLocationId: string) => {
    setMappedLocationId(newLocationId);
    setIsMappingLocation(true);
    try {
      const res = await fetch("/api/dashboard/google", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "map_location", locationId: newLocationId }),
      });
      const json = await res.json().catch(() => ({}));
      if (json.success) {
        setGoogleLocationId(newLocationId);
        setStatusMessage(json.message || "Location mapped successfully!");
        setSaveSuccess(true);
        setTimeout(() => setSaveSuccess(false), 4000);
      } else {
        alert(json.error || "Failed to map location");
      }
    } catch {
      alert("Error mapping location");
    } finally {
      setIsMappingLocation(false);
    }
  };

  // Gemini API provisioning & Reply behavior
  const [geminiApiKey, setGeminiApiKey] = useState(tenant.geminiApiKey || "");
  const [brandTone, setBrandTone] = useState(tenant.brandTone || "SOFT");
  const [replyLength, setReplyLength] = useState(tenant.replyLength || "2_SENTENCES");
  const [showApiKey, setShowApiKey] = useState(false);

  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [copiedRedirectUri, setCopiedRedirectUri] = useState(false);
  const [liveRedirectUri, setLiveRedirectUri] = useState<string>(() => {
    return queryRedirectUri || tenant.suggestedRedirectUri || "/api/auth/google/callback";
  });

  useEffect(() => {
    if (typeof window !== "undefined" && window.location.origin) {
      const origin = window.location.origin;
      if (queryRedirectUri && !queryRedirectUri.includes("localhost")) {
        setLiveRedirectUri(queryRedirectUri);
      } else if (
        !tenant.suggestedRedirectUri ||
        (tenant.suggestedRedirectUri.includes("localhost") && !origin.includes("localhost"))
      ) {
        setLiveRedirectUri(`${origin}/api/auth/google/callback`);
      } else {
        setLiveRedirectUri(tenant.suggestedRedirectUri);
      }
    }
  }, [tenant.suggestedRedirectUri, queryRedirectUri]);

  useEffect(() => {
    if (queryGoogleConnected) {
      setIsGoogleConnected(true);
      setSaveSuccess(true);
      if (queryAccountEmail) {
        setGoogleBusinessEmail(queryAccountEmail);
      }
      setStatusMessage(
        queryAccountEmail
          ? `Google Account (${queryAccountEmail}) successfully verified and connected!`
          : "Google Business Profile successfully authorized and connected!"
      );
      setTimeout(() => setSaveSuccess(false), 5000);
    } else if (queryError === "google_credentials_missing") {
      setStatusMessage("Google Cloud OAuth credentials not configured on server.");
    } else if (queryError) {
      alert(describeGoogleConnectError(queryError, queryErrorDetail, queryAccountEmail));
    }
  }, [queryGoogleConnected, queryAccountEmail, queryError, queryErrorDetail]);

  const handleSyncGoogle = async () => {
    setIsSyncingGoogle(true);
    try {
      const res = await fetch("/api/dashboard/google", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "resync" }),
      });
      const json = await res.json();
      if (json.success) {
        setLastSyncedAt(new Date().toISOString());
        setSaveSuccess(true);
        setStatusMessage(json.message || "Google Profile & Reviews synchronized!");
        setTimeout(() => setSaveSuccess(false), 4000);
      } else {
        alert(json.error || "Failed to synchronize with Google.");
      }
    } catch {
      alert("Failed to synchronize with Google.");
    } finally {
      setIsSyncingGoogle(false);
    }
  };

  const handleSendTestAlert = async (rating = 5) => {
    setIsTestingAlert(true);
    setTestAlertSuccess(null);
    try {
      const res = await fetch("/api/dashboard/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          testAlert: true,
          testRating: rating,
          alertEmail,
          reviewAlertEmail,
          webhookUrl,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Failed to send test alert");
      }
      setTestAlertSuccess(data.message || "Test alert dispatched successfully!");
      setTimeout(() => setTestAlertSuccess(null), 5000);
    } catch (err: any) {
      alert(err.message || "Error sending test alert");
    } finally {
      setIsTestingAlert(false);
    }
  };

  const webhookMissingUrl = reviewAlertWebhook && !webhookUrl.trim();
  const testAlertTargetMissing = !alertEmail.trim() && !reviewAlertEmail.trim() && !webhookUrl.trim();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (webhookMissingUrl) {
      alert("Webhook alerts are on, but no Webhook URL is set. Add a URL above or turn webhook dispatch off.");
      return;
    }
    setIsSaving(true);
    setSaveSuccess(false);

    try {
      const res = await fetch("/api/dashboard/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          googleReviewUrl,
          smartGateEnabled,
          alertEmail,
          webhookUrl,
          reviewAlertFilter,
          reviewAlertEmail,
          reviewAlertWebhook,
          googleBusinessEmail,
          googleAccountId,
          googleLocationId,
          geminiApiKey,
          brandTone,
          replyLength,
          customGoogleClientId,
          customGoogleClientSecret,
        }),
      });

      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Failed to save settings");

      if (googleBusinessEmail || googleAccountId) {
        setIsGoogleConnected(true);
      }

      setSaveSuccess(true);
      setStatusMessage("Settings and Google provisions saved successfully!");
      setTimeout(() => setSaveSuccess(false), 4000);
    } catch (err: any) {
      alert(err?.message || "Error updating settings.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDisconnectGoogle = async () => {
    if (!confirm("Are you sure you want to disconnect Google Business Profile? This will revoke the OAuth authorization and remove all cached reviews, locations, and analytics from TapGenie.")) {
      return;
    }

    try {
      const res = await fetch("/api/dashboard/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ disconnectGoogle: true }),
      });
      const json = await res.json().catch(() => ({}));

      if (res.ok) {
        setIsGoogleConnected(false);
        setConnectionStatus("DISCONNECTED");
        setGoogleBusinessEmail("");
        setGoogleAccountId("");
        setGoogleLocationId("");
        setSaveSuccess(true);
        setStatusMessage(json.message || "Google Business connection revoked and cached data cleared.");
        setTimeout(() => setSaveSuccess(false), 4000);
      } else {
        alert(json.error || "Failed to disconnect Google account.");
      }
    } catch {
      alert("Failed to disconnect Google account.");
    }
  };

  return (
    <div className="space-y-6 max-w-4xl pb-16">
      <PageHeader
        title="Settings"
        description="Your Google review link, Google Business Profile connection, Gemini AI key and alerts."
        actions={
          saveSuccess ? (
            <Badge tone="success">
              <CheckCircle />
              {statusMessage || "Saved"}
            </Badge>
          ) : undefined
        }
      />

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* SECTION 1: Google Review Direct Link */}
        <div className="bg-surface p-6 sm:p-7 rounded-card border border-line shadow-card space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-control bg-teal-50 text-teal-600 flex items-center justify-center font-semibold">
              G
            </div>
            <div>
              <h2 className="text-sm font-semibold text-ink">
                Google Review Direct Link
              </h2>
              <p className="text-xs text-ink-subtle">
                The link customers use to leave a Google review.
              </p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-ink mb-1">
              Google Review Direct Link *
            </label>
            <div className="relative">
              <Globe className="w-4 h-4 text-ink-subtle absolute left-3.5 top-3" />
              <input
                type="url"
                required
                value={googleReviewUrl}
                onChange={(e) => setGoogleReviewUrl(e.target.value)}
                placeholder="https://g.page/r/your-business/review or https://search.google.com/local/writereview?placeid=..."
                className="w-full pl-10 pr-4 py-2.5 bg-surface-muted border border-line rounded-card text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 font-mono text-ink"
              />
            </div>
            <p className="text-xs text-ink-subtle mt-1.5">
              Copy this link from your Google Business Profile dashboard by clicking "Ask for reviews".
            </p>
          </div>
        </div>

        {/* SECTION 2: Google Business Profile & Permissions */}
        <div className="bg-surface p-6 sm:p-7 rounded-card border border-line shadow-card space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-line">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-control bg-blue-50 text-blue-600 flex items-center justify-center font-semibold">
                <MapPin className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-ink">
                  Google Business Profile & Permissions
                </h2>
                <p className="text-xs text-ink-subtle">
                  Authorize TapGenie to sync live Google Maps reviews, customer Q&A, and menu availability
                </p>
              </div>
            </div>

            {connectionStatus === "CONNECTED" ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                Connected & Verified
              </span>
            ) : connectionStatus === "NEEDS_RECONNECT" ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200 shrink-0">
                <AlertCircle className="w-3.5 h-3.5 text-amber-600" />
                Needs Reconnect
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-surface-muted text-ink-muted border border-line shrink-0">
                Not Connected
              </span>
            )}
          </div>

          {/* Reconnect Prompt Banner when token expired or revoked */}
          {connectionStatus === "NEEDS_RECONNECT" && (
            <div className="p-4 rounded-card bg-amber-50 border border-amber-200/90 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <h4 className="text-xs font-semibold text-amber-950">Google Authorization Expired or Revoked</h4>
                  <p className="text-xs text-amber-800 mt-0.5">
                    Your Google OAuth authorization has expired or was revoked. Reconnect your account to resume syncing reviews and managing your business profile.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Link
                  href="/api/auth/google/connect"
                  prefetch={false}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white font-semibold text-xs rounded-control shadow-card transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Reconnect Account</span>
                </Link>
                <button
                  type="button"
                  onClick={handleDisconnectGoogle}
                  className="px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 rounded-control cursor-pointer"
                >
                  Clear Cached Data
                </button>
              </div>
            </div>
          )}

          {isGoogleConnected ? (
            /* --- STATE A: CONNECTED & VERIFIED --- */
            <div className="space-y-4">
              <div className="p-4 rounded-card bg-success-soft border border-success/20 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span className="text-sm font-semibold text-ink">
                      {tenant.accountName || tenant.name}
                    </span>
                    <span className="text-xs font-mono px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-semibold">
                      Google Maps Verified
                    </span>
                  </div>
                  <p className="text-xs text-ink-muted font-mono">
                    {googleBusinessEmail || "Verified Owner / Manager"}
                  </p>
                  {lastSyncedAt && (
                    <p className="text-xs text-ink-subtle">
                      Last synchronized: {formatDateTime(lastSyncedAt)}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isSyncingGoogle}
                    onClick={handleSyncGoogle}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-surface hover:bg-surface-muted text-ink border border-line font-semibold text-xs rounded-control shadow-card transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 text-teal-600 ${isSyncingGoogle ? "animate-spin" : ""}`} />
                    <span>{isSyncingGoogle ? "Syncing..." : "Sync Now"}</span>
                  </button>

                  <Link
                    href="/dashboard/google"
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-primary hover:bg-primary-hover text-white font-semibold text-xs rounded-control shadow-card transition-colors"
                  >
                    <span>Google Profile</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>

                  <button
                    type="button"
                    onClick={handleDisconnectGoogle}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-rose-600 hover:text-rose-800 hover:bg-rose-50 font-semibold text-xs rounded-control transition-colors cursor-pointer"
                  >
                    <Unlink className="w-3.5 h-3.5" />
                    <span>Disconnect</span>
                  </button>
                </div>
              </div>

              {/* Mapped Location Picker Card */}
              {locations.length > 0 && (
                <div className="p-4 rounded-card bg-surface border border-line space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <MapPin className="w-4 h-4 text-teal-600" />
                      <h4 className="text-xs font-semibold text-ink">
                        Mapped Storefront Location
                      </h4>
                    </div>
                    <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-surface-muted text-ink-muted">
                      {locations.length} {locations.length === 1 ? "Storefront Discovered" : "Storefronts Discovered"}
                    </span>
                  </div>

                  {locations.length > 1 ? (
                    <div className="space-y-2">
                      <p className="text-xs text-ink-muted">
                        Choose which Google Maps listing belongs to this dashboard and your cards:
                      </p>
                      <div className="flex items-center gap-2">
                        <select
                          value={mappedLocationId}
                          onChange={(e) => handleMapLocation(e.target.value)}
                          disabled={isMappingLocation}
                          className="flex-1 px-3.5 py-2.5 bg-surface-muted border border-line rounded-control text-sm font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-teal-500 cursor-pointer disabled:opacity-50"
                        >
                          {locations.map((loc) => (
                            <option key={loc.id} value={loc.googleLocationId}>
                              {loc.title} {loc.locality ? `— ${loc.locality}` : ""} {loc.isPrimaryBranch ? "⭐ (Active Primary)" : ""}
                            </option>
                          ))}
                        </select>
                        {isMappingLocation && (
                          <RefreshCw className="w-4 h-4 text-teal-600 animate-spin shrink-0" />
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between p-3 bg-surface-muted rounded-control border border-line">
                      <div className="space-y-0.5">
                        <p className="text-xs font-semibold text-ink">{locations[0]?.title || tenant.name}</p>
                        <p className="text-xs text-ink-muted font-mono">
                          {[locations[0]?.addressLine, locations[0]?.locality].filter(Boolean).join(", ") || "Active Verified Location"}
                        </p>
                      </div>
                      <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 shrink-0">
                        Active Primary
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Collapsible Advanced Credentials view */}
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setShowManualFields(!showManualFields)}
                  className="inline-flex items-center gap-1.5 text-xs text-ink-muted hover:text-ink font-semibold cursor-pointer"
                >
                  <Sliders className="w-3.5 h-3.5" />
                  <span>{showManualFields ? "Hide Technical Profile IDs" : "View Technical Profile IDs (Account & Location)"}</span>
                  {showManualFields ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                </button>

                {showManualFields && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-3 pt-3 border-t border-line animate-in fade-in duration-200">
                    <div>
                      <label className="block text-xs font-semibold text-ink-muted mb-1">
                        Google Business Account ID
                      </label>
                      <input
                        type="text"
                        value={googleAccountId}
                        onChange={(e) => setGoogleAccountId(e.target.value)}
                        placeholder="accounts/1098471209348128..."
                        className="w-full px-4 py-2 bg-surface-muted border border-line rounded-control text-xs font-mono text-ink focus:outline-none focus:ring-2 focus:ring-teal-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-ink-muted mb-1">
                        Google Location / Place ID
                      </label>
                      <input
                        type="text"
                        value={googleLocationId}
                        onChange={(e) => setGoogleLocationId(e.target.value)}
                        placeholder="locations/8923471029..."
                        className="w-full px-4 py-2 bg-surface-muted border border-line rounded-control text-xs font-mono text-ink focus:outline-none focus:ring-2 focus:ring-teal-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-ink-muted mb-1">
                        Tenant Custom Google Client ID (Optional)
                      </label>
                      <input
                        type="text"
                        value={customGoogleClientId}
                        onChange={(e) => setCustomGoogleClientId(e.target.value)}
                        placeholder="Overrides platform app for this tenant"
                        className="w-full px-4 py-2 bg-surface-muted border border-line rounded-control text-xs font-mono text-ink focus:outline-none focus:ring-2 focus:ring-teal-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-ink-muted mb-1">
                        Tenant Custom Google Client Secret (Optional)
                      </label>
                      <input
                        type="password"
                        value={customGoogleClientSecret}
                        onChange={(e) => setCustomGoogleClientSecret(e.target.value)}
                        placeholder="Overrides platform app for this tenant"
                        className="w-full px-4 py-2 bg-surface-muted border border-line rounded-control text-xs font-mono text-ink focus:outline-none focus:ring-2 focus:ring-teal-500"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* --- STATE B: UNCONNECTED - 1-CLICK GOOGLE AUTHORIZATION --- */
            <div className="space-y-4">
              <div className="p-5 rounded-card bg-surface-muted border border-line space-y-4">
                <div className="space-y-1.5">
                  <h3 className="text-sm font-semibold text-ink">
                    Authorize TapGenie on Google Business Profile
                  </h3>
                  <p className="text-xs text-ink-muted leading-relaxed">
                    Connect your official business account to delegate permissions. Once connected, TapGenie automatically fetches your live storefront reviews, enables Gemini AI reply drafting, and monitors Google Maps Q&A.
                  </p>
                </div>

                {/* Permissions Breakdown */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="p-2.5 rounded-control bg-surface border border-line flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-xs font-semibold text-ink">Read & Reply Reviews</p>
                      <p className="text-xs text-ink-subtle">Sync customer reviews in real-time</p>
                    </div>
                  </div>

                  <div className="p-2.5 rounded-control bg-surface border border-line flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-xs font-semibold text-ink">Google Maps Q&A</p>
                      <p className="text-xs text-ink-subtle">Detect & answer store questions</p>
                    </div>
                  </div>

                  <div className="p-2.5 rounded-control bg-surface border border-line flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-xs font-semibold text-ink">Live Menu & Hours</p>
                      <p className="text-xs text-ink-subtle">Push availability directly to Search</p>
                    </div>
                  </div>
                </div>

                {/* Live Google Cloud Setup Warning if keys missing */}
                {(!tenant.hasGoogleCredentials || queryError === "google_credentials_missing") ? (
                  <div className="p-4 bg-amber-50 rounded-card border border-amber-200/90 space-y-3">
                    <div className="flex items-start gap-2.5">
                      <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <p className="text-xs font-semibold text-amber-950">
                          Google Cloud OAuth Credentials Required for Live Accounts
                        </p>
                        <p className="text-xs text-amber-800 leading-relaxed">
                          To connect real Google accounts and request permission on <code className="bg-amber-100 font-mono px-1 rounded">accounts.google.com</code>, add <code className="bg-amber-100 font-mono px-1 rounded">GOOGLE_CLIENT_ID</code> and <code className="bg-amber-100 font-mono px-1 rounded">GOOGLE_CLIENT_SECRET</code> to your production environment variables (e.g. Netlify / Vercel), or configure them in Super Admin under <Link href="/admin/plan-config" className="underline font-semibold text-amber-950 hover:text-black">Plan Config</Link> (takes effect immediately without redeploy).
                        </p>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-amber-200/60">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 mb-1.5">
                        <span className="text-xs font-semibold text-amber-900">
                          Authorized Redirect URI for Google Cloud Console:
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(liveRedirectUri);
                            setCopiedRedirectUri(true);
                            setTimeout(() => setCopiedRedirectUri(false), 2500);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-amber-200/70 hover:bg-amber-200 text-amber-950 rounded-control text-xs font-semibold transition-colors cursor-pointer self-start sm:self-auto"
                        >
                          {copiedRedirectUri ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{copiedRedirectUri ? "Copied to Clipboard!" : "Copy URI"}</span>
                        </button>
                      </div>
                      <div className="px-3 py-2 bg-surface rounded-control border border-amber-200/80 font-mono text-xs text-ink select-all overflow-x-auto">
                        {liveRedirectUri}
                      </div>
                    </div>
                  </div>
                ) : tenant.isTenantCustomCredential ? (
                  <div className="flex items-center gap-2 p-2.5 bg-teal-50 rounded-control border border-teal-200 text-xs text-teal-800">
                    <span className="w-2 h-2 rounded-full bg-teal-500" />
                    <span className="font-semibold">Tenant Custom OAuth Active: Using custom Google Cloud credentials configured specifically for this business in the database.</span>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 p-2.5 bg-emerald-50 rounded-control border border-emerald-200 text-xs text-emerald-800">
                    <span className="w-2 h-2 rounded-full bg-emerald-500" />
                    <span className="font-semibold">Platform Integration Active: Live Google Cloud OAuth ready. Clicking below redirects to Google accounts consent screen.</span>
                  </div>
                )}

                {/* 1-Click Authorize Button */}
                <div className="pt-1 flex flex-col sm:flex-row sm:items-center gap-3">
                  <Link
                    href="/api/auth/google/connect"
                    prefetch={false}
                    className="inline-flex items-center justify-center gap-3 px-6 py-3 bg-surface hover:bg-surface-muted text-ink font-semibold text-sm rounded-control border border-slate-300 shadow-card transition-all hover:scale-101 active:scale-99 cursor-pointer"
                  >
                    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                    </svg>
                    <span>Connect Official Google Account</span>
                  </Link>

                  <button
                    type="button"
                    onClick={() => setShowManualFields(!showManualFields)}
                    className="inline-flex items-center gap-1.5 text-xs text-ink-muted hover:text-ink font-semibold cursor-pointer px-2 py-1"
                  >
                    <Sliders className="w-3.5 h-3.5" />
                    <span>{showManualFields ? "Hide manual entry" : "Enter IDs & Custom Keys manually"}</span>
                  </button>
                </div>
              </div>


              {/* Manual Entry Fallback */}
              {showManualFields && (
                <div className="p-4 rounded-card border border-line bg-surface space-y-4 animate-in fade-in duration-200">
                  <p className="text-xs font-semibold text-ink">
                    Manual Credential Provisioning & Custom App
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-ink mb-1">
                        Management Gmail
                      </label>
                      <input
                        type="email"
                        value={googleBusinessEmail}
                        onChange={(e) => setGoogleBusinessEmail(e.target.value)}
                        placeholder="owner@business.com"
                        className="w-full px-4 py-2.5 bg-surface-muted border border-line rounded-control text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 text-ink"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-ink mb-1">
                        Google Business Account ID
                      </label>
                      <input
                        type="text"
                        value={googleAccountId}
                        onChange={(e) => setGoogleAccountId(e.target.value)}
                        placeholder="accounts/1098471209348128..."
                        className="w-full px-4 py-2.5 bg-surface-muted border border-line rounded-control text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono text-ink"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-ink mb-1">
                        Google Location ID or Place ID
                      </label>
                      <input
                        type="text"
                        value={googleLocationId}
                        onChange={(e) => setGoogleLocationId(e.target.value)}
                        placeholder="locations/8923471029 or Place ID (e.g. ChIJ...)"
                        className="w-full px-4 py-2.5 bg-surface-muted border border-line rounded-control text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono text-ink"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-ink mb-1">
                        Tenant Custom Google Client ID (Optional)
                      </label>
                      <input
                        type="text"
                        value={customGoogleClientId}
                        onChange={(e) => setCustomGoogleClientId(e.target.value)}
                        placeholder="Overrides platform app for this tenant"
                        className="w-full px-4 py-2.5 bg-surface-muted border border-line rounded-control text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono text-ink"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-ink mb-1">
                        Tenant Custom Google Client Secret (Optional)
                      </label>
                      <input
                        type="password"
                        value={customGoogleClientSecret}
                        onChange={(e) => setCustomGoogleClientSecret(e.target.value)}
                        placeholder="Overrides platform app for this tenant"
                        className="w-full px-4 py-2.5 bg-surface-muted border border-line rounded-control text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono text-ink"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* SECTION 3: Google Gemini AI API Provisioning */}
        <div className="bg-surface p-6 sm:p-7 rounded-card border border-line shadow-card space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-control bg-teal-50 text-teal-600 flex items-center justify-center font-semibold">
                <Sparkles className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-ink">
                  Google Gemini AI API Provisioning
                </h2>
                <p className="text-xs text-ink-subtle">
                  Powers instant smart review replies and automated Maps Q&A grounding.
                </p>
              </div>
            </div>

            <a
              href="https://aistudio.google.com/app/apikey"
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-semibold text-teal-700 hover:text-teal-800 inline-flex items-center gap-1"
            >
              <span>Get Free Gemini Key</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>

          <div>
            <label className="block text-xs font-semibold text-ink mb-1">
              Gemini API Key (Google AI Studio)
            </label>
            <div className="relative">
              <Key className="w-4 h-4 text-ink-subtle absolute left-3.5 top-3" />
              <input
                type={showApiKey ? "text" : "password"}
                value={geminiApiKey}
                onChange={(e) => setGeminiApiKey(e.target.value)}
                placeholder="AIzaSy... (Leave empty to use TapGenie managed Gemini key)"
                className="w-full pl-10 pr-20 py-2.5 bg-surface-muted border border-line rounded-card text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 font-mono text-ink"
              />
              <button
                type="button"
                onClick={() => setShowApiKey(!showApiKey)}
                className="absolute right-3.5 top-2.5 text-xs text-ink-subtle hover:text-ink-muted font-semibold cursor-pointer"
              >
                {showApiKey ? "Hide" : "Show"}
              </button>
            </div>
            <p className="text-xs text-ink-subtle mt-1.5">
              Provides dedicated AI quota for your business. If left blank, TapGenie platform-managed Gemini AI is used.
            </p>
          </div>

          {/* AI Review Reply Preferences (Tone & Sentence Length) */}
          <div className="pt-4 border-t border-line grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">
                AI Reply Tone
              </label>
              <select
                value={brandTone}
                onChange={(e) => setBrandTone(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-surface-muted border border-line rounded-card text-sm font-medium text-ink focus:outline-none focus:ring-2 focus:ring-teal-500 cursor-pointer"
              >
                <option value="SOFT">🌸 Soft & Humble (Gentle & Modest)</option>
                <option value="WARM">☀️ Warm & Hospitable (Friendly & Welcoming)</option>
                <option value="PROFESSIONAL">💼 Professional (Polite & Formal)</option>
                <option value="ENTHUSIASTIC">⚡ Enthusiastic (Energetic & Excited)</option>
                <option value="CASUAL">☕ Casual & Friendly (Relaxed & Modern)</option>
              </select>
              <p className="text-xs text-ink-subtle mt-1">
                Defines the attitude and personality Gemini uses when replying to customer comments.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">
                Reply Sentence Length
              </label>
              <select
                value={replyLength}
                onChange={(e) => setReplyLength(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-surface-muted border border-line rounded-card text-sm font-medium text-ink focus:outline-none focus:ring-2 focus:ring-teal-500 cursor-pointer"
              >
                <option value="1_SENTENCE">1 Sentence (Quick, punchy & direct)</option>
                <option value="2_SENTENCES">2 Sentences (Standard balanced reply)</option>
                <option value="3_4_SENTENCES">3 to 4 Sentences (Detailed & in-depth)</option>
              </select>
              <p className="text-xs text-ink-subtle mt-1">
                How many sentences Gemini writes. It strictly respects this length limit.
              </p>
            </div>
          </div>
        </div>

        {/* SECTION 4: Rating screen & alerts */}
        <div className="bg-surface p-6 sm:p-7 rounded-card border border-line shadow-card space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-control bg-teal-50 text-teal-600 flex items-center justify-center font-semibold">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-ink">
                Rating screen & alerts
              </h2>
              <p className="text-xs text-ink-subtle">
                Show a star rating first and get alerts when customers send private feedback.
              </p>
            </div>
          </div>

          <label className="flex items-start gap-3 p-4 rounded-card bg-surface-muted border border-line cursor-pointer">
            <input
              type="checkbox"
              checked={smartGateEnabled}
              onChange={(e) => setSmartGateEnabled(e.target.checked)}
              className="mt-0.5 w-4 h-4 text-teal-600 rounded border-slate-300 focus:ring-teal-500"
            />
            <div>
              <span className="font-semibold text-xs text-ink block">
                Show a rating screen first
              </span>
              <span className="text-xs text-ink-muted">
                Customers pick a star rating, then see AI review suggestions and a private feedback option.
              </span>
            </div>
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">
                Alert email (for private feedback)
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-ink-subtle absolute left-3.5 top-3" />
                <input
                  type="email"
                  value={alertEmail}
                  onChange={(e) => setAlertEmail(e.target.value)}
                  placeholder="manager@venue.com"
                  className="w-full pl-10 pr-4 py-2.5 bg-surface-muted border border-line rounded-card text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 text-ink"
                />
              </div>
              <p className="text-xs text-ink-subtle mt-1">
                {alertEmail.trim()
                  ? "Private-feedback alerts go to this email."
                  : "Add an email so private-feedback alerts reach you — without it, alerts only appear in the dashboard."}
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">
                Webhook URL (Slack, WhatsApp, CRM)
              </label>
              <input
                type="url"
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                placeholder="https://hooks.slack.com/services/..."
                aria-invalid={webhookMissingUrl}
                className="w-full px-4 py-2.5 bg-surface-muted border border-line rounded-card text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 text-ink"
              />
              {webhookMissingUrl && (
                <p className="text-xs text-rose-600 mt-1">
                  Webhook dispatch is on below, but this URL is empty — add a URL or turn dispatch off.
                </p>
              )}
            </div>
          </div>
        </div>

        {/* SECTION 5: Real-time Google Review Alerts (Resend Email & Webhook) */}
        <div className="bg-surface p-6 sm:p-7 rounded-card border border-line shadow-card space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-control bg-amber-50 text-amber-600 flex items-center justify-center font-semibold">
                <Bell className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-ink flex items-center gap-2">
                  <span>Google Review Alerts</span>
                  <span className="px-2 py-0.5 text-xs bg-amber-100 text-amber-800 rounded-md font-semibold">LIVE NOTIFICATIONS</span>
                </h2>
                <p className="text-xs text-ink-subtle">
                  Receive instant alerts via email and webhooks whenever a customer leaves a review on Google.
                </p>
              </div>
            </div>

            {/* Test Alert Button */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isTestingAlert || testAlertTargetMissing}
                onClick={() => handleSendTestAlert(5)}
                className="px-3.5 py-1.5 bg-surface-muted hover:bg-slate-200 text-ink rounded-control text-xs font-semibold inline-flex items-center gap-1.5 transition-all disabled:opacity-40 cursor-pointer"
                title={testAlertTargetMissing ? "Add an alert email or webhook URL first" : "Send a sample test notification to verify delivery"}
              >
                <Send className="w-3.5 h-3.5" />
                <span>{isTestingAlert ? "Sending Test..." : "Send Test Alert"}</span>
              </button>
            </div>
          </div>

          {testAlertTargetMissing && (
            <p className="text-xs text-ink-subtle">
              Add an alert email or webhook URL above to enable the test alert.
            </p>
          )}

          {testAlertSuccess && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium rounded-control flex items-center gap-2 animate-in fade-in">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{testAlertSuccess}</span>
            </div>
          )}

          {/* Alert Preference / Rating Range */}
          <div className="space-y-3">
            <label className="block text-xs font-semibold text-ink">
              Alert Trigger Preference (Rating Range)
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                {
                  id: "ALL",
                  label: "All Reviews (1★ to 5★)",
                  desc: "Get notified for every single review on Google.",
                  badge: "Recommended",
                },
                {
                  id: "CRITICAL",
                  label: "Critical Only (1★ to 3★)",
                  desc: "Only alert me about low ratings that need a quick reply.",
                  badge: "Urgent focus",
                },
                {
                  id: "OFF",
                  label: "Disabled",
                  desc: "Mute review alerts. Reviews will still sync to inbox.",
                  badge: "Muted",
                },
              ].map((opt) => (
                <div
                  key={opt.id}
                  onClick={() => setReviewAlertFilter(opt.id)}
                  className={`p-4 rounded-card border cursor-pointer transition-all ${
                    reviewAlertFilter === opt.id
                      ? "border-amber-500 bg-amber-50/50 ring-2 ring-amber-500/20"
                      : "border-line hover:border-slate-300 bg-surface-muted/40"
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="font-semibold text-xs text-ink">{opt.label}</span>
                    <span className={`text-xs px-2 py-0.5 rounded font-semibold ${
                      reviewAlertFilter === opt.id
                        ? "bg-amber-200/80 text-amber-900"
                        : "bg-slate-200/60 text-ink-muted"
                    }`}>
                      {opt.badge}
                    </span>
                  </div>
                  <p className="text-xs text-ink-muted leading-relaxed">{opt.desc}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Delivery Configuration */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-line">
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">
                Recipient Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-ink-subtle absolute left-3.5 top-3" />
                <input
                  type="email"
                  value={reviewAlertEmail}
                  onChange={(e) => setReviewAlertEmail(e.target.value)}
                  placeholder={alertEmail || "owner@business.com"}
                  className="w-full pl-10 pr-4 py-2.5 bg-surface-muted border border-line rounded-card text-sm focus:outline-none focus:ring-2 focus:ring-amber-500 text-ink"
                />
              </div>
              <p className="text-xs text-ink-subtle mt-1">
                {reviewAlertEmail
                  ? "Custom email for Google review alerts."
                  : alertEmail
                  ? `Defaults to primary alert email (${alertEmail}).`
                  : "Leave blank to use primary alert email above, or specify a dedicated recipient."}
              </p>
            </div>

            <div className="flex flex-col justify-between">
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  Webhook Dispatch
                </label>
                <label className="flex items-start gap-2.5 p-3 rounded-card bg-surface-muted border border-line cursor-pointer">
                  <input
                    type="checkbox"
                    checked={reviewAlertWebhook}
                    onChange={(e) => setReviewAlertWebhook(e.target.checked)}
                    className="mt-0.5 w-4 h-4 text-amber-600 rounded border-slate-300 focus:ring-amber-500"
                  />
                  <div>
                    <span className="font-semibold text-xs text-ink block">
                      Post to Webhook URL
                    </span>
                    <span className="text-xs text-ink-muted">
                      Dispatches JSON payload with reviewer, stars, comment & direct inbox link to your configured Webhook URL.
                    </span>
                  </div>
                </label>
              </div>
            </div>
          </div>
        </div>

        {/* Submit Button */}
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={isSaving}
            className="px-6 py-3 bg-teal-600 hover:bg-teal-700 text-white font-semibold text-sm rounded-card shadow-card inline-flex items-center gap-2 cursor-pointer transition-all active:scale-98 disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>{isSaving ? "Saving..." : "Save Settings & Provisions"}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
