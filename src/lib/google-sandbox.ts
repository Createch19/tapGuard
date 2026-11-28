/**
 * The Google "sandbox" connection fills a business with sample reviews, posts and photos for demos and
 * local testing. It is always available in development; in production it must be switched on with
 * ALLOW_GOOGLE_SANDBOX=true, so real customers can never end up with fake data on their account.
 */
export function isGoogleSandboxAllowed(): boolean {
  return process.env.NODE_ENV !== "production" || process.env.ALLOW_GOOGLE_SANDBOX === "true";
}
