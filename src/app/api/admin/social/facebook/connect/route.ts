import { createSignedOAuthState } from "@/features/social/services/oauth-state";
import { NextResponse, type NextRequest } from "next/server";
import { requireAdminApi } from "@/features/admin/services/admin";
import { buildCanonicalOAuthStartRedirect } from "@/features/social/services/oauth-canonical-origin";
import { requireAdminStepUpApi } from "@/features/admin/services/security";
import { getServerEnv } from "@/lib/env";
import { PRODUCTION_URL } from "@/lib/site";
import { buildFacebookLoginDialogUrl } from "@/features/social/services/facebook-oauth-policy";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const STATE_COOKIE = "zikr-facebook-oauth-state";
// Canonical origin comes from configuration (NEXT_PUBLIC_SITE_URL), so a moved
// deployment never points the OAuth redirect at a dead host.
const CANONICAL_SITE_ORIGIN = PRODUCTION_URL;
const siteOrigin = () => CANONICAL_SITE_ORIGIN;
const FACEBOOK_REDIRECT_URI = siteOrigin() + "/api/admin/social/facebook/callback";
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
    return NextResponse.redirect(new URL("/admin/social?facebook=step_up_unavailable", siteOrigin()), { headers: { "Cache-Control": "no-store" } });
  }

  const env = getServerEnv();
  const appId = env.FACEBOOK_APP_ID?.trim();
  if (!appId || !env.FACEBOOK_APP_SECRET?.trim()) {
    return NextResponse.redirect(
      new URL("/admin/social?facebook=configuration_missing", siteOrigin()),
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  let state: string;
  try {
    state = createSignedOAuthState(auth.profile.id, "facebook");
  } catch {
    return NextResponse.redirect(
      new URL("/admin/social?facebook=configuration_missing", siteOrigin()),
      { headers: { "Cache-Control": "no-store" } },
    );
  }
  // A Business-type app is driven by a named login configuration: the dialog takes config_id and no
  // scope, and without it the user grants permissions but no assets, so /me/accounts comes back empty
  // and the flow ends in "page not found" with every permission looking granted. With no configuration
  // id set, the builder produces exactly the URL this route sent before.
  const authorizeUrl = buildFacebookLoginDialogUrl({
    clientId: appId,
    redirectUri: FACEBOOK_REDIRECT_URI,
    state,
    version: (env.FACEBOOK_GRAPH_API_VERSION || "v26.0").trim(),
    configId: env.FACEBOOK_LOGIN_CONFIG_ID,
  });

  const response = NextResponse.redirect(authorizeUrl);
  response.headers.set("Cache-Control", "no-store");
  response.cookies.set(STATE_COOKIE, state, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/api/admin/social/facebook/callback",
    maxAge: 10 * 60,
  });
  return response;
}
