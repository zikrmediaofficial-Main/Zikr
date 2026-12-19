import type { HadyEpisodeApprovalRecord } from "@/features/videos/shows/hady-approval-types";

/**
 * One episode's verification record, as a person reads it after the fact.
 *
 * The seed fires on Thursday with nobody watching, so the only moment a human can judge a هادي
 * episode is afterwards. The record already carries everything that judgement needs - what was
 * measured, what was not, and what was refused - but a record that sits in a json column and cannot
 * be seen attests to nothing. This is the page's half of it: the counts, the contradiction screen,
 * every segment the gate could not measure named with its verse, and the tafsir comparison that was
 * built and refused, with the control that refused it.
 *
 * It renders what is stored on the row. It does not re-run the gate: the renderer already did that
 * when the film was made, and a page that measured something different from what approved the film
 * would be a second opinion dressed as the record.
 */
export function HadyApprovalRecordCard({ record }: { record: HadyEpisodeApprovalRecord }) {
  const { measured } = record;
  const approver =
    record.approvedBy.kind === "human"
      ? `بمراجعة بشرية: ${record.approvedBy.reviewer}`
      : `بوّابة الفحص ${record.approvedBy.gate} v${record.approvedBy.version}`;

  return (
    <section className="space-y-3">
      <h2 className="text-lg font-bold text-brand-cream/85">سجل فحص هادي — الأسبوع {record.week}</h2>
      <div className="rounded-2xl border border-emerald-400/25 bg-emerald-400/5 p-5">
        <p className="text-sm font-bold text-emerald-200">معتمدة، وهذا ما فُحص فيها وما لم يُفحص</p>
        <p className="mt-2 text-sm leading-7 text-brand-cream/80">{measured.summary}</p>
        <p className="mt-3 rounded-xl bg-amber-300/5 p-3 text-[12px] leading-7 text-amber-100/80">{measured.limits}</p>
        <p className="mt-2 text-[11px] text-brand-cream/50">
          {approver} — {record.reviewedAt}
        </p>
        <p className="mt-1 break-all text-[11px] text-ink-faint" dir="ltr">
          {record.shown.scriptSha256}
        </p>

        <dl className="mt-4 grid grid-cols-2 gap-2 text-[11px] text-brand-cream/70 sm:grid-cols-3">
          <div className="rounded-xl bg-black/20 p-3">
            <dt className="text-ink-faint">مقتبس حرفيًا</dt>
            <dd className="mt-1 text-sm text-brand-cream/85">
              {measured.counts.quotedStretches} مقطع — {measured.counts.quotedWords} كلمة
            </dd>
          </div>
          <div className="rounded-xl bg-black/20 p-3">
            <dt className="text-ink-faint">حكاية مسندة إلى كلمات آيتها</dt>
            <dd className="mt-1 text-sm text-brand-cream/85">{measured.counts.retellingAnchored}</dd>
          </div>
          <div className="rounded-xl bg-black/20 p-3">
            <dt className="text-ink-faint">إعادة حكي لا تصل إليها المقارنة</dt>
            <dd className="mt-1 text-sm text-brand-cream/85">{measured.counts.retellingUnanchored}</dd>
          </div>
          <div className="rounded-xl bg-black/20 p-3">
            <dt className="text-ink-faint">صوت البرنامج</dt>
            <dd className="mt-1 text-sm text-brand-cream/85">{measured.counts.craft}</dd>
          </div>
          <div className="rounded-xl bg-black/20 p-3">
            <dt className="text-ink-faint">جمل قرأها فحص التناقض</dt>
            <dd className="mt-1 text-sm text-brand-cream/85">
              {measured.screen.clausesRead} — أُشير إلى {measured.screen.flagged.length}
            </dd>
          </div>
          <div className="rounded-xl bg-black/20 p-3">
            <dt className="text-ink-faint">المصدر</dt>
            <dd className="mt-1 text-sm text-brand-cream/85" dir="ltr">
              {record.shown.sourceId}
            </dd>
          </div>
        </dl>

        {measured.notMeasured.length > 0 ? (
          <div className="mt-4 space-y-2">
            <p className="text-[11px] font-bold text-amber-200/80">أجزاء لم تُفحص، مسمّاة بآيتها:</p>
            <ul className="space-y-1 text-[11px] leading-6 text-brand-cream/60">
              {measured.notMeasured.map((entry) => (
                <li key={entry.id}>
                  <bdi className="text-brand-cream/80">{entry.id}</bdi> — <bdi dir="ltr">{entry.reference}</bdi>: {entry.why}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <p className="mt-4 text-[11px] leading-6 text-brand-cream/45">
          التفسير الميسر غير موصول عمدًا: {measured.tafsir.why}.
        </p>
      </div>
    </section>
  );
}
