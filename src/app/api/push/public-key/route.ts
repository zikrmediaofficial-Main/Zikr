import { NextResponse } from "next/server";
import { createAdminClient, isSupabaseConfigured } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * A cached key survives a rotation, and a subscription created with a key the server no longer
 * signs with is refused by the push service on every request - the exact failure of 2026-11-21.
 * The answer is one small read per registration attempt, so there is nothing to save by caching
 * it: a stale 200 is worse than a 503, because a 503 refuses the registration and a stale 200
 * creates one that can never be delivered to.
 */
const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

/**
 * Returns the application-server public key required by PushManager.subscribe().
 * The matching private VAPID key remains in a service-role-only database record.
 */
export async function GET() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Push delivery is unavailable." },
      { status: 503, headers: NO_STORE }
    );
  }

  try {
    const admin = createAdminClient();
    const { data, error } = await admin.rpc("get_push_vapid_public_key");
    if (error) throw error;

    if (typeof data !== "string" || data.length === 0) {
      // The scheduled worker provisions the key pair on its first safe run.
      return NextResponse.json(
        { error: "Push delivery is initializing." },
        { status: 503, headers: NO_STORE }
      );
    }

    return NextResponse.json(
      { publicKey: data },
      { headers: NO_STORE }
    );
  } catch (error) {
    console.error("[push] Failed to read VAPID public key:", error);
    return NextResponse.json(
      { error: "Push delivery is unavailable." },
      { status: 503, headers: NO_STORE }
    );
  }
}
