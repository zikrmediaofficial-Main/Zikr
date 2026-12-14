import { NextResponse } from "next/server";

import { recordAdminAuditEvent } from "@/features/admin/services/audit";
import { requireAdminApi } from "@/features/admin/services/admin";
import { supabaseServerAdminRequest } from "@/lib/supabase/admin-rest";
import {
  parseVideoAutomationDefaults,
  type VideoAutomationDefaults,
} from "@/features/videos/services/video-automation-defaults";

export const dynamic = "force-dynamic";

/**
 * تشغيل الأتمتة — the programme, promo cadence, timezone and publish cutoff the
 * automatic run uses. Stored in admin_settings beside the other video defaults; the
 * runner writes them into the environment the worker already reads, and the environment
 * remains the fallback when no row exists.
 */

const SETTING_KEY = "video_automation_defaults";

async function readDefaults(): Promise<VideoAutomationDefaults | null> {
  const rows = await supabaseServerAdminRequest<Array<{ value: unknown }>>(
    `/rest/v1/admin_settings?key=eq.${SETTING_KEY}&select=value&limit=1`, { timeoutMs: 5_000, retries: 0 }
  ).catch(() => []);
  return parseVideoAutomationDefaults(rows?.[0]?.value);
}

export async function GET() {
  const auth = await requireAdminApi("video.manage");
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status, headers: { "Cache-Control": "no-store" } });
  }
  const defaults = await readDefaults();
  return NextResponse.json({ defaults: defaults ?? null }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const auth = await requireAdminApi("video.manage");
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status, headers: { "Cache-Control": "no-store" } });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "تعذر قراءة الطلب." }, { status: 400 });
  }

  const next = parseVideoAutomationDefaults(body);
  if (!next) {
    return NextResponse.json(
      {
        error:
          "قيم التشغيل غير صالحة: البرنامج يجب أن يكون من القائمة، والهدف الأسبوعي رقمًا مسموحًا، والمنطقة الزمنية معروفة، وتاريخ النشر بصيغة صحيحة.",
      },
      { status: 400 },
    );
  }

  const current = await readDefaults();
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
    action: "admin.video_automation_defaults.saved",
    permission: "video.manage",
    resourceType: "admin_settings",
    resourceId: SETTING_KEY,
    metadata: { previous: current, next },
  })
    .then(() => true)
    .catch(error => {
      console.error("[api/admin/video/automation-defaults] audit event failed after committed write:", error);
      return false;
    });

  return NextResponse.json(
    { ok: true, previous: current, current: next, auditRecorded },
    { headers: { "Cache-Control": "no-store" } },
  );
}

/** Exported for the contract test: the key must match the one the runner reads. */
export const VIDEO_AUTOMATION_DEFAULTS_SETTING_KEY = SETTING_KEY;
