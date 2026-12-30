// resource-gate: cost requests=3 bytes=4000
//
// Three requests: today's day row, the upsert, and the audit row. Bodies are one list of four slugs, so 4,000
// bytes is a ceiling above what they can return, not a measured figure.
//
// Why a route of its own rather than a field on the type route: a swap is a fact about a DAY, not about a
// type. Writing it through the type's row would make the type's own record carry a decision that expires
// tonight, and the next reader of that row would have no way to tell a standing setting from today's choice.
import { NextRequest, NextResponse } from "next/server";

import { recordAdminAuditEvent } from "@/features/admin/services/audit";
import { requireAdminApi } from "@/features/admin/services/admin";
import { supabaseServerAdminRequest } from "@/lib/supabase/admin-rest";
import {
  dayModes,
  swappedDayTypes,
} from "@/features/videos/services/studio-slot-schedule";
import { gridModesForWeekday } from "@/features/videos/services/video-day-grid";

export const dynamic = "force-dynamic";

/** The weekday of a `yyyy-mm-dd` Cairo date. Noon UTC keeps the date from crossing a zone boundary. */
function cairoWeekdayOf(day: string): number {
  const parsed = new Date(`${day}T12:00:00Z`);
  return Number.isNaN(parsed.getTime()) ? new Date().getUTCDay() : parsed.getUTCDay();
}

/** The Cairo date, which is the day a swap applies to. */
function cairoDateKey(value: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Cairo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(value);
}

/**
 * Swapping one of today's four types for another, for today only.
 *
 * The owner picks which type gives way; nothing here picks for him. What this route refuses:
 *   - a type that is not in today's four, because there is nothing for it to give way to;
 *   - a type that is already in today's four, because it cannot come in twice;
 *   - a slug no mode makes, because the worker could not make it.
 *
 * The count never changes: one out, one in, four either way. That is the property that keeps a swap from
 * being a quiet way to raise how many films a day the factory makes.
 */
export async function POST(request: NextRequest) {
  const auth = await requireAdminApi("video.manage");
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status, headers: { "Cache-Control": "no-store" } });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "تعذر قراءة الطلب." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }
  const payload = (body ?? {}) as { outSlug?: unknown; inSlug?: unknown; day?: unknown };
  const outSlug = typeof payload.outSlug === "string" ? payload.outSlug.trim() : "";
  const inSlug = typeof payload.inSlug === "string" ? payload.inSlug.trim() : "";
  if (!outSlug || !inSlug) {
    return NextResponse.json({ error: "حدد النوع الخارج والنوع الداخل." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }
  if (outSlug === inSlug) {
    return NextResponse.json({ error: "النوع الخارج هو نفسه الداخل." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }

  const day = typeof payload.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(payload.day.trim())
    ? payload.day.trim()
    : cairoDateKey(new Date());

  // The day the swap applies to, from the grid: its length is the number of types that day has, and a stored
  // list of another length falls back to the default rather than emptying the day.
  const modes = gridModesForWeekday(cairoWeekdayOf(day));
  const slotsInDay = modes.length;

  let currentTypes: string[] | null = null;
  try {
    const rows = await supabaseServerAdminRequest<Array<{ type_slugs: string[] | null }>>(
      `/rest/v1/studio_programme_days?day=eq.${encodeURIComponent(day)}&select=type_slugs&limit=1`,
      { timeoutMs: 5_000, retries: 0 },
    );
    currentTypes = rows?.[0]?.type_slugs ?? null;
  } catch (error) {
    return NextResponse.json(
      {
        error: `تعذّرت قراءة برنامج اليوم: ${error instanceof Error ? error.message : String(error)}. لم يتغيّر شيء.`,
      },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }

  const next = swappedDayTypes({ modes, slotsInDay, dayTypes: currentTypes, outSlug, inSlug });
  if (!next) {
    const today = dayModes({ modes, slotsInDay, dayTypes: currentTypes }).map(String);
    return NextResponse.json(
      {
        error: `التبديل غير ممكن: ${outSlug} ليس من أنواع اليوم، أو ${inSlug} موجود فيه بالفعل.`,
        dayTypes: today,
      },
      { status: 409, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    await supabaseServerAdminRequest("/rest/v1/studio_programme_days?on_conflict=day", {
      timeoutMs: 5_000,
      retries: 0,
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify([{ day, type_slugs: next }]),
    });
  } catch (error) {
    return NextResponse.json(
      { error: `تعذّر حفظ التبديل: ${error instanceof Error ? error.message : String(error)}. لم يتغيّر شيء.` },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }

  const auditRecorded = await recordAdminAuditEvent({
    action: "admin.video_programme_day.swapped",
    permission: "video.manage",
    resourceType: "studio_programme_days",
    resourceId: day,
    metadata: { outSlug, inSlug, typeSlugs: next },
  })
    .then(() => true)
    .catch((error) => {
      console.error("[api/admin/video/programme-day] audit event failed after committed write:", error);
      return false;
    });

  return NextResponse.json(
    { ok: true, day, typeSlugs: next, auditRecorded },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}
