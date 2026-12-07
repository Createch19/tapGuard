"use client";

import React, { useState, useMemo } from "react";
import {
  Star,
  Search,
  RefreshCw,
  ExternalLink,
  Sparkles,
  Send,
  CheckCircle2,
  Copy,
  Check,
  MessageSquare,
  Percent,
  X,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardBody,
  EmptyState,
  Input,
  PageHeader,
  Segmented,
  Select,
  StatCard,
  Textarea,
} from "@/components/ui";
import { formatDate } from "@/lib/format-date";

export interface ReviewItem {
  id: string;
  googleReviewId: string;
  reviewerName: string;
  reviewerPhotoUrl: string | null;
  isAnonymous: boolean;
  rating: number;
  comment: string | null;
  replyComment: string | null;
  replyUpdatedAt: string | null;
  geminiDraftReply: string | null;
  reviewCreatedAt: string;
  locationTitle: string;
}

interface ReviewInboxClientProps {
  tenant: {
    id: string;
    name: string;
    googleReviewUrl: string | null;
    isConnected: boolean;
    brandTone: string;
    replyLength: string;
  };
  initialReviews: ReviewItem[];
}

type ReplyFilter = "all" | "unreplied" | "replied";
type RatingFilter = "all" | 5 | 4 | 3 | 2 | 1;
type DateFilter = "all" | "7d" | "30d" | "90d";

