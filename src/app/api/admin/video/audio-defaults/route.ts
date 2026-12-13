import { NextResponse } from "next/server";

import { recordAdminAuditEvent } from "@/features/admin/services/audit";
import { requireAdminApi } from "@/features/admin/services/admin";
import { supabaseServerAdminRequest } from "@/lib/supabase/admin-rest";
import {
  VIDEO_AUDIO_DEFAULT_CATEGORIES,
  isKnownQuranReciterCode,
  parseVideoAudioDefaults,
  videoAudioVoiceAllowedForCategory,
  type VideoAudioDefaultCategory,
  type VideoAudioDefaults,
} from "@/features/videos/services/video-audio-defaults";

export const dynamic = "force-dynamic";

/**
 * الصوت الافتراضي — the voice and reciter the automatic pipeline uses when a request
 * does not name its own.
 *
 * Stored in admin_settings beside the look defaults, because that is the row the
 * background-jobs runner reads at the start of a run. A request that names a voice
 * still wins, and the row is validated against the same policy the render applies, so
 * a saved default cannot make a render throw.
 */

const SETTING_KEY = "video_audio_defaults";

async function readDefaults(): Promise<VideoAudioDefaults | null> {
  const rows = await supabaseServerAdminRequest<Array<{ value: unknown }>>(
    `/rest/v1/admin_settings?key=eq.${SETTING_KEY}&select=value&limit=1`, { timeoutMs: 5_000, retries: 0 }
  ).catch(() => []);
  return parseVideoAudioDefaults(rows?.[0]?.value);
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

  let body: { category?: unknown; voiceProfile?: unknown; quranReciter?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "تعذر قراءة الطلب." }, { status: 400 });
  }

  const current = await readDefaults();
  const next: VideoAudioDefaults = {
    categories: { ...(current?.categories ?? {}) },
    quranReciter: current?.quranReciter ?? "rotate",
  };

  let saved: Record<string, unknown>;
  let previous: unknown;
  if (typeof body.category === "string" && body.category.trim()) {
    const category = body.category.trim() as VideoAudioDefaultCategory;
    if (!VIDEO_AUDIO_DEFAULT_CATEGORIES.includes(category)) {
      return NextResponse.json({ error: "نوع الفيديو غير صالح لهذا الإعداد." }, { status: 400 });
    }
    if (!videoAudioVoiceAllowedForCategory(category, body.voiceProfile)) {
      return NextResponse.json(
        { error: "هذا الصوت لا يصلح لهذا التصنيف؛ القائمة تعرض الأصوات المسموح بها فقط." },
        { status: 400 },
      );
    }
    const voiceProfile = String(body.voiceProfile);
    previous = next.categories[category] ?? null;
    next.categories[category] = { voiceProfile };
    saved = { category, voiceProfile };
  } else if (typeof body.quranReciter === "string") {
    const wanted = body.quranReciter.trim();
    if (wanted !== "rotate" && !isKnownQuranReciterCode(wanted)) {
      return NextResponse.json({ error: "القارئ المختار غير موجود في قائمة القراء الموثقين." }, { status: 400 });
    }
    previous = next.quranReciter;
    next.quranReciter = wanted;
    saved = { quranReciter: wanted };
  } else {
    return NextResponse.json({ error: "لا توجد قيم صالحة لحفظها كافتراضي." }, { status: 400 });
  }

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
    action: "admin.video_audio_defaults.saved",
    permission: "video.manage",
    resourceType: "admin_settings",
    resourceId: SETTING_KEY,
    metadata: { previous, next: saved },
  })
    .then(() => true)
    .catch(error => {
      console.error("[api/admin/video/audio-defaults] audit event failed after committed write:", error);
      return false;
    });

  return NextResponse.json(
    { ok: true, previous, current: saved, auditRecorded },
    { headers: { "Cache-Control": "no-store" } },
  );
}

/** Exported for the contract test: the key must match the one the runner reads. */
export const VIDEO_AUDIO_DEFAULTS_SETTING_KEY = SETTING_KEY;
