import { createHash, randomBytes } from "crypto";

/**
 * Password-reset tokens. The raw token only ever travels in the email link;
 * the database stores its SHA-256 hash in the existing VerificationToken
 * table, namespaced by identifier so it cannot collide with other uses.
 */
export const RESET_TOKEN_TTL_MS = 60 * 60 * 1000; // 1 hour

export function resetIdentifier(email: string): string {
  return `password-reset:${email.trim().toLowerCase()}`;
}

export function hashResetToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}

export function createResetToken(): { rawToken: string; tokenHash: string; expires: Date } {
  const rawToken = randomBytes(32).toString("hex");
  return {
    rawToken,
    tokenHash: hashResetToken(rawToken),
    expires: new Date(Date.now() + RESET_TOKEN_TTL_MS),
  };
}
