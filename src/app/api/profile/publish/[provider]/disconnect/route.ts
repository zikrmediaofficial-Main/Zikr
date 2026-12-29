import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  deleteCreatorPublishAccount,
  isCreatorPublishProvider,
} from "@/features/social/services/creator-publish-accounts";
import { readCreatorTikTokRefreshToken } from "@/features/social/services/creator-tiktok-credentials";
import { revokeTikTokAccess } from "@/features/social/services/tiktok-oauth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// resource-gate: cost requests=1 bytes=2000 one session read and one delete of the caller's own row

type RouteContext = { params: Promise<{ provider: string }> };

/**
 * Disconnect the signed-in creator's own account on one platform.
 *
 * The user id comes from the session. There is no parameter for it, which is the
 * whole protection: a request cannot ask to disconnect someone else's account
 * because a request has no way to name one. The row carries the only copy of the
 * token, so deleting the row is what revokes our access to it.
 *
 * For TikTok, "disconnect" also has to mean what the reader thinks it means: the
 * app must leave the account's authorised apps on TikTok itself. We ask TikTok to
 * revoke the grant first, best effort, and delete the row whatever the answer -
 * an unanswered revoke is not a reason to keep a token the reader asked us to
 * throw away.
 */
export async function POST(request: Request, context: RouteContext) {
  const { provider } = await context.params;
  const origin = new URL(request.url).origin;
  if (!isCreatorPublishProvider(provider)) {
    return NextResponse.json({ error: "Unknown publishing platform." }, { status: 404 });
  }
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  const user = data?.user ?? null;
  if (!user) {
    return NextResponse.redirect(new URL("/auth/login?next=/profile", origin), {
      status: 303,
      headers: { "Cache-Control": "no-store" },
    });
  }
  // Whether the platform itself was told. It travels back to the profile page because
  // "we deleted our copy" and "the app is gone from their account" are two different
  // sentences, and the reader is owed the true one.
  let revoked = true;
  if (provider === "tiktok") {
    const clientKey = process.env.TIKTOK_CLIENT_KEY?.trim();
    const clientSecret = process.env.TIKTOK_CLIENT_SECRET?.trim();
    const refreshToken = await readCreatorTikTokRefreshToken(user.id);
    // An explicit branch, not a ternary on Boolean(...): TypeScript does not narrow the three
    // values through that, and revokeTikTokAccess takes three non-optional strings.
    if (clientKey && clientSecret && refreshToken) {
      revoked = await revokeTikTokAccess({ clientKey, clientSecret, refreshToken });
    } else {
      revoked = false;
    }
  }

  await deleteCreatorPublishAccount(user.id, provider);
  const done = new URL(`/profile?publish=${provider}_disconnected`, origin);
  if (!revoked) done.searchParams.set("revoked", "0");
  return NextResponse.redirect(done, {
    status: 303,
    headers: { "Cache-Control": "no-store" },
  });
}
