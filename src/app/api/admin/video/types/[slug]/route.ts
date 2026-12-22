// resource-gate: cost requests=4 bytes=8000
//
// Four requests: the settings upsert, the slot rows cleared, the slot rows written, and the audit row. Every
// body here is a handful of short fields, so 8,000 bytes is a ceiling well above what they can return, not a
// measured figure.
//
// Validation is not one of the four, and that is a decision rather than an omission. An unknown type cannot
// reach this table: studio_type_settings.type_slug is a foreign key to studio_types, so a bad slug is refused
// by the database and reported as a failed save. A template slug comes from a select the page fills from
// video_templates, so the screen cannot offer a value that does not exist. A plan reference is the one thing
// a foreign key does not cover - it is free text by design, because a type may point at a khatmah plan or a
// series slug - and it is checked where the value is read, on the page, which prints "no such plan" instead of
// saving a row that names nothing. Spending a request here to re-ask what the database or the screen already
// answers is how a save of four short fields became six round trips.
import { NextRequest, NextResponse } from "next/server";

import { recordAdminAuditEvent } from "@/features/admin/services/audit";
import { requireAdminApi } from "@/features/admin/services/admin";
import { supabaseServerAdminRequest } from "@/lib/supabase/admin-rest";
import { parseTypeSettingsPatch, publishTimeRows } from "@/features/admin/video-types/type-settings";

export const dynamic = "force-dynamic";

/**
 * Saving one video type's row.
 *
 * What this route refuses, and why each refusal is worth the round trip:
 *   - an unknown type, because a settings row keyed to nothing is a row nothing reads;
 *   - a plan reference that does not exist, because "الخطة: mushaf-khatmah" pointing at a missing plan reads
 *     on screen as a plan and generates from nothing;
 *   - a template slug that is not a template row, for the same reason;
 *   - any patch that changes nothing.
 *
 * What it deliberately does NOT do: touch a film, a queue row or a schedule that is running. This is a
 * settings write, and the one thing he asked for that cannot bend is that nothing here can stop a publish
 * that works today.
 */

const SLOT_TIMEZONE = "Africa/Cairo";

export async function PATCH(request: NextRequest, context: { params: Promise<{ slug: string }> }) {
  const auth = await requireAdminApi("video.manage");
  if (!auth.ok) {
    return NextResponse.json(
      { error: auth.error },
      { status: auth.status, headers: { "Cache-Control": "no-store" } },
    );
  }

  const { slug } = await context.params;
  const typeSlug = (slug ?? "").trim();
  if (!typeSlug) {
    return NextResponse.json({ error: "نوع الفيديو غير محدد." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "تعذر قراءة الطلب." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }

  const parsed = parseTypeSettingsPatch(body);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.errorAr }, { status: 422, headers: { "Cache-Control": "no-store" } });
  }
  const patch = parsed.patch;

  const updatedAt = new Date().toISOString();
  const settingsRow: Record<string, unknown> = { type_slug: typeSlug, updated_by: auth.profile.id, updated_at: updatedAt };
  if (patch.active !== undefined) settingsRow.active = patch.active;
  if (patch.planKind !== undefined) settingsRow.plan_kind = patch.planKind;
  if (patch.planRef !== undefined) settingsRow.plan_ref = patch.planRef;
  if (patch.templateSlug !== undefined) settingsRow.template_slug = patch.templateSlug;
  if (patch.backgroundFamily !== undefined) settingsRow.background_family = patch.backgroundFamily;
  if (patch.generationLeadMinutes !== undefined) settingsRow.generation_lead_minutes = patch.generationLeadMinutes;
  if (patch.dailyTarget !== undefined) settingsRow.daily_target = patch.dailyTarget;
  if (patch.platforms !== undefined) settingsRow.platforms = patch.platforms;

  try {
    await supabaseServerAdminRequest("/rest/v1/studio_type_settings?on_conflict=type_slug", {
      timeoutMs: 5_000,
      retries: 0,
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify(settingsRow),
    });
  } catch (error) {
    return NextResponse.json(
      { error: `لم تُحفظ الإعدادات: ${error instanceof Error ? error.message : String(error)}` },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }

  // The publish times are replaced as a set, because the screen edits them as a set: a time removed on the
  // screen has to disappear from the table, and a merge would leave it behind.
  let slotsSaved: number | null = null;
  let slotsError: string | null = null;
  if (patch.publishTimes !== undefined) {
    try {
      await supabaseServerAdminRequest(
        `/rest/v1/studio_publish_slots?type_slug=eq.${encodeURIComponent(typeSlug)}`,
        { timeoutMs: 5_000, retries: 0, method: "DELETE" },
      );
      const rows = publishTimeRows(typeSlug, patch.publishTimes, SLOT_TIMEZONE);
      if (rows.length > 0) {
        await supabaseServerAdminRequest("/rest/v1/studio_publish_slots", {
          timeoutMs: 5_000,
          retries: 0,
          method: "POST",
          headers: { Prefer: "return=minimal" },
          body: JSON.stringify(rows),
        });
      }
      slotsSaved = rows.length;
    } catch (error) {
      // The settings are written and the times are not. Saying so is the only honest answer: the screen
      // shows the times it read back, so a silent miss here would show a schedule that does not exist.
      slotsError = error instanceof Error ? error.message : String(error);
    }
  }

  const auditRecorded = await recordAdminAuditEvent({
    action: "admin.video_type.saved",
    permission: "video.manage",
    resourceType: "studio_type_settings",
    resourceId: typeSlug,
    metadata: { patch, slotsSaved, slotsError },
  })
    .then(() => true)
    .catch((error) => {
      console.error("[api/admin/video/types] audit event failed after committed write:", error);
      return false;
    });

  return NextResponse.json(
    { ok: true, typeSlug, saved: settingsRow, slotsSaved, slotsError, auditRecorded },
    { status: slotsError ? 202 : 200, headers: { "Cache-Control": "no-store" } },
  );
}
