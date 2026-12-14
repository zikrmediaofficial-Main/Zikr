/**
 * What state a publish slot is in, from the rows that were made for it.
 *
 * This is the most valuable line on the control centre, and the reason it is a function with tests
 * rather than a ternary in a page: tonight a slot went past with a row that was due, held for a font
 * problem, half-released, and pointing at a video that returned 404 - and every one of those facts lived
 * somewhere else. A slot that says MISSING ten minutes before it is due is worth more than any count.
 *
 * Three states, and one of them is deliberately strict:
 * - READY needs a completed row with a non-empty video_url. A completed row with no URL is MISSING, not
 *   READY, because that is precisely the row that published a dead link.
 * - GENERATING means rows exist and none of them is ready yet: pending, processing, or waiting for an
 *   automatic retry.
 * - MISSING covers no rows at all, and rows that all failed or cannot produce a playable video.
 */

export type SlotRow = {
  status: string | null;
  videoUrl: string | null;
  /** Plain-Arabic reason when the row failed, when one is recorded. */
  failureReasonAr?: string | null;
};

export type SlotState = {
  state: "READY" | "GENERATING" | "MISSING";
  /** Arabic label for the screen. */
  labelAr: string;
  /** Why, in one sentence, when the state is not READY. Empty for READY. */
  reasonAr: string;
  ready: number;
  generating: number;
  failed: number;
};

const GENERATING_STATUSES = new Set(["pending", "processing", "retry_wait", "queued"]);

export type SlotSkip = { reasonAr: string; branch: string; createdAt?: string };

export function slotState(rows: readonly SlotRow[], skip?: SlotSkip | null): SlotState {
  const ready = rows.filter((row) => row.status === "completed" && typeof row.videoUrl === "string" && row.videoUrl.trim().length > 0).length;
  const generating = rows.filter((row) => GENERATING_STATUSES.has(String(row.status ?? ""))).length;
  const failedRows = rows.filter((row) => row.status === "failed");
  const completedWithoutVideo = rows.filter(
    (row) => row.status === "completed" && !(typeof row.videoUrl === "string" && row.videoUrl.trim().length > 0),
  );

  if (ready > 0) {
    return { state: "READY", labelAr: "جاهز", reasonAr: "", ready, generating, failed: failedRows.length };
  }
  if (generating > 0) {
    return {
      state: "GENERATING",
      labelAr: "قيد التوليد",
      reasonAr: `${generating} ${generating === 1 ? "صف" : "صفوف"} في الطابور ولم يكتمل شيء بعد.`,
      ready,
      generating,
      failed: failedRows.length,
    };
  }
  if (completedWithoutVideo.length > 0) {
    return {
      state: "MISSING",
      labelAr: "ناقص",
      reasonAr: "اكتمل التوليد لكن لا يوجد ملف فيديو صالح: هذا هو الصف الذي ينشر رابطًا ميتًا.",
      ready,
      generating,
      failed: failedRows.length,
    };
  }
  if (failedRows.length > 0) {
    const reason = failedRows.find((row) => row.failureReasonAr && row.failureReasonAr.trim().length > 0)?.failureReasonAr;
    return {
      state: "MISSING",
      labelAr: "ناقص",
      reasonAr: reason ? `فشل التوليد: ${reason}` : `فشل التوليد في ${failedRows.length} صف بلا سبب مسجّل.`,
      ready,
      generating,
      failed: failedRows.length,
    };
  }
  // No rows at all. Two very different causes look identical on a screen that only counts: the branch had
  // nothing usable to generate from, or nothing ever started it. The skip record is the difference.
  return {
    state: "MISSING",
    labelAr: "ناقص",
    reasonAr: skip
      ? `${skip.reasonAr} (الفرع: ${skip.branch})`
      : "لا يوجد أي صف معدّ لهذا الموعد، ولا سجل يقول إن الفرع تخطّاه: تحقق من المجدول.",
    ready,
    generating,
    failed: 0,
  };
}
