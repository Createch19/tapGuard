import { NextRequest, NextResponse } from "next/server";
import { requireTenantUser } from "@/lib/auth-utils";
import { prisma } from "@/lib/prisma";
import {
  istToDate,
  isValidDateKey,
  isValidTimeKey,
  MAX_POST_LENGTH,
  publishPostNow,
  tenantAllowsAutoPosts,
} from "@/lib/auto-posts";

export const dynamic = "force-dynamic";

const EDITABLE = ["DRAFT", "GENERATED", "APPROVED", "FAILED"];

function rethrowRedirect(err: unknown) {
  const e = err as { message?: string; digest?: string };
  if (e?.message === "NEXT_REDIRECT" || e?.digest?.startsWith?.("NEXT_REDIRECT")) throw err;
}

async function loadOwnedPost(tenantId: string, postId: string) {
  return prisma.googlePost.findFirst({ where: { id: postId, location: { tenantId } } });
}

function httpsUrlOrNull(v: unknown): string | null | undefined {
  if (v === undefined) return undefined;
  if (v === null || v === "") return null;
  if (typeof v !== "string") return undefined;
  try {
    const u = new URL(v.trim());
    return u.protocol === "https:" && v.length <= 2000 ? u.toString() : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Edit a scheduled post, or act on it.
 * body.action: "approve" | "unapprove" | "publish_now" | "retry", plus optional summary/date/time/mediaUrl edits.
 */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ postId: string }> }) {
  try {
    const { tenantId } = await requireTenantUser();
    const { postId } = await params;
    const body = await request.json().catch(() => ({}));

    const tenant = await prisma.tenant.findUnique({ where: { id: tenantId } });
    if (!tenant || !(await tenantAllowsAutoPosts(tenant))) {
      return NextResponse.json({ error: "Your plan does not include Google posts." }, { status: 403 });
    }

    const post = await loadOwnedPost(tenantId, postId);
    if (!post) return NextResponse.json({ error: "Post not found" }, { status: 404 });
    if (!EDITABLE.includes(post.status)) {
      return NextResponse.json({ error: "This post is already live or being published." }, { status: 409 });
    }

    const data: Record<string, unknown> = {};

    if (body.summary !== undefined) {
      const summary = typeof body.summary === "string" ? body.summary.trim() : "";
      if (summary.length < 10) return NextResponse.json({ error: "The post is too short." }, { status: 400 });
      if (summary.length > MAX_POST_LENGTH) {
        return NextResponse.json({ error: `Google allows at most ${MAX_POST_LENGTH} characters.` }, { status: 400 });
      }
      data.summary = summary;
    }

    if (body.date !== undefined || body.time !== undefined) {
      if (!isValidDateKey(body.date) || !isValidTimeKey(body.time)) {
        return NextResponse.json({ error: "Pick a valid date and time." }, { status: 400 });
      }
      const scheduledAt = istToDate(body.date, body.time);
      if (body.action !== "publish_now" && scheduledAt.getTime() < Date.now() + 5 * 60 * 1000) {
        return NextResponse.json({ error: "Pick a time at least 5 minutes from now." }, { status: 400 });
      }
      data.scheduledAt = scheduledAt;
    }

    const mediaUrl = httpsUrlOrNull(body.mediaUrl);
    if (body.mediaUrl !== undefined && mediaUrl === undefined) {
      return NextResponse.json({ error: "Photo links must start with https://" }, { status: 400 });
    }
    if (mediaUrl !== undefined) data.mediaUrl = mediaUrl;

    const action = body.action;
    if (action === "approve" || action === "retry") {
      const when = (data.scheduledAt as Date | undefined) || post.scheduledAt;
      if (!when || when.getTime() < Date.now() + 60 * 1000) {
        return NextResponse.json(
          { error: "This post's time has passed. Pick a new date and time, or use Publish now." },
          { status: 400 }
        );
      }
      data.status = "APPROVED";
      data.errorMessage = null;
      data.attempts = 0;
    } else if (action === "unapprove") {
      data.status = "GENERATED";
    } else if (post.status === "FAILED" && data.scheduledAt) {
      // Rescheduling a failed post puts it back in the queue.
      data.status = "APPROVED";
      data.errorMessage = null;
      data.attempts = 0;
    }

    if (Object.keys(data).length > 0) {
      // Guard on status so an edit can't land on a post the scheduler just started publishing.
      const r = await prisma.googlePost.updateMany({ where: { id: post.id, status: { in: EDITABLE } }, data });
      if (r.count === 0) {
        return NextResponse.json({ error: "This post is already live or being published." }, { status: 409 });
      }
    }

    if (action === "publish_now") {
      const outcome = await publishPostNow(post.id);
      if (!outcome.ok) {
        return NextResponse.json({ error: outcome.error || "Google did not accept the post." }, { status: 502 });
      }
      return NextResponse.json({ success: true, message: "Post published to Google." });
    }

    return NextResponse.json({
      success: true,
      message:
        action === "approve"
          ? "Post approved. It will go out at its scheduled time."
          : action === "unapprove"
            ? "Post moved back to drafts."
            : "Post updated.",
    });
  } catch (err) {
    rethrowRedirect(err);
    console.error("PATCH /api/dashboard/google/auto-posts/[postId] error:", err);
    return NextResponse.json({ error: "Could not update the post." }, { status: 500 });
  }
}

/** Delete a post that hasn't gone live. Live posts stay on Google and are managed there. */
export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ postId: string }> }) {
  try {
    const { tenantId } = await requireTenantUser();
    const { postId } = await params;
    const post = await loadOwnedPost(tenantId, postId);
    if (!post) return NextResponse.json({ error: "Post not found" }, { status: 404 });
    if (!EDITABLE.includes(post.status)) {
      return NextResponse.json({ error: "Live posts can't be deleted from here." }, { status: 409 });
    }
    const r = await prisma.googlePost.deleteMany({ where: { id: post.id, status: { in: EDITABLE } } });
    if (r.count === 0) {
      return NextResponse.json({ error: "This post is already live or being published." }, { status: 409 });
    }
    return NextResponse.json({ success: true, message: "Post deleted." });
  } catch (err) {
    rethrowRedirect(err);
    console.error("DELETE /api/dashboard/google/auto-posts/[postId] error:", err);
    return NextResponse.json({ error: "Could not delete the post." }, { status: 500 });
  }
}
