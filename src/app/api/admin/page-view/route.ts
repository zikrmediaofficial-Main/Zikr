import { NextResponse } from "next/server";
import { requireAdminApi } from "@/features/admin/services/admin";
import { readBoundedJsonBody } from "@/lib/request/bounded-json-body";
import { recordAdminPageView } from "@/features/admin/services/analytics";

/**
 * The one admin write a read-only panel user makes by using the panel, on purpose.
 *
 * This route gates on `admin.access` - the door - rather than on an area's manage permission, and
 * that is deliberate: it records that somebody looked at a page, attributed to their own profile id,
 * so a reader opening the panel is the author of the row. Gating it on a write permission would mean
 * the panel records views only for the people who could change things, which is the opposite of what
 * an analytics surface is for.
 *
 * It is named here because the read/write split was audited route by route on 2026-12-21 and this
 * was the single mutation that answered 400 to a reader's empty body instead of 403: the gate let it
 * through and the body parser refused it. The next person auditing the split will find this route
 * the same way and should find the decision, not a gap.
 */
export async function POST(request: Request) {
  const auth = await requireAdminApi("admin.access");
  if (!auth.ok) {
    return NextResponse.json(
      { error: auth.error },
      { status: auth.status, headers: { "Cache-Control": "no-store" } },
    );
  }
  const bodyResult = await readBoundedJsonBody(request, 4 * 1024);
  if (!bodyResult.ok) {
    return NextResponse.json(
      { error: bodyResult.error },
      { status: bodyResult.status, headers: { "Cache-Control": "no-store" } },
    );
  }
  const body = bodyResult.value && typeof bodyResult.value === "object" && !Array.isArray(bodyResult.value)
    ? bodyResult.value as Record<string, unknown>
    : {};
  const route = typeof body.route === "string" ? body.route : "/admin";
  await recordAdminPageView(route, auth.profile.id);
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
