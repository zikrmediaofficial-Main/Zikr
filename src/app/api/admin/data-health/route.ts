import { NextResponse } from "next/server";

import { probeAdminDataRead } from "@/features/admin/services/data-health";

export const dynamic = "force-dynamic";

/**
 * Machine-only health probe for the deploy job.
 *
 * The runner has no admin session, and an anonymous health route would be an
 * inventory of the system for anyone who found it. So this answers one shared
 * secret header and nothing else, and it answers with a boolean and a code: no
 * rows, no counts, no timings, no schema. A caller without the token gets a 404,
 * the same answer an unknown path gives.
 *
 * It exists because the admin Worker spent its first 46 hours without the
 * service-role key and no deploy noticed: /admin answers 307 whether or not the
 * page behind it can read anything.
 */
export async function GET(request: Request) {
  const expected = process.env.ADMIN_HEALTH_TOKEN?.trim() ?? "";
  const presented = request.headers.get("x-zikr-health-token")?.trim() ?? "";
  if (!expected || presented !== expected) {
    return new NextResponse(null, { status: 404 });
  }

  const probe = await probeAdminDataRead();
  return NextResponse.json(
    { ok: probe.ok, code: probe.code },
    { status: probe.ok ? 200 : 503, headers: { "cache-control": "no-store" } },
  );
}
