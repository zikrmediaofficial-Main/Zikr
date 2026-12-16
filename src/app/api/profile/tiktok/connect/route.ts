import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { buildAuthorizeUrl, newStateNonce, signState, tiktokRedirectUri } from "@/features/social/services/tiktok-oauth";
import { CREATOR_TIKTOK_SCOPES } from "@/features/social/services/creator-tiktok-credentials";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// resource-gate: cost requests=1 bytes=2000 one session read, no database write on this request: it mints a state nonce and redirects to TikTok

/**
 * A creator connecting their own TikTok account.
 *
 * This is the creator-facing twin of the admin connect route, and the differences
 * are the point: it is open to any signed-in user, it asks for publishing as well
 * as the profile scope, and the id that travels inside the signed state is the
 * session user's, never a value from the request.
 *
 * The signed state carries the purpose ("creator") because the shared callback
 * must know which store to write: the platform's single row, or this creator's
 * own.
 */
export async function GET(request: Request) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  const user = data?.user ?? null;
  if (!user) {
    const url = new URL("/auth/login", new URL(request.url).origin);
    url.searchParams.set("next", "/profile");
    return NextResponse.redirect(url, { status: 302, headers: { "Cache-Control": "no-store" } });
  }

  const clientKey = process.env.TIKTOK_CLIENT_KEY?.trim();
  const clientSecret = process.env.TIKTOK_CLIENT_SECRET?.trim();
  if (!clientKey || !clientSecret) {
    return NextResponse.json(
      { error: "TikTok is not configured: TIKTOK_CLIENT_KEY and TIKTOK_CLIENT_SECRET must be set." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  const origin = new URL(request.url).origin;
  const state = signState(clientSecret, `creator.${user.id}.${newStateNonce()}`);
  const url = buildAuthorizeUrl({
    clientKey,
    redirectUri: tiktokRedirectUri(origin),
    scopes: CREATOR_TIKTOK_SCOPES,
    state,
  });
  return NextResponse.redirect(url, { status: 302, headers: { "Cache-Control": "no-store" } });
}
