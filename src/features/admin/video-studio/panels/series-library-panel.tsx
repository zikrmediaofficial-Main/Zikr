import { generateSeriesEpisodeAction } from "@/app/(ar)/admin/studio-actions";
import { readSeriesLibrary } from "@/features/studio/services/series-library-read";
import { episodeLabel, planNextEpisode } from "@/features/studio/services/series-library";

/**
 * «المسلسلات» — the shelf, and the one button that makes an episode.
 *
 * The rule this panel exists to keep: it shows what the press will generate before the press, and it
 * refuses in words when it will not. So every series card carries either the next episode it would
 * film, with the opening of its script, or the reason there is none. A disabled button with no reason
 * beside it is the thing the brief called worse than no button at all.
 *
 * The refusal is computed by planNextEpisode, the same function the action runs after a fresh read,
 * so the sentence on screen and the sentence a stale press would get are the same sentence.
 */

const card = "rounded-2xl border border-brand-gold/15 bg-black/15 p-4";
const quiet = "text-xs leading-6 text-brand-cream/50";

function formatLabel(format: string | null): string {
  switch (format) {
    case "story": return "قصة";
    case "programme": return "برنامج";
    case "documentary": return "وثائقي";
    case "clip": return "مقطع";
    case "film": return "فيلم";
    default: return format || "غير محدد";
  }
}

