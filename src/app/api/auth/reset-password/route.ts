import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { hashResetToken, resetIdentifier } from "@/lib/password-reset";

const INVALID_LINK =
  "This reset link is invalid or has expired. Please request a new one.";

/** Consume a single-use reset token and set a new password. */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const email = String(body?.email || "").trim().toLowerCase();
    const rawToken = String(body?.token || "");
    const password = String(body?.password || "");

    if (!email || !rawToken) {
      return NextResponse.json({ error: INVALID_LINK }, { status: 400 });
    }
    if (password.length < 8) {
      return NextResponse.json(
        { error: "Password must be at least 8 characters." },
        { status: 400 }
      );
    }

    const identifier = resetIdentifier(email);
    const record = await prisma.verificationToken.findUnique({
      where: {
        identifier_token: { identifier, token: hashResetToken(rawToken) },
      },
    });

    if (!record || record.expires.getTime() < Date.now()) {
      if (record) {
        await prisma.verificationToken.deleteMany({ where: { identifier } });
      }
      return NextResponse.json({ error: INVALID_LINK }, { status: 400 });
    }

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      return NextResponse.json({ error: INVALID_LINK }, { status: 400 });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    // Single use: update password, burn every outstanding reset token for
    // this account, and drop existing sessions so old logins cannot linger.
    await prisma.$transaction([
      prisma.user.update({
        where: { id: user.id },
        data: { password: hashedPassword },
      }),
      prisma.verificationToken.deleteMany({ where: { identifier } }),
      prisma.session.deleteMany({ where: { userId: user.id } }),
    ]);

    await prisma.auditLog
      .create({
        data: {
          actorId: user.id,
          actorEmail: user.email,
          // No dedicated enum value exists yet; adding one needs a DB
          // migration, so record it as a profile update with metadata.
          action: "PROFILE_UPDATED",
          targetType: "User",
          targetId: user.id,
          metadata: { via: "forgot-password" },
        },
      })
      .catch(() => {});

    return NextResponse.json({
      success: true,
      message: "Password updated. Please sign in with your new password.",
    });
  } catch (err) {
    console.error("Reset password error:", err);
    return NextResponse.json(
      { error: "Something went wrong. Please request a new reset link." },
      { status: 500 }
    );
  }
}
