// resource-gate: cost requests=2 bytes=200
import { createClient } from "@/lib/supabase/server";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * End the session from an address the Worker always answers.
 *
 * Signing out used to be a Server Action, which posts to the page's own URL. Cloudflare's
 * asset layer answers a prerendered page as a static file and rejects every method except GET
 * and HEAD, so on 2026-12-14 that POST returned 405 on all 68 asset-served routes: a reader on
 * a shared device could not sign out anywhere except the handful of pages the Worker renders.
 * An API route is not a file, so the Worker handles it on every page.
 *
 * The session is revoked at Supabase and the auth cookies are cleared here, on the response,
 * because the browser client cannot delete a cookie the server set.
 */
export async function POST() {
  const supabase = await createClient();
  await supabase.auth.signOut();

  return NextResponse.json(
    { ok: true },
    { headers: { "Cache-Control": "no-store" } },
  );
}
