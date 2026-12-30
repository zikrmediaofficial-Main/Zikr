/**
 * The alerts the panel works out for itself, as opposed to the ones a person wrote down.
 *
 * The dashboard has printed «تنبيهات تشغيلية تلقائية» since the queue strip landed, and the
 * notifications page has shown nothing, because it reads the `notifications` table and nothing
 * writes queue state into that table - the only writer is the form on that page. Two screens, one
 * of them showing "state of now" and the other "what a person logged", and no page said which was
 * which.
 *
 * This is the rule in one place so both screens say the same thing about the same fact. A count
 * nobody read stays null and produces no alert; it does not produce a zero, and it does not produce
 * silence that reads as all-clear - the caller says the count was not read.
 */
export type OperationalAlert = {
  key: string;
  title: string;
  description: string;
  count: number;
  href: string;
};

export function buildOperationalAlerts(input: {
  /** null when the count was not read, or when the role cannot see the queue. */
  videoFailed: number | null;
  videoRequestsHref: string;
}): OperationalAlert[] {
  const alerts: OperationalAlert[] = [];
  if (typeof input.videoFailed === "number" && Number.isFinite(input.videoFailed) && input.videoFailed > 0) {
    alerts.push({
      key: "video",
      title: "فشل في طابور توليد الفيديو",
      description: "توجد طلبات فيديو فاشلة تحتاج إلى فحص السجل أو إعادة المحاولة.",
      count: input.videoFailed,
      href: input.videoRequestsHref,
    });
  }
  return alerts;
}
