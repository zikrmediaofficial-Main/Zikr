// resource-gate: cost requests=4 bytes=20000
// verifies the state, exchanges the code, stores the token and records one audit event
import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { requireAdminApi } from "@/features/admin/services/admin";
import { recordAdminAuditEvent } from "@/features/admin/services/audit";
import { setStoredSecret, vaultEnabled } from "@/features/admin/services/secret-vault";
import { verifySignedOAuthState } from "@/features/social/services/oauth-state";
import { OAUTH_REDIRECT_URIS } from "@/features/social/services/oauth-redirect-uris";
import { getServerEnv } from "@/lib/env";
import { PRODUCTION_URL } from "@/lib/site";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const STATE_COOKIE = "zikr-ga4-oauth-state";
const SITE_ORIGIN = PRODUCTION_URL;
const REDIRECT_URI = OAUTH_REDIRECT_URIS.googleGa4;
const ANALYTICS_SCOPE = "https://www.googleapis.com/auth/analytics.readonly";
const SECRET_KEY = "GA4_REFRESH_TOKEN";

type GoogleTokenResponse = {
  access_token?: string;
  refresh_token?: string;
  scope?: string;
  error?: string;
};

type GoogleTokenInfo = { scope?: string; error?: string };

function redirectResult(status: string) {
  const url = new URL("/admin/analytics", SITE_ORIGIN);
  url.searchParams.set("ga4", status);
  const response = NextResponse.redirect(url);
  response.headers.set("Cache-Control", "no-store");
  response.cookies.set(STATE_COOKIE, "", {
    httpOnly: true,
    secure: SITE_ORIGIN.startsWith("https://"),
    sameSite: "lax",
    path: "/api/admin/analytics/ga4/callback",
    maxAge: 0,
  });
  return response;
}

function matchesState(expected: string, actual: string) {
  const left = Buffer.from(expected);
  const right = Buffer.from(actual);
  return left.length === right.length && timingSafeEqual(left, right);
}

export async function GET(request: NextRequest) {
  const auth = await requireAdminApi("analytics.read");
  if (!auth.ok) {
    return redirectResult(auth.status === 403 ? "permission_missing" : "admin_session_missing");
  }

  const state = request.nextUrl.searchParams.get("state") ?? "";
  const expectedState = request.cookies.get(STATE_COOKIE)?.value ?? "";
  if (
    !state ||
    !expectedState ||
    !matchesState(expectedState, state) ||
    !verifySignedOAuthState(state, auth.profile.id, "ga4")
  ) {
    return redirectResult("state_mismatch");
  }

  const providerError = request.nextUrl.searchParams.get("error");
  if (providerError) {
    return redirectResult(
      providerError === "access_denied"
        ? "authorization_denied"
        : providerError === "redirect_uri_mismatch"
          ? "redirect_uri_mismatch"
          : "oauth_failed",
    );
  }

  const code = request.nextUrl.searchParams.get("code");
  if (!code) return redirectResult("missing_code");

  const vault = await vaultEnabled();
  // Without the encryption key there is nowhere to put the token, so say so
  // instead of completing a consent we cannot keep.
  if (!vault.enabled) return redirectResult("secret_store_unavailable");

  const env = getServerEnv();
  const clientId = env.GOOGLE_CLIENT_ID?.trim() ?? "";
  const clientSecret = env.GOOGLE_CLIENT_SECRET?.trim() ?? "";
  if (!clientId || !clientSecret) return redirectResult("configuration_missing");

  let refreshToken: string;
  try {
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        code,
        redirect_uri: REDIRECT_URI,
        grant_type: "authorization_code",
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    const token = (await tokenResponse.json().catch(() => ({}))) as GoogleTokenResponse;
    if (!tokenResponse.ok || !token.access_token) {
      return redirectResult(
        token.error === "redirect_uri_mismatch" ? "redirect_uri_mismatch" : "oauth_failed",
      );
    }

    // tokeninfo returns granted scope names only; neither token is logged or returned.
    const infoUrl = new URL("https://oauth2.googleapis.com/tokeninfo");
    infoUrl.searchParams.set("access_token", token.access_token);
    const infoResponse = await fetch(infoUrl, { cache: "no-store", signal: AbortSignal.timeout(15_000) });
    const tokenInfo = (await infoResponse.json().catch(() => ({}))) as GoogleTokenInfo;
    const grantedScopes =
      typeof tokenInfo.scope === "string"
        ? tokenInfo.scope.split(/\s+/).filter(Boolean)
        : typeof token.scope === "string"
          ? token.scope.split(/\s+/).filter(Boolean)
          : [];
    if (!grantedScopes.includes(ANALYTICS_SCOPE)) return redirectResult("permission_missing");

    // Google only returns a refresh token on a consent prompt; without one the
    // existing stored token stays in place rather than being replaced by nothing.
    if (!token.refresh_token) return redirectResult("refresh_token_missing");
    refreshToken = token.refresh_token;
  } catch {
    return redirectResult("oauth_failed");
  }

  try {
    await setStoredSecret(SECRET_KEY, refreshToken, auth.profile.id);
  } catch {
    return redirectResult("secret_store_write_failed");
  }

  await recordAdminAuditEvent({
    action: "admin.analytics.ga4.connect",
    permission: "analytics.read",
    resourceType: "ga4_property",
    metadata: { scope: ANALYTICS_SCOPE, secret: SECRET_KEY },
  }).catch(() => undefined);

  return redirectResult("connected");
}
