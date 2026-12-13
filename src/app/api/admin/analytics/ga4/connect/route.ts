// resource-gate: cost requests=0 bytes=2000
// builds a signed OAuth state and redirects; no upstream read, so the only cost is the invocation
import { NextResponse, type NextRequest } from "next/server";
import { requireAdminApi } from "@/features/admin/services/admin";
import { buildCanonicalOAuthStartRedirect } from "@/features/social/services/oauth-canonical-origin";
import { createSignedOAuthState } from "@/features/social/services/oauth-state";
import { OAUTH_REDIRECT_URIS } from "@/features/social/services/oauth-redirect-uris";
import { getServerEnv } from "@/lib/env";
import { PRODUCTION_URL } from "@/lib/site";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const STATE_COOKIE = "zikr-ga4-oauth-state";
const CANONICAL_SITE_ORIGIN = PRODUCTION_URL;
const REDIRECT_URI = OAUTH_REDIRECT_URIS.googleGa4;
// Read-only on purpose. Reporting never needs to write to the property, and one
// scope keeps the consent screen honest about what the token can do.
const REQUIRED_SCOPES = ["https://www.googleapis.com/auth/analytics.readonly"];

function adminStatusRedirect(status: string) {
  return NextResponse.redirect(
    new URL(`/admin/analytics?ga4=${encodeURIComponent(status)}`, CANONICAL_SITE_ORIGIN),
  );
}

export async function GET(request: NextRequest) {
  const canonicalRedirect = buildCanonicalOAuthStartRedirect(request.url, CANONICAL_SITE_ORIGIN);
  if (canonicalRedirect) {
    const response = NextResponse.redirect(canonicalRedirect, 307);
    response.headers.set("Cache-Control", "private, no-store, max-age=0");
    return response;
  }

  const auth = await requireAdminApi("analytics.read");
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const env = getServerEnv();
  const clientId = env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = env.GOOGLE_CLIENT_SECRET?.trim();
  // Google needs the client secret at the code exchange, so fail before the
  // redirect rather than after the owner has already approved the consent.
  if (!clientId || !clientSecret) return adminStatusRedirect("configuration_missing");

  let state: string;
  try {
    state = createSignedOAuthState(auth.profile.id, "ga4");
  } catch {
    return adminStatusRedirect("configuration_missing");
  }

  const authorizeUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authorizeUrl.searchParams.set("client_id", clientId);
  authorizeUrl.searchParams.set("redirect_uri", REDIRECT_URI);
  authorizeUrl.searchParams.set("response_type", "code");
  authorizeUrl.searchParams.set("scope", REQUIRED_SCOPES.join(" "));
  authorizeUrl.searchParams.set("access_type", "offline");
  authorizeUrl.searchParams.set("include_granted_scopes", "false");
  authorizeUrl.searchParams.set("prompt", "consent");
  authorizeUrl.searchParams.set("state", state);

  const response = NextResponse.redirect(authorizeUrl);
  response.headers.set("Cache-Control", "no-store");
  response.cookies.set(STATE_COOKIE, state, {
    httpOnly: true,
    secure: CANONICAL_SITE_ORIGIN.startsWith("https://"),
    sameSite: "lax",
    path: "/api/admin/analytics/ga4/callback",
    maxAge: 10 * 60,
  });
  return response;
}
