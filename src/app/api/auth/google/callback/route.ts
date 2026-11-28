import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  verifyOAuthState,
  exchangeCodeForTokens,
  fetchGoogleUserInfo,
  fetchGoogleBusinessAccountsDetailed,
  fetchGoogleLocations,
  getGoogleOAuthRedirectUri,
  syncGoogleBusinessData,
  GOOGLE_SCOPES,
  GOOGLE_BUSINESS_SCOPE,
  getAppBaseUrl,
} from "@/lib/google-sync";
import { seedInitialGoogleProfile, seedLocationStarterData } from "@/lib/google-business";
import { requireTenantUser } from "@/lib/auth-utils";
import { isGoogleSandboxAllowed } from "@/lib/google-sandbox";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const mode = searchParams.get("mode");
  const error = searchParams.get("error");

  const baseUrl = getAppBaseUrl(request);
  const settingsUrl = new URL("/dashboard/settings", baseUrl);

  // If user cancelled on Google screen or denied permissions
  if (error) {
    console.warn("Google OAuth error from query:", error);
    settingsUrl.searchParams.set("error", error);
    return NextResponse.redirect(settingsUrl.toString());
  }

  // --- 1. Sandbox Authorization Flow (only used when explicitly opted into ?mode=sandbox) ---
  if (mode === "sandbox") {
    // Sandbox fills the account with sample data, so it is off in production unless explicitly allowed,
    // and it only ever applies to the signed-in user's own business. The tenant and email come from the
    // session, never from the URL, so nobody can attach a fake connection to someone else's business.
    if (!isGoogleSandboxAllowed()) {
      settingsUrl.searchParams.set("error", "sandbox_disabled");
      return NextResponse.redirect(settingsUrl.toString());
    }
    const { tenantId, user } = await requireTenantUser();
    const email = user.email || "owner@business.com";

    try {
      const tenant = await prisma.tenant.findUnique({
        where: { id: tenantId },
        include: { googleConnection: true },
      });

      if (!tenant) {
        settingsUrl.searchParams.set("error", "tenant_not_found");
        return NextResponse.redirect(settingsUrl.toString());
      }

      if (tenant.googleConnection) {
        await prisma.googleProfileConnection.update({
          where: { tenantId },
          data: {
            connectedEmail: email,
            isVerified: true,
            lastSyncedAt: new Date(),
          },
        });
      } else {
        await seedInitialGoogleProfile(
          tenantId,
          tenant.name,
          tenant.businessType || "Restaurant & Café",
          email,
          `accounts/${Date.now()}`,
          `locations/${Date.now()}`
        );
      }

      await prisma.tenant.update({
        where: { id: tenantId },
        data: { googleBusinessEmail: email },
      });

      settingsUrl.searchParams.set("google_connected", "true");
      settingsUrl.searchParams.set("mode", "sandbox");
      return NextResponse.redirect(settingsUrl.toString());
    } catch (sandboxErr) {
      console.error("Sandbox authorization failed:", sandboxErr);
      settingsUrl.searchParams.set("error", "sandbox_auth_failed");
      return NextResponse.redirect(settingsUrl.toString());
    }
  }

  // --- 2. Live Google OAuth Flow ---
  if (!code || !state) {
    settingsUrl.searchParams.set("error", "missing_oauth_params");
    return NextResponse.redirect(settingsUrl.toString());
  }

  // Verify CSRF state token
  const verifiedState = verifyOAuthState(state);
  if (!verifiedState) {
    settingsUrl.searchParams.set("error", "invalid_oauth_state");
    return NextResponse.redirect(settingsUrl.toString());
  }

  const { tenantId } = verifiedState;

  try {
    const tenant = await prisma.tenant.findUnique({
      where: { id: tenantId },
      include: {
        googleConnection: {
          include: { locations: true },
        },
      },
    });

    if (!tenant) {
      settingsUrl.searchParams.set("error", "tenant_not_found");
      return NextResponse.redirect(settingsUrl.toString());
    }

    // Exchange code for tokens using dynamic redirect URI matching the request domain
    const redirectUri = getGoogleOAuthRedirectUri(request);
    const tokens = await exchangeCodeForTokens(code, redirectUri, tenantId);

    // Google's consent screen lets the user untick individual permissions. If the
    // Business Profile permission was not granted, every Business API call fails with
    // "insufficient authentication scopes" — so refuse the connection instead of saving it.
    const grantedScopes = (tokens.scope || "").split(/\s+/);
    if (!grantedScopes.includes(GOOGLE_BUSINESS_SCOPE)) {
      console.warn("Google OAuth: business.manage scope not granted. Granted:", tokens.scope);
      settingsUrl.searchParams.set("error", "missing_business_scope");
      return NextResponse.redirect(settingsUrl.toString());
    }

    // Fetch live user profile info from Google
    const userInfo = await fetchGoogleUserInfo(tokens.access_token);
    const connectedEmail = userInfo.email;

    // Discover Google Business Accounts from live GBP API. Do not save a connection
    // built from placeholder data when Google returns an error or no accounts.
    const accountsRes = await fetchGoogleBusinessAccountsDetailed(tokens.access_token);
    if (!accountsRes.success) {
      console.warn(
        `Google OAuth: Business accounts lookup failed (HTTP ${accountsRes.httpStatus}):`,
        accountsRes.errorMessage
      );
      settingsUrl.searchParams.set("error", "google_business_api_error");
      settingsUrl.searchParams.set("error_detail", `HTTP ${accountsRes.httpStatus}: ${accountsRes.errorMessage}`);
      return NextResponse.redirect(settingsUrl.toString());
    }
    const accounts = accountsRes.data || [];
    if (accounts.length === 0) {
      settingsUrl.searchParams.set("error", "no_business_accounts");
      settingsUrl.searchParams.set("account_email", connectedEmail);
      return NextResponse.redirect(settingsUrl.toString());
    }
    const primaryAccount = accounts[0];
    const googleAccountId = primaryAccount?.name || `accounts/${userInfo.sub}`;
    const accountName = primaryAccount?.accountName || userInfo.name || tenant.name;

    // Discover Google Locations from live GBP API
    let realLocations = await fetchGoogleLocations(googleAccountId, tokens.access_token);
    const primaryRealLoc = realLocations[0];

    // Use live data from Google API when available, with generic defaults as fallback
    const locationId = primaryRealLoc?.name || `locations/${Date.now()}`;
    const locationTitle = primaryRealLoc?.title || tenant.name;
    const locationPhone = primaryRealLoc?.phoneNumbers?.primaryPhone || "";
    const addressJson = (primaryRealLoc?.storefrontAddress as object) || {
      addressLines: [""],
      locality: "",
      administrativeArea: "",
      postalCode: "",
    };
    const defaultCategory = tenant.businessType || "Business";
    // Hours start empty; the sync below fills in the business's real hours from Google.
    // (Made-up defaults here could later be published to the real listing.)
    const defaultHours = {};
    const defaultSpecialHours: string[] = [];
    const websiteUri = (primaryRealLoc as { websiteUri?: string } | undefined)?.websiteUri || null;
    const coordinatesLat = primaryRealLoc?.latlng?.latitude || 0;
    const coordinatesLng = primaryRealLoc?.latlng?.longitude || 0;

    const expiresAt = new Date(Date.now() + (tokens.expires_in || 3600) * 1000);

    // Upsert GoogleProfileConnection
    let connection = tenant.googleConnection;

    // Without a refresh token the connection dies when the 1-hour access token expires.
    // Google normally sends one because we request access_type=offline with prompt=consent.
    if (!tokens.refresh_token && !connection) {
      settingsUrl.searchParams.set("error", "missing_refresh_token");
      return NextResponse.redirect(settingsUrl.toString());
    }

    if (!connection) {
      connection = await prisma.googleProfileConnection.create({
        data: {
          tenantId,
          googleAccountId,
          accountName,
          accessToken: tokens.access_token,
          refreshToken: tokens.refresh_token,
          tokenExpiresAt: expiresAt,
          scope: tokens.scope || GOOGLE_SCOPES,
          connectedEmail,
          isVerified: true,
          lastSyncedAt: new Date(),
        },
        include: { locations: true },
      });

      const primaryLoc = await prisma.googleLocation.create({
        data: {
          connectionId: connection.id,
          tenantId,
          googleLocationId: locationId,
          title: locationTitle,
          primaryPhone: locationPhone,
          websiteUri,
          addressJson,
          coordinatesLat,
          coordinatesLng,
          primaryCategory: defaultCategory,
          regularHoursJson: defaultHours,
          specialHoursJson: defaultSpecialHours,
          isPrimaryBranch: true,
        },
      });

    } else {
      await prisma.googleProfileConnection.update({
        where: { tenantId },
        data: {
          googleAccountId,
          accountName,
          accessToken: tokens.access_token,
          refreshToken: tokens.refresh_token || connection.refreshToken,
          tokenExpiresAt: expiresAt,
          scope: tokens.scope || connection.scope,
          connectedEmail,
          isVerified: true,
          lastSyncedAt: new Date(),
        },
      });

      if (connection.locations.length > 0) {
        await prisma.googleLocation.update({
          where: { id: connection.locations[0].id },
          data: {
            googleLocationId: locationId,
            title: locationTitle,
            primaryPhone: locationPhone,
            primaryCategory: defaultCategory,
            addressJson,
            coordinatesLat,
            coordinatesLng,
          },
        });
      } else {
        await prisma.googleLocation.create({
          data: {
            connectionId: connection.id,
            tenantId,
            googleLocationId: locationId,
            title: locationTitle,
            primaryPhone: locationPhone,
            websiteUri,
            addressJson,
            coordinatesLat,
            coordinatesLng,
            primaryCategory: defaultCategory,
            regularHoursJson: defaultHours,
            specialHoursJson: defaultSpecialHours,
            isPrimaryBranch: true,
          },
        });
      }
    }

    // Immediately synchronize real data (reviews, hours, photos, posts, performance) from connected Google account
    try {
      await syncGoogleBusinessData(tenantId);
    } catch (syncErr) {
      console.warn("Initial sync after live Google OAuth connection notice:", syncErr);
    }

    // Update Tenant email and location reference
    await prisma.tenant.update({
      where: { id: tenantId },
      data: {
        googleBusinessEmail: connectedEmail,
        googleLocationId: locationId,
      },
    });

    settingsUrl.searchParams.set("google_connected", "true");
    settingsUrl.searchParams.set("account_email", connectedEmail);
    return NextResponse.redirect(settingsUrl.toString());
  } catch (authErr) {
    console.error("Google OAuth callback error:", authErr);
    settingsUrl.searchParams.set("error", "token_exchange_failed");
    return NextResponse.redirect(settingsUrl.toString());
  }
}
