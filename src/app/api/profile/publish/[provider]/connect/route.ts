import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getServerEnv } from "@/lib/env";
import { PRODUCTION_URL } from "@/lib/site";
import { createSignedOAuthState, creatorOAuthStateCookieName } from "@/features/social/services/oauth-state";
import { OAUTH_REDIRECT_PATHS, OAUTH_REDIRECT_URIS } from "@/features/social/services/oauth-redirect-uris";
import {
  buildAuthorizeUrl,
  newStateNonce,
  signState,
  tiktokRedirectUri,
} from "@/features/social/services/tiktok-oauth";
import {
  buildFacebookLoginDialogUrl,
  FACEBOOK_REQUESTED_PERMISSIONS,
} from "@/features/social/services/facebook-oauth-policy";
import { CREATOR_TIKTOK_SCOPES } from "@/features/social/services/creator-tiktok-credentials";
import {
  YOUTUBE_CREATOR_SCOPES,
  isCreatorPublishProvider,
} from "@/features/social/services/creator-publish-accounts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// resource-gate: cost requests=1 bytes=2000 one session read, no database write on this request: it mints a state and redirects to the provider

type RouteContext = { params: Promise<{ provider: string }> };

const YOUTUBE_REDIRECT_PATH = OAUTH_REDIRECT_PATHS.youtubeCreator;
const FACEBOOK_REDIRECT_PATH = OAUTH_REDIRECT_PATHS.facebookCreator;

function notConfigured(provider: string, keys: string) {
  return NextResponse.json(
    { error: `${provider} is not configured: ${keys} must be set.` },
    { status: 503, headers: { "Cache-Control": "no-store" } },
  );
}

/**
 * A creator connecting their own publishing account, on any of the three platforms.
 *
 * One route for three providers because the shape is one shape: a signed state
 * that names the session user and the provider, a redirect to that provider's
 * consent screen, and a callback that stores what came back. What differs is
 * only the authorize URL, and that difference is the switch below.
 *
 * The user id that travels inside the state is the session user's, never a value
 * from the request, so a link cannot be pointed at someone else's account by
 * editing a URL.
 *
 * TikTok keeps its registered callback path: the app on their portal is
 * configured with it, and a redirect URI that TikTok has not been told about is
 * refused before the consent screen is ever shown.
 */
export async function GET(request: Request, context: RouteContext) {
  const { provider } = await context.params;
  if (!isCreatorPublishProvider(provider)) {
    return NextResponse.json({ error: "Unknown publishing platform." }, { status: 404 });
  }

  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  const user = data?.user ?? null;
  if (!user) {
    const url = new URL("/auth/login", new URL(request.url).origin);
    url.searchParams.set("next", "/profile");
    return NextResponse.redirect(url, { status: 302, headers: { "Cache-Control": "no-store" } });
  }

  if (provider === "tiktok") {
    const clientKey = process.env.TIKTOK_CLIENT_KEY?.trim();
    const clientSecret = process.env.TIKTOK_CLIENT_SECRET?.trim();
    if (!clientKey || !clientSecret) {
      return notConfigured("TikTok", "TIKTOK_CLIENT_KEY and TIKTOK_CLIENT_SECRET");
    }
    const state = signState(clientSecret, `creator.${user.id}.${newStateNonce()}`);
    const url = buildAuthorizeUrl({
      clientKey,
      redirectUri: tiktokRedirectUri(new URL(request.url).origin),
      scopes: CREATOR_TIKTOK_SCOPES,
      state,
    });
    return NextResponse.redirect(url, { status: 302, headers: { "Cache-Control": "no-store" } });
  }

  // The two providers below are sent a redirect URI built from the canonical
  // origin, not from whatever host the request arrived on: the URI has to match
  // the one registered in their console exactly, and the canonical origin is the
  // one that gets registered.
  if (provider === "youtube") {
    const env = getServerEnv();
    const clientId = env.YOUTUBE_CLIENT_ID?.trim();
    const clientSecret = env.YOUTUBE_CLIENT_SECRET?.trim();
    if (!clientId || !clientSecret) {
      return notConfigured("YouTube", "YOUTUBE_CLIENT_ID and YOUTUBE_CLIENT_SECRET");
    }
    let state: string;
    try {
      state = createSignedOAuthState(user.id, "youtube");
    } catch {
      return notConfigured("YouTube", "OAUTH_STATE_SECRET (or SUPABASE_SERVICE_ROLE_KEY)");
    }
    const redirectUri = OAUTH_REDIRECT_URIS.googleYouTubeCreator;
    const authorizeUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    authorizeUrl.searchParams.set("client_id", clientId);
    authorizeUrl.searchParams.set("redirect_uri", redirectUri);
    authorizeUrl.searchParams.set("response_type", "code");
    authorizeUrl.searchParams.set("scope", YOUTUBE_CREATOR_SCOPES.join(" "));
    // offline + consent: without both, a returning creator is handed an access
    // token with no refresh token and the link dies within the hour.
    authorizeUrl.searchParams.set("access_type", "offline");
    authorizeUrl.searchParams.set("include_granted_scopes", "false");
    authorizeUrl.searchParams.set("prompt", "consent");
    authorizeUrl.searchParams.set("state", state);
    const response = NextResponse.redirect(authorizeUrl, { status: 302 });
    response.headers.set("Cache-Control", "no-store");
    const cookieName = creatorOAuthStateCookieName("youtube", state);
    if (!cookieName) return notConfigured("YouTube", "a valid OAuth state");
    response.cookies.set(cookieName, state, {
      httpOnly: true,
      secure: PRODUCTION_URL.startsWith("https://"),
      sameSite: "lax",
      path: YOUTUBE_REDIRECT_PATH,
      maxAge: 10 * 60,
    });
    return response;
  }

  const env = getServerEnv();
  const appId = env.FACEBOOK_APP_ID?.trim();
  const appSecret = env.FACEBOOK_APP_SECRET?.trim();
  if (!appId || !appSecret) {
    return notConfigured("Facebook", "FACEBOOK_APP_ID and FACEBOOK_APP_SECRET");
  }
  let state: string;
  try {
    state = createSignedOAuthState(user.id, "facebook");
  } catch {
    return notConfigured("Facebook", "OAUTH_STATE_SECRET (or SUPABASE_SERVICE_ROLE_KEY)");
  }
  const redirectUri = OAUTH_REDIRECT_URIS.facebookCreator;
  const authorizeUrl = buildFacebookLoginDialogUrl({
    clientId: appId,
    redirectUri,
    state,
    version: (env.FACEBOOK_GRAPH_API_VERSION || "v26.0").trim(),
    configId: env.FACEBOOK_LOGIN_CONFIG_ID,
    permissions: FACEBOOK_REQUESTED_PERMISSIONS,
  });
  const response = NextResponse.redirect(authorizeUrl, { status: 302 });
  response.headers.set("Cache-Control", "no-store");
  const cookieName = creatorOAuthStateCookieName("facebook", state);
  if (!cookieName) return notConfigured("Facebook", "a valid OAuth state");
  response.cookies.set(cookieName, state, {
    httpOnly: true,
    secure: PRODUCTION_URL.startsWith("https://"),
    sameSite: "lax",
    path: FACEBOOK_REDIRECT_PATH,
    maxAge: 10 * 60,
  });
  return response;
}
