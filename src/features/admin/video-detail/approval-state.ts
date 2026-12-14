import {
  REQUIRED_VIDEO_APPROVAL_CHECKS,
  type VideoApprovalCheck,
} from "../../videos/services/video-publish-approval";

/**
 * Whether the file this row points at has been reviewed, said as one of five answers rather than a badge.
 *
 * The page used to say, in green, that nothing in the row prevents publishing - while reading only the
 * source-review rule and never the approval at all. That is a verdict the screen did not compute. After an
 * admin retry the row waits for a review, and the screen has to say so.
 */
export type ApprovalState =
  | { state: "reviewed"; reviewedAt: string | null; reviewerKind: "automated" | "human" }
  | { state: "waiting"; reasonAr: string }
  | { state: "refused"; reasonAr: string; missingChecksAr: string[] }
  | { state: "not_recorded"; reasonAr: string }
  | { state: "unknown"; reasonAr: string };

const CHECK_LABELS_AR: Record<VideoApprovalCheck, string> = {
  sourceVerified: "مراجعة المصدر",
  audioReviewed: "مراجعة الصوت",
  visualsReviewed: "مراجعة الصورة",
  captionsReviewed: "مراجعة الترجمة",
  rightsReviewed: "مراجعة الحقوق",
};

const REQUEST_STATUS_AR: Record<string, string> = {
  pending: "بالانتظار",
  processing: "قيد التوليد",
  retry_wait: "بانتظار إعادة المحاولة",
  failed: "فشل التوليد",
  completed: "مكتمل",
  cancelled: "ملغى",
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

/**
 * Read the approval of the file a generation request points at.
 *
 * Every branch names what it observed. "No request", "the request has not finished", "the review is gone"
 * and "the review is complete" are four different answers, and a row that has not been reviewed is never
 * reported as clear.
 */
export function describeApprovalState(input: {
  readError: string | null;
  request: { status: string | null; video_url: string | null; content: unknown } | null;
}): ApprovalState {
  if (input.readError) {
    return { state: "unknown", reasonAr: `تعذر قراءة مراجعة الفيديو: ${input.readError}` };
  }
  const request = input.request;
  if (!request) {
    return {
      state: "not_recorded",
      reasonAr: "لا يوجد طلب توليد مرتبط بهذا الفيديو، فلا سجل مراجعة يخص ملفه.",
    };
  }
  const status = typeof request.status === "string" ? request.status.trim() : "";
  if (status !== "completed") {
    const label = REQUEST_STATUS_AR[status] ?? (status || "غير معروفة");
    return {
      state: "waiting",
      reasonAr: `لم يكتمل توليد هذا الفيديو بعد (الحالة: ${label})، فلا ملف مُراجع حتى الآن.`,
    };
  }
  const master = typeof request.video_url === "string" ? request.video_url.trim() : "";
  if (!master) {
    return { state: "waiting", reasonAr: "اكتمل الطلب دون ملف فيديو مسجّل، فلا شيء جاهز للمراجعة." };
  }
  const content = asRecord(request.content);
  if (!content) {
    return { state: "not_recorded", reasonAr: "بيانات هذا الطلب فارغة، فلا سجل مراجعة يخص ملفه." };
  }
  const review = asRecord(content.qualityReview);
  const approvalStatus = typeof content.approvalStatus === "string" ? content.approvalStatus.trim() : "";
  const missingChecksAr = REQUIRED_VIDEO_APPROVAL_CHECKS
    .filter((key) => review?.[key] !== true)
    .map((key) => CHECK_LABELS_AR[key]);

  if (approvalStatus === "approved") {
    if (missingChecksAr.length > 0) {
      // The status says approved and the checklist does not. The checklist is the evidence, so the page
      // refuses rather than repeating the status.
      return {
        state: "refused",
        reasonAr: "سُجّل هذا الملف كمقبول، لكن سجل المراجعة لا يحمل الفحوص الخمسة كاملة، فالنشر ممنوع.",
        missingChecksAr,
      };
    }
    return {
      state: "reviewed",
      reviewedAt: typeof review?.reviewedAt === "string" ? review.reviewedAt : null,
      reviewerKind: review?.mode === "human" ? "human" : "automated",
    };
  }
  if (approvalStatus === "qa_failed") {
    return {
      state: "refused",
      reasonAr: "رفضت المراجعة هذا الملف، فهو غير صالح للنشر كما هو.",
      missingChecksAr,
    };
  }
  if (approvalStatus === "awaiting_human_review") {
    return { state: "waiting", reasonAr: "الملف الحالي لم يراجعه أحد بعد؛ الطلب في انتظار توليد أو مراجعة جديدة." };
  }
  if (approvalStatus === "invalidated") {
    return {
      state: "waiting",
      reasonAr:
        typeof content.approvalInvalidatedReason === "string" && content.approvalInvalidatedReason.trim()
          ? content.approvalInvalidatedReason.trim()
          : "استُبدل ملف الفيديو بعد المراجعة، فالمراجعة السابقة لا تصف الملف الحالي.",
    };
  }
  if (!review && !approvalStatus) {
    return { state: "not_recorded", reasonAr: "لا سجل مراجعة لهذا الملف؛ لم يُسجَّل أن أحدًا راجعه." };
  }
  return { state: "waiting", reasonAr: "لا مراجعة مكتملة لهذا الملف بعد." };
}
