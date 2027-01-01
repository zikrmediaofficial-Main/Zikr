/**
 * Which render rejections are content gaps rather than transient failures.
 *
 * The worker retries a rejected request up to its attempt limit and then records
 * «failed». That is right for a render that timed out or a provider that returned a
 * 500: the next attempt may work. It is wrong for a rejection that is a property of
 * the row itself.
 *
 * On 18 December a story request with no published source was attempted three times
 * over two hours and landed as «فاشل» with "Template generation failed" on the panel
 * and the real reason buried in error_details. A missing source cannot appear on the
 * third attempt. Retrying it cost three renders, and the panel then said "system
 * fault" about a content gap, which is the difference between a thing someone can act
 * on and a thing they retry.
 *
 * So a rejection that names a source gap is terminal, and it gets its own state -
 * `needs_source` - because "needs a source" and "failed" are different sentences to
 * the person reading them.
 */
export type RejectionVerdict = {
  /** True when retrying cannot change the answer. */
  terminal: boolean;
  /**
   * The state to record when the verdict has one of its own.
   *
   * `needs_source` is a content gap a person can close. `failed` is a verdict that says the row itself
   * cannot pass - a dhikr that does not fit the media gate's window at any count its own text states is
   * the case that added it: nothing about the pipeline is wrong and no retry measures a different
   * length, so the row stops on the attempt that produced it instead of spending three.
   */
  status: "needs_source" | "failed" | null;
  /** What the panel should say, in the admin's words. Null when the verdict adds nothing. */
  summary: string | null;
};

/** The worker's own two ways of saying "this row has no usable source". */
const SOURCE_GAP_PATTERNS = [
  /a selected, published source is required/i,
  /source is missing, unpublished, unreferenced, or has no recorded grade/i,
  // Every "video rejected" the worker raises is a verdict on the row's own content: the source did
  // not resolve, the narration does not match it, the body is a brief rather than the text. Retrying
  // produces the same rejection, so parking one in retry_wait reports work in progress while a
  // content gap sits there - and on 2026-12-19 that is exactly what happened: a quran span was
  // refused at 03:22Z, sat in retry_wait past its 08:00 slot, and no failure count moved.
  /\b(quran|hadith|adhkar|dua|story) video rejected:/i,
  /narration does not exactly match the current published source text/i,
];

/**
 * A film the media release would not take.
 *
 * Nothing is stored on another host in its place, so this is the whole reason a row has no film. A missing
 * token or a refusal by GitHub does not fix itself between attempts, so it is terminal with the sentence on
 * the row; a 5xx or a network error may, and it retries.
 */
const MEDIA_RELEASE_FAILURE = /the media release did not take the film|media release upload failed|no GH_TOKEN or GITHUB_TOKEN for the media release/i;
const MEDIA_RELEASE_TERMINAL = /no GH_TOKEN|GITHUB_TOKEN|HTTP 40[13]\b|HTTP 422/i;

export function classifyRequestRejection(
  message: string,
  input?: { title?: string | null },
): RejectionVerdict {
  const text = String(message ?? "");
  if (MEDIA_RELEASE_FAILURE.test(text)) {
    const terminal = MEDIA_RELEASE_TERMINAL.test(text);
    return {
      terminal,
      status: terminal ? "failed" : null,
      summary: terminal
        ? `تعذّر رفع الفيلم إلى مستودع الوسائط، ولم يُرفع إلى مستودع آخر بدلًا منه: ${text.slice(0, 200)}`
        : `تعذّر رفع الفيلم إلى مستودع الوسائط هذه المرة، ولم يُرفع إلى كلاوديناري بدلًا منه: ${text.slice(0, 200)}`,
    };
  }
  if (!SOURCE_GAP_PATTERNS.some((pattern) => pattern.test(text))) {
    return { terminal: false, status: null, summary: null };
  }
  const title = String(input?.title ?? "").trim();
  return {
    terminal: true,
    status: "needs_source",
    summary: title
      ? `طلب «${title}» بحاجة إلى مصدر منشور: لم يُحدَّد له مصدر منشور، فلا يمكن توليده. اختر النص من مكتبة المصادر ثم أعد الإرسال.`
      : "الطلب بحاجة إلى مصدر منشور: لم يُحدَّد له مصدر، فلا يمكن توليده. اختر النص من مكتبة المصادر ثم أعد الإرسال.",
  };
}
