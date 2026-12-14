import { NextResponse } from "next/server";

import { recordAdminAuditEvent } from "@/features/admin/services/audit";
import { requireAdminApi } from "@/features/admin/services/admin";
import { supabaseServerAdminRequest } from "@/lib/supabase/admin-rest";
import {
  parseVideoCompositionOverrides,
  parseVideoCompositionTuning,
  videoCompositionKey,
  type VideoCompositionKey,
  type VideoCompositionOverrides,
  type VideoCompositionTuning,
} from "@/features/videos/services/video-composition";

export const dynamic = "force-dynamic";

/**
 * الشكل الافتراضي — the look the automatic pipeline draws with.
 *
 * Stored in admin_settings beside the other video automation settings, because
 * that is the row the background-jobs runner already reads at the start of a run.
 * The per-video block in a request still wins over this, so a default never
 * overwrites a deliberate choice.
 */

const SETTING_KEY = "video_look_defaults";
const CATEGORY_KEYS: VideoCompositionKey[] = [
  "quran",
  "hadith",
  "dua",
  "adhkar",
  "story",
  "kids",
  "editorial",
];

async function readDefaults(): Promise<VideoCompositionOverrides | null> {
  const rows = await supabaseServerAdminRequest<Array<{ value: unknown }>>(
    `/rest/v1/admin_settings?key=eq.${SETTING_KEY}&select=value&limit=1`, { timeoutMs: 5_000, retries: 0 }
  ).catch(() => []);
  return parseVideoCompositionOverrides(rows?.[0]?.value);
}

export async function GET() {
  const auth = await requireAdminApi("video.manage");
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status, headers: { "Cache-Control": "no-store" } });
  }
  const defaults = await readDefaults();
  return NextResponse.json(
    { defaults: defaults ?? null },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(request: Request) {
  const auth = await requireAdminApi("video.manage");
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status, headers: { "Cache-Control": "no-store" } });
  }

  let body: { key?: unknown; tuning?: unknown };
  try {
    body = (await request.json()) as { key?: unknown; tuning?: unknown };
  } catch {
    return NextResponse.json({ error: "تعذر قراءة الطلب." }, { status: 400 });
  }

  const key = typeof body.key === "string" ? body.key : "";
  if (!CATEGORY_KEYS.includes(key as VideoCompositionKey)) {
    return NextResponse.json({ error: "نوع الفيديو غير صالح لهذا الإعداد." }, { status: 400 });
  }
  const tuning = parseVideoCompositionTuning(body.tuning);
  if (!tuning) {
    return NextResponse.json({ error: "لا توجد قيم صالحة لحفظها كافتراضي." }, { status: 400 });
  }

  const current = await readDefaults();
  const previous = current?.categories?.[key as VideoCompositionKey] ?? null;
  const next: VideoCompositionOverrides = {
    ...(current ?? {}),
    categories: {
      ...(current?.categories ?? {}),
      [key as VideoCompositionKey]: tuning,
    },
  };

  const updatedAt = new Date().toISOString();
  await supabaseServerAdminRequest("/rest/v1/admin_settings?on_conflict=key", { timeoutMs: 5_000, retries: 0,
    method: "POST",
    headers: { "Prefer": "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({
      key: SETTING_KEY,
      value: next,
      updated_by: auth.profile.id,
      updated_at: updatedAt,
    }),
  });

  const auditRecorded = await recordAdminAuditEvent({
    action: "admin.video_look_defaults.saved",
    permission: "video.manage",
    resourceType: "admin_settings",
    resourceId: SETTING_KEY,
    metadata: { category: key, previous, next: tuning },
  })
    .then(() => true)
    .catch(error => {
      console.error("[api/admin/video/look-defaults] audit event failed after committed write:", error);
      return false;
    });

  return NextResponse.json(
    { ok: true, key, previous, current: tuning, auditRecorded },
    { headers: { "Cache-Control": "no-store" } }
  );
}

/** Exported for the contract test: the key must match the one the runner reads. */
export const VIDEO_LOOK_DEFAULTS_SETTING_KEY = SETTING_KEY;
