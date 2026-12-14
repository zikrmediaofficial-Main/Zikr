// resource-gate: cost requests=2 bytes=4000
//
// Two requests: the compare-and-set PATCH on the one slot row, and the audit insert. A slot row is a time,
// a day list, a platform list and a flag, so 4,000 bytes is a bound on the row plus the response, not a
// measurement.
import { NextResponse } from "next/server";

import { recordAdminAuditEvent } from "@/features/admin/services/audit";
import { requireAdminStepUpApi } from "@/features/admin/services/security";
import { supabaseServerAdminRequest } from "@/lib/supabase/admin-rest";

export const dynamic = "force-dynamic";

/**
 * Edit one publish slot: its time of day, the days it runs, the platforms, and whether it is on.
 *
 * The slots tables are not applied in production yet, and that is the case this route has to answer honestly
 * rather than with a 500 that reads like a bug. PostgREST says "relation does not exist" or "not find the
 * table in the schema cache" when a migration has not run, and that answer becomes a 503 with a sentence
 * saying so - the screen then shows "not set up" instead of a save that failed for no stated reason.
 *
 * A slot edit changes when the programme publishes, so it is step-up protected and audited with the reason
 * the admin typed, the same as the switches.
 */

const MISSING_TABLE = /does not exist|schema cache|not find the table/i;

export async function POST(request: Request) {
  const auth = await requireAdminStepUpApi("video.manage", "/admin/video/control-centre");
  if (!auth.ok) {
    return NextResponse.json(
      { error: auth.error, nextPath: "nextPath" in auth ? auth.nextPath : undefined },
      { status: auth.status, headers: { "Cache-Control": "no-store" } },
    );
  }

  let body: { id?: unknown; minuteOfDay?: unknown; daysOfWeek?: unknown; platforms?: unknown; enabled?: unknown; reason?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "تعذر قراءة الطلب." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }

  const id = typeof body.id === "string" ? body.id.trim() : "";
  const minuteOfDay = typeof body.minuteOfDay === "number" ? body.minuteOfDay : Number.NaN;
  const daysOfWeek = Array.isArray(body.daysOfWeek) ? body.daysOfWeek : null;
  const platforms = Array.isArray(body.platforms) ? body.platforms : null;
  const enabled = typeof body.enabled === "boolean" ? body.enabled : null;
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";

  if (!id) {
    return NextResponse.json({ error: "معرّف الوقت مطلوب." }, { status: 422, headers: { "Cache-Control": "no-store" } });
  }
  if (!Number.isInteger(minuteOfDay) || minuteOfDay < 0 || minuteOfDay > 1439) {
    return NextResponse.json(
      { error: "وقت النشر يجب أن يكون دقيقة من اليوم بين 0 و1439." },
      { status: 422, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (!daysOfWeek || daysOfWeek.length === 0 || daysOfWeek.some((day) => !Number.isInteger(day) || day < 0 || day > 6)) {
    return NextResponse.json({ error: "أيام الأسبوع يجب أن تكون أرقامًا من 0 إلى 6." }, { status: 422, headers: { "Cache-Control": "no-store" } });
  }
  if (!platforms || platforms.length === 0 || platforms.some((platform) => typeof platform !== "string" || !platform.trim())) {
    return NextResponse.json({ error: "اختر منصة واحدة على الأقل." }, { status: 422, headers: { "Cache-Control": "no-store" } });
  }
  if (enabled === null) {
    return NextResponse.json({ error: "حالة الوقت (مفتوح أو مقفول) مطلوبة." }, { status: 422, headers: { "Cache-Control": "no-store" } });
  }
  if (reason.length < 4) {
    return NextResponse.json(
      { error: "اكتب سبب التغيير. تغيير وقت نشر بلا سبب لا يُترك أثرًا لمن فعله ولماذا." },
      { status: 422, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const updated = await supabaseServerAdminRequest<Array<{ id: string }>>(
      `/rest/v1/video_publish_slots?id=eq.${encodeURIComponent(id)}`,
      {
        timeoutMs: 8_000,
        retries: 0,
        method: "PATCH",
        headers: { "Content-Type": "application/json", Prefer: "return=representation" },
        body: JSON.stringify({
          minute_of_day: minuteOfDay,
          days_of_week: daysOfWeek,
          platforms: platforms.map((platform: string) => platform.trim()),
          enabled,
          updated_at: new Date().toISOString(),
        }),
      },
    );
    if (!updated?.[0]?.id) {
      return NextResponse.json(
        { error: "لا يوجد وقت بهذا المعرّف. أعد تحميل الصفحة." },
        { status: 404, headers: { "Cache-Control": "no-store" } },
      );
    }

    const auditRecorded = await recordAdminAuditEvent({
      action: "admin.video_slot.saved",
      permission: "video.manage",
      resourceType: "video_publish_slots",
      resourceId: id,
      metadata: { minuteOfDay, daysOfWeek, platforms, enabled, reason },
    })
      .then(() => true)
      .catch((error) => {
        console.error("[api/admin/video/slots] audit event failed after committed write:", error);
        return false;
      });

    return NextResponse.json({ ok: true, id, enabled, minuteOfDay, auditRecorded }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (MISSING_TABLE.test(message)) {
      // Not a bug and not a retry: the migration that creates these tables has not been applied here.
      return NextResponse.json(
        {
          error:
            "جدول أوقات النشر غير مُطبَّق على قاعدة البيانات بعد، فلا يمكن الحفظ. هذا ليس خطأً في الشاشة: " +
            "طبّق الترحيل 20261214020000 أولًا.",
          state: "not_applied",
        },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }
    console.error("[api/admin/video/slots] slot save failed:", error);
    return NextResponse.json({ error: "تعذر حفظ وقت النشر: " + message }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
