import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  RESET_TOKEN_TTL_MS,
  createResetToken,
  resetIdentifier,
} from "@/lib/password-reset";

const GENERIC_MESSAGE =
  "If an account exists for that email, we have sent a password reset link. It expires in 1 hour.";

/**
 * Request a password reset. Always returns the same generic response so the
 * endpoint cannot be used to probe which emails have accounts.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const email = String(body?.email || "").trim().toLowerCase();

    if (!email || !email.includes("@")) {
      return NextResponse.json(
        { error: "Please enter a valid email address." },
        { status: 400 }
      );
    }

    const user = await prisma.user.findUnique({ where: { email } });

    if (user?.password) {
      const identifier = resetIdentifier(email);

      // Light rate limit: if a token was issued in the last 10 minutes,
      // keep it instead of minting (and emailing) another one.
      const existing = await prisma.verificationToken.findFirst({
        where: { identifier },
        orderBy: { expires: "desc" },
      });
      const issuedRecently =
        existing &&
        existing.expires.getTime() - Date.now() > RESET_TOKEN_TTL_MS - 10 * 60 * 1000;

      if (!issuedRecently) {
        const { rawToken, tokenHash, expires } = createResetToken();
        await prisma.verificationToken.deleteMany({ where: { identifier } });
        await prisma.verificationToken.create({
          data: { identifier, token: tokenHash, expires },
        });

        const baseUrl =
          process.env.NEXT_PUBLIC_APP_URL || request.nextUrl.origin;
        const resetUrl = `${baseUrl}/reset-password?email=${encodeURIComponent(email)}&token=${rawToken}`;

        const resendApiKey = process.env.RESEND_API_KEY;
        if (resendApiKey) {
          try {
            const { Resend } = await import("resend");
            const resend = new Resend(resendApiKey);
            await resend.emails.send({
              from: process.env.EMAIL_FROM || "alerts@tapgenie.io",
              to: email,
              subject: "Reset your TapGenie password",
              html: `
                <div style="font-family: sans-serif; padding: 20px; color: #1e293b;">
                  <h2 style="color: #0d9488;">Reset your TapGenie password</h2>
                  <p>We received a request to reset the password for your TapGenie account.</p>
                  <p><a href="${resetUrl}" style="display:inline-block;background:#0d9488;color:#fff;padding:10px 18px;border-radius:10px;text-decoration:none;font-weight:600;">Choose a new password</a></p>
                  <p>This link expires in 1 hour and can be used once. If you did not request this, you can ignore this email — your password will not change.</p>
                  <p>Need help? Email support@creaitechnology.com.</p>
                </div>
              `,
            });
          } catch (err) {
            // Do not leak delivery details to the caller.
            console.error("[PasswordReset] Email delivery failed:", err);
          }
        } else {
          console.error(
            "[PasswordReset] RESEND_API_KEY is not configured; reset email not sent."
          );
        }
      }
    }

    return NextResponse.json({ success: true, message: GENERIC_MESSAGE });
  } catch (err) {
    console.error("Forgot password error:", err);
    // Still generic: never reveal whether the account exists.
    return NextResponse.json({ success: true, message: GENERIC_MESSAGE });
  }
}
