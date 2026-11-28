import { NextRequest, NextResponse } from "next/server";
import { requireTenantUser } from "@/lib/auth-utils";
import {
  buildGoogleAuthUrl,
  getGoogleOAuthRedirectUri,
  getGoogleOAuthCredentials,
  getAppBaseUrl,
} from "@/lib/google-sync";
import { isGoogleSandboxAllowed } from "@/lib/google-sandbox";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const baseUrl = getAppBaseUrl(request);
  try {
    const { tenantId } = await requireTenantUser();
    const searchParams = request.nextUrl.searchParams;
    const forceSandbox = searchParams.get("sandbox") === "true";

    const { clientId, clientSecret } = await getGoogleOAuthCredentials(tenantId);
    const redirectUri = getGoogleOAuthRedirectUri(request);

    // Sandbox simulation mode is ONLY executed if explicitly requested via query parameter
    if (forceSandbox) {
      if (!isGoogleSandboxAllowed()) {
        const settingsUrl = new URL("/dashboard/settings", baseUrl);
        settingsUrl.searchParams.set("error", "sandbox_disabled");
        return NextResponse.redirect(settingsUrl.toString());
      }
      // The callback reads the tenant from the session; nothing identifying goes in the URL.
      const callbackUrl = new URL("/api/auth/google/callback", baseUrl);
      callbackUrl.searchParams.set("mode", "sandbox");
      return NextResponse.redirect(callbackUrl.toString());
    }

    // If Google OAuth credentials are not configured, do NOT fake a sandbox connection.
    // Instead, halt and direct the user to provide their Google Cloud credentials with the exact redirect URI.
    if (!clientId || !clientSecret) {
      console.warn("GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET is missing in environment");
      const settingsUrl = new URL("/dashboard/settings", baseUrl);
      settingsUrl.searchParams.set("error", "google_credentials_missing");
      settingsUrl.searchParams.set("redirect_uri", redirectUri);
      return NextResponse.redirect(settingsUrl.toString());
    }

    // Initiate real Google OAuth 2.0 authorization screen
    const authUrl = buildGoogleAuthUrl(tenantId, redirectUri, clientId);
    return NextResponse.redirect(authUrl);
  } catch (err) {
    console.error("Google connect error:", err);
    return NextResponse.redirect(new URL("/dashboard/settings?error=auth_failed", baseUrl));
  }
}
