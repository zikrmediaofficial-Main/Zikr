import { createSignedOAuthState } from "@/features/social/services/oauth-state";
import { NextResponse, type NextRequest } from "next/server";
import { requireAdminApi } from "@/features/admin/services/admin";
import { buildCanonicalOAuthStartRedirect } from "@/features/social/services/oauth-canonical-origin";
import { requireAdminStepUpApi } from "@/features/admin/services/security";
import { getServerEnv } from "@/lib/env";
import { PRODUCTION_URL } from "@/lib/site";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const STATE_COOKIE = "zikr-youtube-oauth-state";
// Canonical origin comes from configuration (NEXT_PUBLIC_SITE_URL), so a moved
// deployment never points the OAuth redirect at a dead host.
const CANONICAL_SITE_ORIGIN = PRODUCTION_URL;
const siteOrigin = () => CANONICAL_SITE_ORIGIN;
const YOUTUBE_REDIRECT_URI = siteOrigin() + "/api/admin/social/youtube/callback";
// youtube.force-ssl is requested so the panel can delete a published video when
// the owner decides to. It is the narrowest delete-capable scope; the consent
// screen states it, and the stored token carries that capability from then on.
const REQUIRED_SCOPES = [
  "https://www.googleapis.com/auth/youtube.upload",
  "https://www.googleapis.com/auth/youtube.readonly",
  "https://www.googleapis.com/auth/yt-analytics.readonly",
  "https://www.googleapis.com/auth/youtube.force-ssl",
];

function siteUrl() {
  return siteOrigin();
}

function adminStatusRedirect(status: string) {
  return NextResponse.redirect(
    new URL(`/admin/social?youtube=${encodeURIComponent(status)}`, siteUrl()),
  );
}

export async function GET(request: NextRequest) {
  const canonicalRedirect = buildCanonicalOAuthStartRedirect(request.url, CANONICAL_SITE_ORIGIN);
  if (canonicalRedirect) {
    const response = NextResponse.redirect(canonicalRedirect, 307);
    response.headers.set("Cache-Control", "private, no-store, max-age=0");
    return response;
  }

  const auth = await requireAdminApi("social.manage");
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const publishStepUp = await requireAdminStepUpApi("social.publish", "/admin/social");
  if (!publishStepUp.ok) {
    // No step-up path any more: the owner removed the second factor on 19 December 2026. What is
    // left here is the permission check or an unavailable auth service, and neither has a challenge
    // to send him to, so the failure goes back to the panel with its reason.
    return NextResponse.redirect(new URL("/admin/social?youtube=step_up_unavailable", siteOrigin()), { headers: { "Cache-Control": "no-store" } });
  }

  const env = getServerEnv();
  const clientId = env.YOUTUBE_CLIENT_ID?.trim();
  const clientSecret = env.YOUTUBE_CLIENT_SECRET?.trim();
  // Google requires the client secret during the authorization-code exchange.
  // Fail before redirecting to consent when the server configuration is incomplete.
  if (!clientId || !clientSecret) return adminStatusRedirect("configuration_missing");

  let state: string;
  try {
    state = createSignedOAuthState(auth.profile.id, "youtube");
  } catch {
    return adminStatusRedirect("configuration_missing");
  }
  const redirectUri = YOUTUBE_REDIRECT_URI;
  const authorizeUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authorizeUrl.searchParams.set("client_id", clientId);
  authorizeUrl.searchParams.set("redirect_uri", redirectUri);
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
    secure: siteUrl().startsWith("https://"),
    sameSite: "lax",
    path: "/api/admin/social/youtube/callback",
    maxAge: 10 * 60,
  });
  return response;
}
