import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  deleteCreatorPublishAccount,
  isCreatorPublishProvider,
} from "@/features/social/services/creator-publish-accounts";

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
  await deleteCreatorPublishAccount(user.id, provider);
  return NextResponse.redirect(new URL(`/profile?publish=${provider}_disconnected`, origin), {
    status: 303,
    headers: { "Cache-Control": "no-store" },
  });
}
