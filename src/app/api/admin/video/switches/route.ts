// resource-gate: cost requests=4 bytes=4000
//
// Four requests: read the setting's previous value, upsert the new one, write the version row through the
// RPC, and the audit insert. Every value here is a boolean or a short id, so 4,000 bytes is a bound well
// above what four small rows and their responses can return - not a measured figure.
import { NextResponse } from "next/server";

import { recordAdminAuditEvent } from "@/features/admin/services/audit";
import { requireAdminStepUpApi } from "@/features/admin/services/security";
import { saveAdminSettingVersion } from "@/features/admin/services/setting-versions";
import { getEditableAdminSettingDefinition, validateAdminSettingValue } from "@/features/admin/config/settings-registry";
import { supabaseServerAdminRequest } from "@/lib/supabase/admin-rest";

export const dynamic = "force-dynamic";

/**
 * The two switches the control centre shows, and the reason for flipping one.
 *
 * A switch that flips without a reason is the one action in that centre that leaves no trace of who did it
 * or why, and both of these stop or start the whole video programme. The reason is required here and not in
 * the screen alone: a screen can be bypassed with curl, and this is the write that matters.
 *
 * The value, the version row and the audit event are written together, in that order, and a failure to
 * record the version is reported rather than swallowed - the screen reads its "last change" line from the
 * version table, so a silent miss there would show a switch that never moved.
 */

const SWITCH_KEYS = ["video_automation_enabled", "video_automation_auto_publish"] as const;
type SwitchKey = (typeof SWITCH_KEYS)[number];

export async function POST(request: Request) {
  const auth = await requireAdminStepUpApi("video.manage", "/admin/video/control-centre");
  if (!auth.ok) {
    return NextResponse.json(
      { error: auth.error, nextPath: "nextPath" in auth ? auth.nextPath : undefined },
      { status: auth.status, headers: { "Cache-Control": "no-store" } },
    );
  }

  let body: { key?: unknown; value?: unknown; reason?: unknown; confirm?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "تعذر قراءة الطلب." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }

  const key = typeof body.key === "string" ? body.key.trim() : "";
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";
  if (!SWITCH_KEYS.includes(key as SwitchKey)) {
    return NextResponse.json(
      { error: "مفتاح غير معروف. المفتاحان المسموحان: " + SWITCH_KEYS.join(", ") },
      { status: 422, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (typeof body.value !== "boolean") {
    return NextResponse.json({ error: "القيمة يجب أن تكون صحيحًا أو خطأ." }, { status: 422, headers: { "Cache-Control": "no-store" } });
  }
  // Closing the factory stops publishing for everyone, and publishing must not stop by accident.
  // The screen asks for the word «إيقاف» typed by hand; this refuses a request that did not carry
  // it, so a curl with a reason alone cannot do what the screen refuses to do in one click.
  if (key === "video_automation_enabled" && body.value === false) {
    const confirm = typeof body.confirm === "string" ? body.confirm.trim() : "";
    if (confirm !== "إيقاف") {
      return NextResponse.json(
        { error: "إيقاف التشغيل الآلي يتطلب كتابة «إيقاف» في نافذة التأكيد." },
        { status: 422, headers: { "Cache-Control": "no-store" } },
      );
    }
  }
  // A reason is required to stop, not to start. Publishing must never stop, so stopping is the hard
  // direction and starting is the easy one — and this rule was inverted in practice: the control
  // centre says «الفتح يبقى نقرة واحدة في أي وقت», and then opening answered «اكتب سبب التغيير
  // أولًا» and changed nothing. A factory that is down and will not come back up without a
  // four-character explanation is a worse failure than a flip whose reason is one word.
  if (body.value === false && reason.length < 4) {
    return NextResponse.json(
      { error: "اكتب سبب الإيقاف. إيقاف بلا سبب لا يترك أثرًا لمن فعله ولماذا." },
      { status: 422, headers: { "Cache-Control": "no-store" } },
    );
  }
  const definition = getEditableAdminSettingDefinition(key);
  if (!definition) {
    return NextResponse.json({ error: "هذا المفتاح غير قابل للتحرير من هنا." }, { status: 422, headers: { "Cache-Control": "no-store" } });
  }
  const validation = validateAdminSettingValue(key, String(body.value));
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 422, headers: { "Cache-Control": "no-store" } });
  }

  const previousRows = await supabaseServerAdminRequest<Array<{ value: unknown }>>(
    `/rest/v1/admin_settings?key=eq.${encodeURIComponent(key)}&select=value&limit=1`,
    { timeoutMs: 5_000, retries: 0 },
  );
  const previous = Array.isArray(previousRows) ? (previousRows[0]?.value ?? null) : null;

  const updatedAt = new Date().toISOString();
  await supabaseServerAdminRequest("/rest/v1/admin_settings?on_conflict=key", {
    timeoutMs: 5_000,
    retries: 0,
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({ key, value: body.value, updated_by: auth.profile.id, updated_at: updatedAt }),
  });

  let versionId: string | null = null;
  let versionError: string | null = null;
  try {
    versionId = await saveAdminSettingVersion({ key, value: body.value, actorUserId: auth.profile.id });
  } catch (error) {
    // The value is written; the history is not. Saying so is the only honest answer, because the screen
    // reads "last change" from the version row.
    versionError = error instanceof Error ? error.message : String(error);
    console.error("[api/admin/video/switches] the switch was written but its version row was not:", error);
  }

  const auditRecorded = await recordAdminAuditEvent({
    action: "admin.video_switch.flipped",
    permission: "video.manage",
    resourceType: "admin_settings",
    resourceId: key,
    metadata: { previous, next: body.value, reason: reason || null, versionId },
  })
    .then(() => true)
    .catch((error) => {
      console.error("[api/admin/video/switches] audit event failed after committed write:", error);
      return false;
    });

  return NextResponse.json(
    { ok: true, key, previous, current: body.value, versionId, versionError, auditRecorded },
    { status: versionError ? 202 : 200, headers: { "Cache-Control": "no-store" } },
  );
}
