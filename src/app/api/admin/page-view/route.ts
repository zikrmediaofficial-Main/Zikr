import { NextResponse } from "next/server";
import { requireAdminApi } from "@/features/admin/services/admin";
import { readBoundedJsonBody } from "@/lib/request/bounded-json-body";
import { recordAdminPageView } from "@/features/admin/services/analytics";

/**
 * The one write endpoint in the admin API that asks for a read-level permission, on purpose.
 *
 * Its caller is the admin layout's own tracker (AdminPageViewTracker, mounted in
 * src/app/(ar)/admin/layout.tsx): every admin page POSTs {route} here on mount, for every account
 * that got past admin.access. Requiring a manage permission would 403 a reader's own page views,
 * so the audience of the caller IS the gate: whoever may open the panel may record that they did.
 * What it writes is one row naming a route and the profile that viewed it, never analytics data.
 *
 * The permission matrix carries the same sentence. If a future slice tightens this to manage, it
 * has to change the tracker with it, or readers stop being counted.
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
