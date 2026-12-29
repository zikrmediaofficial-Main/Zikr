import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

import { refreshTikTokAccessToken } from "./tiktok-publish";

/**
 * TikTok's Login Kit: the browser is sent to the authorize page, TikTok returns
 * a code to our callback, and the code is exchanged server-side. The app secret
 * never leaves the server, so the exchange happens in the route handler.
 */
export const TIKTOK_AUTHORIZE_URL = "https://www.tiktok.com/v2/auth/authorize/";
export const TIKTOK_TOKEN_URL = "https://open.tiktokapis.com/v2/oauth/token/";
// Only the fields the login scope actually covers. Asking for username or
// avatar_url under user.info.basic makes TikTok reject the whole call, which is
// how a connected account ended up stored with no display name at all.
export const TIKTOK_USERINFO_URL = "https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name";
export const TIKTOK_REDIRECT_PATH = "/api/social/tiktok/callback";

export function tiktokRedirectUri(origin: string): string {
  return `${origin.replace(/\/$/, "")}${TIKTOK_REDIRECT_PATH}`;
}

export function buildAuthorizeUrl(input: {
  clientKey: string;
  redirectUri: string;
  scopes: readonly string[];
  state: string;
}): string {
  const url = new URL(TIKTOK_AUTHORIZE_URL);
  url.searchParams.set("client_key", input.clientKey);
  url.searchParams.set("scope", input.scopes.join(","));
  url.searchParams.set("response_type", "code");
  url.searchParams.set("redirect_uri", input.redirectUri);
  url.searchParams.set("state", input.state);
  return url.toString();
}

/** The state is signed so a callback that did not start here is refused. */
export function signState(secret: string, nonce: string): string {
  const signature = createHmac("sha256", secret).update(nonce).digest("hex").slice(0, 32);
  return `${nonce}.${signature}`;
}

export function verifyState(secret: string, state: string | null): boolean {
  if (!state) return false;
  const index = state.lastIndexOf(".");
  if (index <= 0) return false;
  const nonce = state.slice(0, index);
  const provided = state.slice(index + 1);
  const expected = createHmac("sha256", secret).update(nonce).digest("hex").slice(0, 32);
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(provided, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

export function newStateNonce(): string {
  return randomBytes(16).toString("hex");
}

export type TikTokTokenResponse = {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  refresh_expires_in?: number;
  open_id?: string;
  scope?: string;
  token_type?: string;
  error?: string;
  error_description?: string;
};

export async function exchangeCodeForTokens(input: {
  clientKey: string;
  clientSecret: string;
  code: string;
  redirectUri: string;
  fetchImpl?: typeof fetch;
}): Promise<TikTokTokenResponse> {
  const body = new URLSearchParams({
    client_key: input.clientKey,
    client_secret: input.clientSecret,
    code: input.code,
    grant_type: "authorization_code",
    redirect_uri: input.redirectUri,
  });
  const response = await (input.fetchImpl ?? fetch)(TIKTOK_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", "Cache-Control": "no-cache" },
    body: body.toString(),
  });
  const text = await response.text();
  try {
    return JSON.parse(text) as TikTokTokenResponse;
  } catch {
    return { error: "non_json_response", error_description: text.slice(0, 200) };
  }
}

export async function fetchTikTokDisplayName(accessToken: string, fetchImpl: typeof fetch = fetch): Promise<string | null> {
  try {
    const response = await fetchImpl(TIKTOK_USERINFO_URL, { headers: { Authorization: `Bearer ${accessToken}` } });
    const parsed = (await response.json()) as { data?: { user?: { display_name?: string; username?: string } } };
    return parsed?.data?.user?.display_name ?? parsed?.data?.user?.username ?? null;
  } catch {
    return null;
  }
}

export const TIKTOK_REVOKE_URL = "https://open.tiktokapis.com/v2/oauth/revoke/";

/**
 * Tell TikTok the grant is over, before we forget the token that proves it.
 *
 * Deleting the row drops our only copy of the credential, which ends our access
 * but leaves the app sitting in the user's authorised apps on TikTok. The revoke
 * endpoint takes an access token and we store only the refresh token, so we mint
 * one first; TikTok rotates the refresh token on that call, which does not matter
 * here because the row is deleted immediately afterwards either way.
 *
 * Returns false when TikTok could not be told (no token, an expired grant, a
 * network failure). The caller deletes the row regardless: the reader asked to
 * disconnect, and our record of the grant is not worth keeping to prove a point.
 */
export async function revokeTikTokAccess(input: {
  clientKey: string;
  clientSecret: string;
  refreshToken: string;
  fetchImpl?: typeof fetch;
}): Promise<boolean> {
  const minted = await refreshTikTokAccessToken({
    clientKey: input.clientKey,
    clientSecret: input.clientSecret,
    refreshToken: input.refreshToken,
    fetchImpl: input.fetchImpl,
  });
  if (!minted.ok) return false;
  try {
    const response = await (input.fetchImpl ?? fetch)(TIKTOK_REVOKE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", "Cache-Control": "no-cache" },
      body: new URLSearchParams({
        client_key: input.clientKey,
        client_secret: input.clientSecret,
        token: minted.accessToken,
      }).toString(),
    });
    return response.ok;
  } catch {
    return false;
  }
}
