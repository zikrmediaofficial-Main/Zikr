import { generateSeriesEpisodeAction, publishStudioEpisodeAction } from "@/app/(ar)/admin/studio-actions";
import PublishEpisodeButton from "@/features/admin/video-studio/components/publish-episode-button";
import { readSeriesLibrary } from "@/features/studio/services/series-library-read";
import { readStudioEpisodePublishing } from "@/features/studio/services/studio-episode-publishing-read";
import { episodeLabel, planNextEpisode, type StudioEpisodeRow } from "@/features/studio/services/series-library";

/**
 * «المسلسلات» — the shelf, the one button that makes an episode, and the one that publishes it.
 *
 * The rule this panel exists to keep: it shows what a press will do before the press, and it refuses
 * in words when it will not. So every series card carries either the next episode it would film,
 * with the opening of its script, or the reason there is none; and every finished episode carries
 * either a publish button, or the state that explains why there is not one - already queued, no
 * film attached, not ready, or an account without the publishing permission. A disabled button with
 * no reason beside it is the thing the brief called worse than no button at all.
 *
 * The publish button places the episode on the publish queue. It does not publish: the row waits
 * for the publisher to claim it at the slot the schedule gives it, and the panel says that in the
 * same breath as the button so the press cannot be mistaken for an upload.
 */

const card = "rounded-2xl border border-brand-gold/15 bg-black/15 p-4";
const quiet = "text-xs leading-6 text-brand-cream/50";

const ARABIC_DIGITS = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];

function digits(value: number): string {
  return String(value)
    .split("")
    .map((character) => ARABIC_DIGITS[Number(character)] ?? character)
    .join("");
}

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

function episodeStatusLabel(status: string): string {
  switch (status) {
    case "scenario_ready": return "سيناريو جاهز";
    case "queued": return "في طابور التوليد";
    case "generating": return "بيتولّد";
    case "ready": return "جاهزة";
    case "published": return "منشورة";
    case "failed": return "فشلت";
    default: return status;
  }
}

function cairoMoment(iso: string | null): string | null {
  if (!iso) return null;
  try {
    return new Intl.DateTimeFormat("ar-EG", {
      timeZone: "Africa/Cairo",
      weekday: "long",
      day: "numeric",
      month: "long",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function durationLabel(seconds: number | null): string {
  if (!seconds) return "";
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return minutes > 0 ? `${digits(minutes)}:${String(rest).padStart(2, "0")}` : `${digits(rest)} ث`;
}

export default async function SeriesLibraryPanel({
  error,
  queued,
  published,
  canPublish,
}: {
  error?: string;
  queued?: string;
  published?: string;
  canPublish: boolean;
}) {
  const read = await readSeriesLibrary();
  const videoIds = read.ok
    ? read.library.episodes.map((episode) => episode.video_id).filter((id): id is string => typeof id === "string" && Boolean(id))
    : [];
  const publishing = read.ok ? await readStudioEpisodePublishing(videoIds) : null;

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
        <p className="max-w-4xl text-sm leading-7 text-brand-cream/55">
          وتحت كل مسلسل حلقاته: اللي خلص منها فيلمها معاه زرار «انشر الآن». الزرار بيحط الحلقة في
          طابور النشر بميعادها من جدول النشر — مش بينشر بنفسه. النشر بيحصل لما الطابور ياخدها.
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

      {published ? (
        <p className="rounded-xl border border-emerald-400/30 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-200">
          {published}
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
            const sortedEpisodes = [...ownEpisodes].sort(
              (left, right) => left.part_number - right.part_number || left.episode_number - right.episode_number,
            );
            const publishable = sortedEpisodes.filter((episode) =>
              episode.status === "ready" &&
              Boolean(episode.video_id) &&
              !(publishing?.ok ? publishing.value.placements[episode.id] : undefined),
            ).length;
            const inQueue = sortedEpisodes.filter((episode) =>
              publishing?.ok ? Boolean(publishing.value.placements[episode.id]) : false,
            ).length;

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

                {sortedEpisodes.length > 0 ? (
                  <details className="mt-3 rounded-xl border border-brand-gold/15 bg-black/20 p-3">
                    <summary className="cursor-pointer text-xs font-semibold text-brand-gold/90">
                      حلقات المسلسل ({digits(sortedEpisodes.length)}) — {digits(publishable)} جاهزة للنشر،{" "}
                      {digits(inQueue)} في طابور النشر
                    </summary>
                    <ul className="mt-3 space-y-2">
                      {sortedEpisodes.map((episode) => (
                        <EpisodeRow
                          key={episode.id}
                          episode={episode}
                          film={publishing?.ok && episode.video_id ? publishing.value.films[episode.video_id] : undefined}
                          placement={publishing?.ok ? publishing.value.placements[episode.id] : undefined}
                          publishingKnown={Boolean(publishing?.ok)}
                          canPublish={canPublish}
                        />
                      ))}
                    </ul>
                    {publishing && !publishing.ok ? (
                      <p className="mt-2 rounded-lg border border-amber-400/25 bg-amber-400/5 px-3 py-2 text-[11px] leading-5 text-amber-200/90">
                        {publishing.error}
                      </p>
                    ) : null}
                  </details>
                ) : null}
              </article>
            );
          })}
        </div>
      )}

      <p className={quiet}>
        الحلقة اللي بتتولد بتتحط في طابور التوليد بحالة «في الانتظار»، وبتتحول لـ«جاهزة» لما الفيلم يخلص.
        المكتبة بتقول الحقيقة دلوقتي، مش الوعد: المسودة مسودة، والمولّد مولّد، واللي في طابور النشر
        مكتوب عليها ميعادها.
      </p>
    </div>
  );
}

