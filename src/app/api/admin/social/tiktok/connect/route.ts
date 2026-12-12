import { NextResponse } from "next/server";
import { requireAdminStepUpApi } from "@/features/admin/services/security";
import { buildAuthorizeUrl, newStateNonce, signState, tiktokRedirectUri } from "@/features/social/services/tiktok-oauth";
import { tiktokConnectScopes } from "@/features/social/services/tiktok-oauth-credentials";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Where the connect button goes. Admin and step-up guarded, because connecting a
 * publishing identity is an account change, not a page view.
 */
export async function GET(request: Request) {
  const auth = await requireAdminStepUpApi("social.publish", "/admin/social");
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  const clientKey = process.env.TIKTOK_CLIENT_KEY?.trim();
  const clientSecret = process.env.TIKTOK_CLIENT_SECRET?.trim();
  if (!clientKey || !clientSecret) {
    return NextResponse.json(
      { error: "TikTok is not configured: TIKTOK_CLIENT_KEY and TIKTOK_CLIENT_SECRET must be set on the Worker." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
  const origin = new URL(request.url).origin;
  // The admin who pressed the button travels inside the signed state. The
  // callback lives on the public Worker and has no admin session, so without
  // this it has no one to record as the person who connected the account, and
  // the credential save failed on a uuid column the moment a real account was
  // authorised.
  const state = signState(clientSecret, `${auth.profile.id}.${newStateNonce()}`);
  const url = buildAuthorizeUrl({
    clientKey,
    redirectUri: tiktokRedirectUri(origin),
    scopes: tiktokConnectScopes(process.env),
    state,
  });
  return NextResponse.redirect(url, { status: 302, headers: { "Cache-Control": "no-store" } });
}