export default function ReviewInboxClient({
  tenant,
  initialReviews,
}: ReviewInboxClientProps) {
  const [reviews, setReviews] = useState<ReviewItem[]>(initialReviews);
  const [searchQuery, setSearchQuery] = useState("");
  const [replyFilter, setReplyFilter] = useState<ReplyFilter>("all");
  const [ratingFilter, setRatingFilter] = useState<RatingFilter>("all");
  const [dateFilter, setDateFilter] = useState<DateFilter>("all");
  // Captured once per visit so the date filter stays stable while the page is open.
  const [now] = useState(() => Date.now());

  // AI Tone & Length for this session
  const [replyTone, setReplyTone] = useState(tenant.brandTone || "SOFT");
  const [replyLength, setReplyLength] = useState(tenant.replyLength || "2_SENTENCES");

  // Per-review state
  const [generatingId, setGeneratingId] = useState<string | null>(null);
  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Syncing state
  const [isSyncing, setIsSyncing] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  // KPI Calculations
  const totalCount = reviews.length;
  const unrepliedCount = reviews.filter((r) => !r.replyComment).length;
  const avgRating =
    totalCount > 0
      ? (reviews.reduce((sum, r) => sum + r.rating, 0) / totalCount).toFixed(1)
      : "5.0";
  const fiveStarCount = reviews.filter((r) => r.rating === 5).length;

  // Filter & Search Logic
  const filteredReviews = useMemo(() => {
    return reviews.filter((rev) => {
      // 1. Text Search
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase().trim();
        const nameMatch = rev.reviewerName.toLowerCase().includes(query);
        const commentMatch = (rev.comment || "").toLowerCase().includes(query);
        if (!nameMatch && !commentMatch) return false;
      }

      // 2. Reply Status Filter
      if (replyFilter === "unreplied" && rev.replyComment) return false;
      if (replyFilter === "replied" && !rev.replyComment) return false;

      // 3. Rating Filter
      if (ratingFilter !== "all" && rev.rating !== ratingFilter) return false;

      // 4. Date Range Filter
      if (dateFilter !== "all") {
        const reviewDate = new Date(rev.reviewCreatedAt).getTime();
        const daysAgo = (now - reviewDate) / (1000 * 60 * 60 * 24);

        if (dateFilter === "7d" && daysAgo > 7) return false;
        if (dateFilter === "30d" && daysAgo > 30) return false;
        if (dateFilter === "90d" && daysAgo > 90) return false;
      }

      return true;
    });
  }, [reviews, searchQuery, replyFilter, ratingFilter, dateFilter, now]);

  // Sync with Google API
  const handleSync = async () => {
    setIsSyncing(true);
    try {
      const res = await fetch("/api/dashboard/google", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "resync" }),
      });
      const json = await res.json();
      if (json.success && json.data) {
        setReviews(json.data.reviews || []);
        showToast("Reviews synced from Google.");
      } else {
        showToast(json.error || "Sync completed.");
      }
    } catch {
      showToast("Failed to sync reviews with Google.");
    } finally {
      setIsSyncing(false);
    }
  };

  // Generate Reply with Gemini
  const handleGenerateReply = async (reviewId: string) => {
    setGeneratingId(reviewId);
    try {
      const res = await fetch("/api/dashboard/google/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "generate_reply",
          reviewId,
          customTone: replyTone,
          customLength: replyLength,
        }),
      });
      const json = await res.json();
      if (json.success && json.draft) {
        setDrafts((prev) => ({ ...prev, [reviewId]: json.draft }));
        showToast("AI draft ready. Check it before publishing.");
      } else {
        showToast(json.error || "Failed to generate reply.");
      }
    } catch {
      showToast("Error generating reply.");
    } finally {
      setGeneratingId(null);
    }
  };

  // Publish Reply to Google Maps
  // `shownText` is what the box displays: a draft from this visit, or the one saved earlier.
  const handlePublishReply = async (reviewId: string, shownText?: string) => {
    const text = drafts[reviewId] ?? shownText;
    if (!text || !text.trim()) {
      showToast("Write a reply first.");
      return;
    }

    setPublishingId(reviewId);
    try {
      const res = await fetch("/api/dashboard/google/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "publish_reply",
          reviewId,
          replyText: text.trim(),
        }),
      });
      const json = await res.json();
      if (json.success) {
        setReviews((prev) =>
          prev.map((r) =>
            r.id === reviewId
              ? {
                  ...r,
                  replyComment: text.trim(),
                  replyUpdatedAt: new Date().toISOString(),
                }
              : r
          )
        );
        showToast("Reply published to Google.");
      } else {
        showToast(json.error || "Failed to publish reply.");
      }
    } catch {
      showToast("Error publishing reply to Google.");
    } finally {
      setPublishingId(null);
    }
  };

  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    replyFilter !== "all" ||
    ratingFilter !== "all" ||
    dateFilter !== "all";

  const clearFilters = () => {
    setSearchQuery("");
    setReplyFilter("all");
    setRatingFilter("all");
    setDateFilter("all");
  };

  const responseRate = totalCount > 0 ? Math.round(((totalCount - unrepliedCount) / totalCount) * 100) : 100;
  const showLocation = new Set(reviews.map((r) => r.locationTitle)).size > 1;

  return (
    <div className="space-y-6 pb-16">
      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-6 right-6 z-50 flex items-center gap-2 rounded-control bg-ink px-4 py-3 text-sm text-white shadow-pop"
        >
          <CheckCircle2 className="size-4 text-teal-300" />
          {toastMessage}
        </div>
      )}

      <PageHeader
        title="Reviews"
        description="Read your Google reviews, filter the ones that need a reply, and publish AI-drafted replies to Google Maps."
        actions={
          <>
            <Button variant="secondary" onClick={handleSync} disabled={isSyncing}>
              <RefreshCw className={isSyncing ? "animate-spin" : ""} />
              {isSyncing ? "Syncing…" : "Sync reviews"}
            </Button>
            {tenant.googleReviewUrl && (
              <Button asChild variant="secondary">
                <a href={tenant.googleReviewUrl} target="_blank" rel="noreferrer">
                  View on Maps
                  <ExternalLink />
                </a>
              </Button>
            )}
          </>
        }
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Total reviews" value={totalCount} hint="On Google Maps" icon={<Star />} />
        <StatCard
          label="Average rating"
          value={
            <>
              {avgRating}
              <span className="ml-1 text-sm font-normal text-ink-subtle">/ 5</span>
            </>
          }
          hint={`${fiveStarCount} five-star reviews`}
          icon={<Star />}
        />
        <StatCard
          label="Waiting for reply"
          value={<span className={unrepliedCount > 0 ? "text-warning" : "text-success"}>{unrepliedCount}</span>}
          hint={unrepliedCount === 0 ? "All caught up" : "Needs your reply"}
          hintTone={unrepliedCount === 0 ? "success" : "warning"}
          icon={<MessageSquare />}
        />
        <StatCard
          label="Response rate"
          value={`${responseRate}%`}
          hint={`${totalCount - unrepliedCount} of ${totalCount} replied`}
          icon={<Percent />}
        />
      </div>

      {/* Search, filters and AI settings */}
      <Card>
        <CardBody className="space-y-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-subtle" />
            <Input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by reviewer name or words in the review"
              className="pl-9 pr-9"
              aria-label="Search reviews"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-control p-1 text-ink-subtle hover:text-ink"
              >
                <X className="size-4" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Segmented
              value={replyFilter}
              onChange={setReplyFilter}
              items={[
                { id: "all", label: "All", count: totalCount },
                { id: "unreplied", label: "Unreplied", count: unrepliedCount },
                { id: "replied", label: "Replied", count: totalCount - unrepliedCount },
              ]}
            />
            <Select
              value={String(ratingFilter)}
              onChange={(e) =>
                setRatingFilter(e.target.value === "all" ? "all" : (Number(e.target.value) as RatingFilter))
              }
              className="w-auto"
              aria-label="Filter by rating"
            >
              <option value="all">All ratings</option>
              <option value="5">5 stars</option>
              <option value="4">4 stars</option>
              <option value="3">3 stars</option>
              <option value="2">2 stars</option>
              <option value="1">1 star</option>
            </Select>
            <Select
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value as DateFilter)}
              className="w-auto"
              aria-label="Filter by date"
            >
              <option value="all">All time</option>
              <option value="7d">Last 7 days</option>
              <option value="30d">Last 30 days</option>
              <option value="90d">Last 90 days</option>
            </Select>
            {hasActiveFilters && (
              <Button variant="ghost" size="sm" onClick={clearFilters}>
                <X />
                Clear filters
              </Button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
            <span className="mr-1 flex items-center gap-1.5 text-sm text-ink-muted">
              <Sparkles className="size-4 text-primary" />
              AI reply style
            </span>
            <Select value={replyTone} onChange={(e) => setReplyTone(e.target.value)} className="w-auto" aria-label="Reply tone">
              <option value="SOFT">Soft & humble</option>
              <option value="WARM">Warm & welcoming</option>
              <option value="PROFESSIONAL">Professional</option>
              <option value="ENTHUSIASTIC">Enthusiastic</option>
              <option value="CASUAL">Friendly & casual</option>
            </Select>
            <Select
              value={replyLength}
              onChange={(e) => setReplyLength(e.target.value)}
              className="w-auto"
              aria-label="Reply length"
            >
              <option value="1_SENTENCE">1 sentence</option>
              <option value="2_SENTENCES">2 sentences</option>
              <option value="3_4_SENTENCES">3–4 sentences</option>
            </Select>
          </div>
        </CardBody>
      </Card>

      {/* Reviews */}
      {filteredReviews.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Star />}
            title="No reviews found"
            description={
              hasActiveFilters
                ? "No reviews match these filters."
                : "No reviews have been synced from Google yet. Use “Sync reviews” to pull them in."
            }
            action={
              hasActiveFilters ? (
                <Button variant="secondary" onClick={clearFilters}>
                  Clear filters
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <div className="space-y-4">
          {filteredReviews.map((rev) => {
            const isGenerating = generatingId === rev.id;
            const isPublishing = publishingId === rev.id;
            const draftText = drafts[rev.id] ?? rev.geminiDraftReply ?? "";

            return (
              <Card key={rev.id}>
                <CardBody className="space-y-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex items-center gap-3">
                      {rev.reviewerPhotoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={rev.reviewerPhotoUrl}
                          alt=""
                          className="size-10 shrink-0 rounded-full object-cover"
                        />
                      ) : (
                        <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-semibold text-primary">
                          {rev.reviewerName.charAt(0).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-ink">{rev.reviewerName}</p>
                        <p className="text-xs text-ink-muted">
                          {formatDate(rev.reviewCreatedAt)}
                          {showLocation && <> · {rev.locationTitle}</>}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <span className="text-sm tracking-wide" aria-label={`${rev.rating} out of 5 stars`}>
                        <span className="text-amber-400">{"★".repeat(rev.rating)}</span>
                        <span className="text-line-strong">{"★".repeat(5 - rev.rating)}</span>
                      </span>
                      {rev.replyComment ? (
                        <Badge tone="success">
                          <CheckCircle2 />
                          Replied
                        </Badge>
                      ) : (
                        <Badge tone="warning">Needs reply</Badge>
                      )}
                    </div>
                  </div>

                  {rev.comment ? (
                    <p className="whitespace-pre-line text-sm leading-relaxed text-ink">{rev.comment}</p>
                  ) : (
                    <p className="text-sm italic text-ink-subtle">Star rating only, no written review.</p>
                  )}

                  {rev.replyComment && (
                    <div className="border-l-2 border-success/40 pl-4">
                      <p className="mb-1 text-xs text-ink-muted">
                        Your reply on Google{rev.replyUpdatedAt && <> · {formatDate(rev.replyUpdatedAt)}</>}
                      </p>
                      <p className="whitespace-pre-line text-sm leading-relaxed text-ink">{rev.replyComment}</p>
                    </div>
                  )}

                  {!rev.replyComment &&
                    (draftText ? (
                      <div className="space-y-3 rounded-control border border-primary/20 bg-primary-soft/50 p-4">
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 text-sm font-medium text-ink">
                            <Sparkles className="size-4 text-primary" />
                            AI draft
                          </span>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleGenerateReply(rev.id)}
                            disabled={isGenerating}
                          >
                            <RefreshCw className={isGenerating ? "animate-spin" : ""} />
                            {isGenerating ? "Rewriting…" : "Rewrite"}
                          </Button>
                        </div>

                        <Textarea
                          rows={3}
                          value={draftText}
                          onChange={(e) => setDrafts((prev) => ({ ...prev, [rev.id]: e.target.value }))}
                          aria-label={`Reply to ${rev.reviewerName}`}
                        />

                        <div className="flex flex-wrap items-center justify-end gap-2">
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                              navigator.clipboard.writeText(draftText);
                              setCopiedId(rev.id);
                              setTimeout(() => setCopiedId(null), 2500);
                            }}
                          >
                            {copiedId === rev.id ? <Check className="text-success" /> : <Copy />}
                            {copiedId === rev.id ? "Copied" : "Copy"}
                          </Button>
                          <Button
                            size="sm"
                            onClick={() => handlePublishReply(rev.id, draftText)}
                            disabled={isPublishing || !draftText.trim()}
                          >
                            <Send />
                            {isPublishing ? "Publishing…" : "Publish to Google"}
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex justify-end">
                        <Button variant="secondary" onClick={() => handleGenerateReply(rev.id)} disabled={isGenerating}>
                          <Sparkles className={`text-primary ${isGenerating ? "animate-pulse" : ""}`} />
                          {isGenerating ? "Drafting…" : "Draft reply with AI"}
                        </Button>
                      </div>
                    ))}
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
