import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { deleteCreatorTikTokAccount } from "@/features/social/services/creator-tiktok-credentials";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// resource-gate: cost requests=1 bytes=2000 one session read and one delete of the caller's own row

/**
 * Disconnect the signed-in creator's own TikTok account.
 *
 * The user id comes from the session. There is no parameter for it, which is the
 * whole protection: a request cannot ask to disconnect someone else's account
 * because a request has no way to name one.
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  const user = data?.user ?? null;
  const origin = new URL(request.url).origin;
  if (!user) {
    return NextResponse.redirect(new URL("/auth/login?next=/profile", origin), {
      status: 303,
      headers: { "Cache-Control": "no-store" },
    });
  }
  await deleteCreatorTikTokAccount(user.id);
  return NextResponse.redirect(new URL("/profile?tiktok=disconnected", origin), {
    status: 303,
    headers: { "Cache-Control": "no-store" },
  });
}