export default async function SeriesLibraryPanel({
  error,
  queued,
}: {
  error?: string;
  queued?: string;
}) {
  const read = await readSeriesLibrary();

  return (
    <div className="space-y-5 text-right" dir="rtl">
      <header className="space-y-2">
        <p className="text-xs tracking-[0.2em] text-ink-faint">SERIES LIBRARY</p>
        <h2 className="text-2xl font-bold text-brand-gold">المسلسلات وحلقاتها</h2>
        <p className="max-w-4xl text-sm leading-7 text-brand-cream/55">
          كل مسلسل هنا له سيناريو مكتوب في المكتبة، والحلقة الأولى متسجلة بجزئها ورقمها وشخصياتها.
          الزرار بيولّد الحلقة الجاية اللي سيناريوها معتمد — وبيقف ويقول السبب لو مفيش سيناريو معتمد
          أو لو الشخصيات مش كاملة. مفيش زرار بيعمل حاجة في السر.
        </p>
      </header>

      {error ? (
        <p className="rounded-xl border border-red-400/30 bg-red-400/10 px-4 py-3 text-sm text-red-200">
          {error}
        </p>
      ) : null}

      {queued ? (
        <p className="rounded-xl border border-emerald-400/30 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-200">
          اتحطت في الطابور: {queued}. هتلاقيها في طابور التوليد بحالتها، ومش هتتحسب جاهزة غير لما الفيلم يخلص.
        </p>
      ) : null}

      {!read.ok ? (
        <p className="rounded-xl border border-brand-gold/25 bg-brand-gold/5 px-4 py-3 text-sm text-brand-gold/90">
          {read.error}
        </p>
      ) : read.library.series.length === 0 ? (
        <section className={card}>
          <h3 className="text-base font-bold text-brand-cream/90">المكتبة فاضية</h3>
          <p className="mt-2 text-sm leading-7 text-brand-cream/60">
            الجداول موجودة من ٢٠ ديسمبر، ومفيش فيها مسلسل واحد. السيناريوهات مكتوبة في المستودع تحت
            <span className="mx-1 font-mono text-brand-gold/90">content/studio/series/</span>
            وبتتحط في المكتبة بأمر واحد:
          </p>
          <pre className="mt-3 overflow-x-auto rounded-lg bg-black/40 p-3 text-left text-xs text-brand-cream/70" dir="ltr">
{`node scripts/studio/seed-series-library.mjs          # يقول هيعمل إيه
node scripts/studio/seed-series-library.mjs --apply  # يكتب`}
          </pre>
        </section>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {read.library.series.map((series) => {
            const plan = planNextEpisode({
              series,
              scenarios: read.library.scenarios,
              episodes: read.library.episodes,
              readiness: read.library.readiness,
            });
            const ownScenarios = read.library.scenarios.filter((row) => row.series_id === series.id);
            const approved = ownScenarios.filter((row) => row.status === "approved").length;
            const ownEpisodes = read.library.episodes.filter((row) => row.series_id === series.id);
            const linked = Array.isArray(series.character_ids) ? series.character_ids.length : 0;

            return (
              <article key={series.id} className={card}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-bold text-brand-cream">{series.name_ar}</h3>
                    <p className="mt-1 text-xs text-brand-cream/45">
                      {formatLabel(series.format)} · {series.type_slug}
                      {series.episodes_planned ? ` · مخطط ${series.episodes_planned} حلقة` : ""}
                    </p>
                  </div>
                  <span className="rounded-full border border-brand-gold/25 px-2 py-0.5 text-[11px] text-brand-gold/80">
                    {series.status === "active" ? "شغال" : series.status === "paused" ? "موقوف" : "خلص"}
                  </span>
                </div>

                <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg bg-black/25 py-2">
                    <dt className="text-[11px] text-ink-faint">سيناريوهات</dt>
                    <dd className="text-sm font-bold text-brand-cream/85">{ownScenarios.length}</dd>
                  </div>
                  <div className="rounded-lg bg-black/25 py-2">
                    <dt className="text-[11px] text-ink-faint">معتمدة</dt>
                    <dd className="text-sm font-bold text-brand-cream/85">{approved}</dd>
                  </div>
                  <div className="rounded-lg bg-black/25 py-2">
                    <dt className="text-[11px] text-ink-faint">حلقات</dt>
                    <dd className="text-sm font-bold text-brand-cream/85">{ownEpisodes.length}</dd>
                  </div>
                </dl>

                <p className={`mt-2 ${quiet}`}>
                  {linked > 0
                    ? `${linked} شخصية مرتبطة بالمسلسل`
                    : series.metadata?.castDesign === "none"
                      ? "بدون شخصيات — بالتصميم: ناس مصوَّرين، مش طاقم مرسوم"
                      : "مفيش شخصيات مرتبطة — وده مش إعلان إنه من غيرها"}
                </p>

                {plan.ok ? (
                  <>
                    <p className="mt-3 text-xs font-semibold text-emerald-200">
                      الجاية: {episodeLabel(plan.partNumber, plan.episodeNumber)} — «{plan.scenario.title}»
                    </p>
                    {plan.preview ? (
                      <p className="mt-1 line-clamp-4 text-xs leading-6 text-brand-cream/50">{plan.preview}</p>
                    ) : null}
                    <form action={generateSeriesEpisodeAction} className="mt-3">
                      <input type="hidden" name="seriesId" value={series.id} />
                      <button
                        type="submit"
                        className="w-full rounded-xl border border-brand-gold/30 bg-brand-gold/10 px-4 py-2 text-sm font-semibold text-brand-gold transition hover:bg-brand-gold/20"
                      >
                        توليد {episodeLabel(plan.partNumber, plan.episodeNumber)}
                      </button>
                    </form>
                  </>
                ) : (
                  <p className="mt-3 rounded-lg border border-amber-400/25 bg-amber-400/5 px-3 py-2 text-xs leading-6 text-amber-200/90">
                    مش هيتولد: {plan.reason}
                  </p>
                )}
              </article>
            );
          })}
        </div>
      )}

      <p className={quiet}>
        الحلقة اللي بتتولد بتتحط في طابور التوليد بحالة «في الانتظار»، وبتتحول لـ«جاهزة» لما الفيلم يخلص.
        المكتبة بتقول الحقيقة دلوقتي، مش الوعد: المسودة مسودة، والمولّد مولّد.
      </p>
    </div>
  );
}
