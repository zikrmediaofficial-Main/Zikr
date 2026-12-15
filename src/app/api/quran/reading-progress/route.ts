// resource-gate: cost requests=1 bytes=400
// A page view spends one GET, and the body is a single reading-progress object.
import { NextResponse } from "next/server";
import {
  clearCurrentReadingProgress,
  getCurrentLastReadPosition,
  saveCurrentReadingProgress,
} from "@/features/quran/services/reading-progress";

/**
 * Reading progress for the signed-in visitor, as a route rather than a Server Action.
 *
 * The Quran catalogue pages are prerendered and timeless, and a page carrying a Server Action
 * cannot be published as a static file: the asset layer answers the POST with 405 before the
 * Worker runs, so every action bound to that page dies. That is why /mushaf and /quran were the
 * only two content pages the deploy refused to publish while their own detail pages had been
 * files for weeks. Moving the two client components onto this route takes the 'use server'
 * module out of those pages' import graph, which is what the guard reads.
 *
 * Per-visitor data, so nothing here is cacheable and nothing here is shared.
 */

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" } as const;

function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: NO_STORE });
}

export async function GET() {
  try {
    return json(await getCurrentLastReadPosition());
  } catch (error) {
    console.error("[api/quran/reading-progress] read failed:", error);
    return json({ error: "تعذّر قراءة موضع القراءة" }, 500);
  }
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ success: false, error: "طلب غير صالح" }, 400);
  }

  const payload = (body ?? {}) as {
    surahId?: unknown;
    ayahNumber?: unknown;
    surahName?: unknown;
  };
  const surahId = Number(payload.surahId);
  const ayahNumber = Number(payload.ayahNumber);

  if (!Number.isInteger(surahId) || !Number.isInteger(ayahNumber)) {
    return json({ success: false, error: "موضع غير صالح" }, 400);
  }

  const surahName =
    typeof payload.surahName === "string" && payload.surahName.trim()
      ? payload.surahName
      : undefined;

  try {
    const result = await saveCurrentReadingProgress(surahId, ayahNumber, surahName);
    // The reader's client distinguishes "sign in first" from a real failure by this message,
    // so the service's own words are passed through unchanged.
    return json(result, result.success ? 200 : 401);
  } catch (error) {
    console.error("[api/quran/reading-progress] save failed:", error);
    return json({ success: false, error: "تعذّر حفظ موضع القراءة" }, 500);
  }
}

export async function DELETE(request: Request) {
  const surahId = Number(new URL(request.url).searchParams.get("surahId"));
  if (!Number.isInteger(surahId) || surahId < 1 || surahId > 114) {
    return json({ success: false, error: "سورة غير صالحة" }, 400);
  }

  try {
    const result = await clearCurrentReadingProgress(surahId);
    return json(result, result.success ? 200 : 401);
  } catch (error) {
    console.error("[api/quran/reading-progress] clear failed:", error);
    return json({ success: false, error: "تعذّر حذف العلامة" }, 500);
  }
}