function EpisodeRow({
  episode,
  film,
  placement,
  publishingKnown,
  canPublish,
}: {
  episode: StudioEpisodeRow;
  film: { title: string; durationSeconds: number | null; published: boolean } | undefined;
  placement: { status: string; scheduledAt: string | null; errorMessage: string | null } | undefined;
  publishingKnown: boolean;
  canPublish: boolean;
}) {
  const label = episodeLabel(episode.part_number, episode.episode_number);
  const when = placement ? cairoMoment(placement.scheduledAt) : null;
  const ready = episode.status === "ready" && Boolean(episode.video_id);

  return (
    <li className="rounded-lg bg-black/25 px-3 py-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-brand-cream/85">{label}</span>
        <span className="text-[11px] text-brand-cream/45">{episodeStatusLabel(episode.status)}</span>
      </div>
      {film ? (
        <p className="mt-0.5 line-clamp-1 text-[11px] text-brand-cream/50">
          {film.title}
          {film.durationSeconds ? ` · ${durationLabel(film.durationSeconds)}` : ""}
          {film.published ? " · منشورة على الموقع" : ""}
        </p>
      ) : null}

      {placement ? (
        <p className="mt-1 rounded-lg border border-emerald-400/20 bg-emerald-400/5 px-2 py-1 text-[11px] leading-5 text-emerald-200/90">
          {placement.status === "queued"
            ? `في طابور النشر${when ? ` — ${when}` : ""}، ومش هتتنشر غير لما الطابور ياخدها.`
            : placement.status === "published"
              ? `اتنشرت${when ? ` — ${when}` : ""}.`
              : placement.status === "failed"
                ? `فشلت في النشر${placement.errorMessage ? `: ${placement.errorMessage}` : ""}.`
                : `في الطابور بحالة «${placement.status}»${when ? ` — ${when}` : ""}.`}
        </p>
      ) : !publishingKnown ? (
        <p className="mt-1 text-[11px] leading-5 text-amber-200/80">
          حالة النشر مش مقروءة دلوقتي، فالزرار مش هيظهر لحد ما القراءة ترجع.
        </p>
      ) : !ready ? (
        <p className="mt-1 text-[11px] leading-5 text-brand-cream/40">
          {episode.status !== "ready"
            ? "مفيش زرار نشر: الحلقة لسه ما وصلتش لـ«جاهزة»."
            : "مفيش زرار نشر: مفيش فيلم متصل بالحلقة."}
        </p>
      ) : !canPublish ? (
        <p className="mt-1 text-[11px] leading-5 text-brand-cream/40">
          مفيش زرار نشر: الحساب ده مش معاه صلاحية النشر الاجتماعي (social.publish).
        </p>
      ) : (
        <PublishEpisodeButton
          action={publishStudioEpisodeAction}
          episodeId={episode.id}
          label={label}
          slotHint="سيب خانة الميعاد فاضية وهتاخد أول ميعاد فاضي في جدول النشر — أو اكتب ميعاد بتوقيت القاهرة، ولو الميعاد ده محجوز الضغطة هتترفض ومش هيتحط في الطابور حاجة. مش هتتنشر دلوقتي على الحالين."
        />
      )}
    </li>
  );
}
