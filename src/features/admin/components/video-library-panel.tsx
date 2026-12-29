// لوحة مكتبة الفيديو: كانت صفحة مستقلة على /admin/video/library، وهي الآن التبويب الأول
// داخل الصفحة نفسها بعد ضم مكتبة المقاطع والمحتوى الموثق إليها. المحتوى والقراءات كما هي.
//
// Three reads at most per view: the generated-scene shelf, the newest few requests for the last
// capture outcome, and the programme rows. The campaigns are the manifest on disk, so they cost
// nothing. Each section reports its own failure rather than taking the page down with it.
//
// The bytes were 20000 until 2026-12-17, a number nobody had compared to the page: the served HTML
// measured 171,287 bytes at 1280 on build d050dfa8, and the programme read pulled up to 300 rows of
// the whole `content` column - about 7.5KB a row, two megabytes a view - to render a list. The read
// now asks for the six fields the shelf uses, and the declaration says what the page actually sends.
// A cost line nothing compares to reality reads like diligence and is not.


import { LocaleLink as Link } from "@/components/layout/locale-link";
import { requireAdminPermission } from "@/features/admin/services/admin";
import { videoAreaAccess } from "@/features/admin/video-control/video-area-access";
import { ReadOnlyNote } from "@/features/admin/video-control/read-only-note";
import { HADY_EPISODE_REVIEWS, HADY_EPISODES } from "@/features/videos/data/hady-episodes";
import { loadVideoLibrary, type Section } from "@/features/admin/video-library/library";
import { masterLabelAr } from "@/features/admin/video-library/master-state";
import { UseAsClipButton } from "@/features/admin/video-library/use-as-clip-button";
import { RenderPromoButton } from "@/features/admin/video-library/render-promo-button";
import { NextLaylEpisodeButton } from "@/features/admin/video-library/next-layl-episode-button";
import { NextKidsEpisodeButton } from "@/features/admin/video-library/next-kids-episode-button";



/**
 * The library, in three homes.
 *
 * Campaigns, generated backgrounds and programme episodes are three different things that used to
 * have no home at all: the films lived on a branch, the scenes sat in the clip table behind the same
 * endpoint as hand-registered clips, and the episodes were a flat queue with the programme buried in
 * a json column. This page is the map. It reads; it does not yet publish from here.
 */

/**
 * What state a campaign film is actually in.
 *
 * «مش مرفوع» and «مرفوع بس السجل مش مكتوب» are different failures with different fixes, and one label
 * for both is how a page comes to look broken on the day the files are demonstrably on Cloudinary.
 * The state is read from what exists - the delivery URL and the request row - not from a status word.
 */
function campaignState(film: { status: string; videoUrl: string | null; requestId: string | null }): {
  label: string;
  tone: string;
} {
  if (film.videoUrl && film.requestId) return { label: "جاهز للنشر", tone: "border-emerald-400/30 text-emerald-200" };
  if (film.videoUrl) return { label: "الملف مرفوع — سجل الطلب غير مكتوب", tone: "border-amber-300/30 text-amber-200" };
  if (film.status === "upload-failed") return { label: "فشل الرفع", tone: "border-red-400/30 text-red-200" };
  return { label: "لم يُرفع بعد", tone: "border-brand-gold/25 text-brand-cream/60" };
}

function Unavailable({ section }: { section: Extract<Section<unknown>, { state: "empty" | "unreadable" }> }) {
  const empty = section.state === "empty";
  return (
    <div className={`rounded-2xl border p-5 ${empty ? "border-brand-gold/15 bg-black/15" : "border-red-400/25 bg-red-400/5"}`}>
      {empty ? null : <p className="text-sm font-bold text-red-200">تعذّرت القراءة</p>}
      <p className={`${empty ? "" : "mt-2 "}text-sm leading-7 text-brand-cream/60`}>
        {empty ? (section as { noteAr: string }).noteAr : (section as { reasonAr: string }).reasonAr}
      </p>
      {empty ? null : <p className="mt-2 text-[11px] text-red-200/70">هذه الحالة غير معروفة، وليست صفرًا.</p>}
    </div>
  );
}

function CaptureNote({ capture }: { capture: { outcome: string; provider: string; reason: string; at: string } | null }) {
  if (!capture) {
    return (
      <p className="text-[11px] leading-6 text-brand-cream/45">
        لا يوجد سجل لمحاولة حفظ مشهد بعد. أول رندر مكتمل سيكتب هنا أي نوع من الفراغ هذا.
      </p>
    );
  }
  if (capture.outcome === "stored") {
    return <p className="text-[11px] leading-6 text-emerald-200/80">آخر رندر حفظ مشهده في المكتبة.</p>;
  }
  if (capture.outcome === "failed") {
    return (
      <p className="text-[11px] leading-6 text-red-200/80">
        آخر محاولة حفظ فشلت: {capture.reason || "بلا سبب مسجّل"}
      </p>
    );
  }
  return (
    <p className="text-[11px] leading-6 text-brand-cream/55">
      آخر رندر لم يحفظ مشهدًا — {capture.provider ? `${capture.provider}: ` : ""}
      {capture.reason || "لم ينتج المزوّد مشهدًا يُحفظ."}
    </p>
  );
}

export async function VideoLibraryPanel() {
  const admin = await requireAdminPermission("video.read");
  const access = videoAreaAccess(admin.role);
  const library = await loadVideoLibrary();

  const campaignCount = library.campaigns.state === "ok" ? library.campaigns.value.length : 0;
  const readyCampaigns =
    library.campaigns.state === "ok"
      ? library.campaigns.value.filter((film) => film.videoUrl && film.requestId).length
      : 0;
  const sceneCount = library.scenes.state === "ok" ? library.scenes.value.length : 0;
  const programmeTotal =
    library.programmes.state === "ok"
      ? library.programmes.value.reduce((sum, shelf) => sum + shelf.total, 0)
      : 0;

  return (
    <section className="space-y-10 text-right" dir="rtl">
      <header className="space-y-2">
        <Link href="/admin/video" className="text-xs text-brand-gold/60 hover:text-brand-gold">← العودة إلى مصنع الفيديو</Link>
        <p className="mt-4 text-xs tracking-[0.2em] text-ink-faint">VIDEO LIBRARY</p>
        <h2 className="text-2xl font-bold text-brand-gold">مكتبة الفيديو</h2>
        <p className="max-w-3xl text-sm leading-7 text-brand-cream/55">
          ثلاثة أشياء، ثلاثة أماكن: أفلام الحملات، والخلفيات المولدة المحفوظة، وحلقات البرامج — كل برنامج
          في مكانه. كل قسم يقول حالته: ما فيه، أو لماذا هو فارغ.
        </p>
        <div className="flex flex-wrap gap-3 pt-2 text-xs text-ink-faint">
          <span>الحملات: {campaignCount} ({readyCampaigns} جاهز)</span>
          <span>·</span>
          <span>الخلفيات المولدة: {sceneCount}</span>
          <span>·</span>
          <span>حلقات البرامج: {programmeTotal}</span>
        </div>
      </header>

      {!access.canManage ? <ReadOnlyNote>للعرض فقط — استخدام مقطع أو توليد حلقة تالية يحتاج صلاحية إدارة الفيديو.</ReadOnlyNote> : null}

      <section className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-bold text-brand-cream/85">الحملات</h2>
          <Link href="/admin/video/studio?panel=promos" className="text-xs text-brand-gold/70 hover:text-brand-gold">
            توليد حملة جديدة ←
          </Link>
        </div>
        {library.campaigns.state === "ok" ? (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {library.campaigns.value.map((film) => (
              <article key={film.slug} className="surface-light rounded-2xl border border-brand-gold/10 bg-black/15 p-4">
                <div className="flex items-start justify-between gap-3">
                  <h3 className="font-bold text-brand-cream">{film.titleAr}</h3>
                  <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] ${campaignState(film).tone}`}>
                    {campaignState(film).label}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-ink-faint" dir="ltr">
                  {film.section} · {film.durationSeconds}s
                </p>
                <div className="mt-2 flex flex-wrap gap-3 text-[11px]">
                  {film.videoUrl ? (
                    <a href={film.videoUrl} target="_blank" rel="noopener noreferrer" className="text-brand-gold hover:underline">
                      الفيلم
                    </a>
                  ) : (
                    <span className="text-brand-cream/35">لا ملف بعد — لم يُرفع إلى Cloudinary</span>
                  )}
                  {film.silentUrl ? (
                    <a href={film.silentUrl} target="_blank" rel="noopener noreferrer" className="text-brand-cream/55 hover:text-brand-gold">
                      النسخة الصامتة
                    </a>
                  ) : null}
                  {access.canManage && <UseAsClipButton
                    title={film.titleAr}
                    publicId={film.publicId}
                    silentUrl={film.silentUrl}
                    width={film.width}
                    height={film.height}
                    durationSeconds={film.durationSeconds}
                  />}
                  {access.canManage && <RenderPromoButton slug={film.slug} />}
                </div>
              </article>
            ))}
          </div>
        ) : (
          <Unavailable section={library.campaigns} />
        )}
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-bold text-brand-cream/85">الخلفيات المولدة المحفوظة</h2>
          <Link href="/admin/video/library?tab=clips" className="text-xs text-brand-gold/70 hover:text-brand-gold">
            سجل المقاطع ←
          </Link>
        </div>
        <CaptureNote capture={library.lastCapture} />
        {library.scenes.state === "ok" ? (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {library.scenes.value.map((scene) => (
              <article key={scene.id} className="surface-light rounded-2xl border border-brand-gold/10 bg-black/15 p-4">
                <h3 className="font-bold text-brand-cream">{scene.title || "مشهد مولّد"}</h3>
                <p className="mt-1 text-[11px] text-ink-faint">
                  {[scene.topic, scene.mood, scene.theme].filter(Boolean).join(" · ") || "بلا وسوم"}
                  {scene.durationSeconds ? ` · ${scene.durationSeconds}ث` : ""}
                </p>
                {scene.videoUrl ? (
                  <a href={scene.videoUrl} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-[11px] text-brand-gold hover:underline">
                    فتح المشهد
                  </a>
                ) : null}
              </article>
            ))}
          </div>
        ) : (
          <Unavailable section={library.scenes} />
        )}
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-bold text-brand-cream/85">حلقات البرامج</h2>
          <span className="text-[11px] text-brand-cream/40">
            {library.ungrouped > 0 ? `${library.ungrouped} طلبًا ليس حلقة برنامج، في الطابور العام` : "كل الطلبات مرتبطة ببرامج"}
            {library.unattributed < 0 ? (
              <span className="ms-2 text-amber-300/80">· تعذر عدّ الطلبات بلا نوع</span>
            ) : library.unattributed > 0 ? (
              <span className="ms-2 text-amber-300/80">
                · {library.unattributed >= 1000 ? "أكثر من ١٠٠٠" : library.unattributed} طلبًا بلا نوع عمل
                («غير معروف»)، فلا تُنسب إلى أي برنامج
              </span>
            ) : (
              <span className="ms-2 text-emerald-300/70">· كل طلب يحمل نوع عمل</span>
            )}
          </span>
        </div>
        {library.programmes.state === "ok" ? (
          <div className="grid gap-3 md:grid-cols-2">
            {library.programmes.value.map((shelf) => (
              <article key={shelf.key} className="surface-light rounded-2xl border border-brand-gold/10 bg-black/15 p-5">
                <div className="flex items-baseline justify-between gap-3">
                  <h3 className="font-bold text-brand-gold">{shelf.labelAr}</h3>
                  <span className="text-xs text-brand-cream/50">{shelf.total} حلقة</span>
                </div>
                <p className="mt-1 text-[11px] leading-6 text-brand-cream/45">{shelf.descriptionAr}</p>
                {shelf.key === "kids-series" && access.canManage ? (
                  <NextKidsEpisodeButton
                    latestSequence={shelf.latestFactorySequence}
                    existingRequest={shelf.nextKidsRequest}
                  />
                ) : null}
                {shelf.key === "hady-program" ? (() => {
                  const lastWeek = HADY_EPISODES[HADY_EPISODES.length - 1]?.week ?? 0;
                  const latestWeek = shelf.latestEpisodeNumber ?? 0;
                  const nextEpisode = HADY_EPISODES.find((episode) => episode.week === latestWeek + 1) ?? null;
                  const remaining = Math.max(0, lastWeek - latestWeek);
                  if (!nextEpisode) {
                    return (
                      <p className="mt-2 text-[11px] leading-6 text-brand-cream/45">
                        انتهت قائمة هادي عند الأسبوع {latestWeek || lastWeek} — لا حلقة تالية.
                      </p>
                    );
                  }
                  return (
                    <div className="mt-2 space-y-1">
                      <p className="text-[11px] leading-6 text-brand-cream/70">
                        الحلقة التالية: الأسبوع {nextEpisode.week} — {nextEpisode.titleAr} ({remaining} متبقية)
                      </p>
                      <p className="text-[11px] leading-6 text-amber-200/70">
                        {HADY_EPISODE_REVIEWS.length > 0
                          ? "مراجعات مسجّلة: " + HADY_EPISODE_REVIEWS.map((entry) => "الأسبوع " + entry.week + " باسم " + entry.reviewer).join("، ") + " — العامل يجدول الحلقة الخميس تلقائيًا بعد موافقتها، فلا حاجة لزر توليد."
                          : "الاعتماد صار لكل حلقة على حدة: بوّابة الفحص تُنتج سجل الأسبوع عند جدولته، ويكتب فيه ما فُحص وما لم يُفحص — الاقتباس حرفًا بحرف، والحكاية بكلمات آيتها، وإعادة الحكي التي لا تصل إليها مقارنة كلمة بكلمة، والأجزاء التي هي صوت البرنامج. الأسبوع الذي فيه جزء بلا سند يُرفض وحده ولا يوقف بقية الأسابيع، ولا سجل موسمي واحد يعتمد الثمانية."}
                      </p>
                      <a href="/admin/video/studio?panel=hady" className="text-[11px] text-brand-gold hover:underline">
                        فتح لوحة هادي — مسار المراجعة اليدوي
                      </a>
                    </div>
                  );
                })() : null}
                {shelf.key === "prophet-story" ? (
                  <p className="mt-2 text-[11px] leading-6 text-amber-200/70">
                    لا زر توليد هنا: المرشح التالي في قائمة الأنبياء يحتاج مراجعة بشرية قبل أن يصبح حلقة.
                    الزر يظهر عندما توجد حلقة معتمدة، لا قبلها.
                  </p>
                ) : null}
                {shelf.key === "layl-program" ? (
                  <div className="mt-2">
                    {access.canManage && <NextLaylEpisodeButton
                      latestEpisodeNumber={shelf.latestEpisodeNumber}
                      existingRequest={shelf.nextEpisodeRequest}
                    />}
                  </div>
                ) : null}
                {shelf.total === 0 ? (
                  <p className="mt-2 text-[11px] text-brand-cream/35">لا حلقات بعد لهذا البرنامج.</p>
                ) : (
                  <ul className="mt-2 space-y-1 text-[12px]">
                    {shelf.episodes.map((episode) => (
                      <li key={episode.id} className="flex flex-wrap items-baseline gap-2">
                        <Link href={`/admin/video/requests/${episode.id}`} className="text-brand-cream/75 hover:text-brand-gold">
                          {episode.title}
                        </Link>
                        <span className="text-[10px] text-ink-faint">
                          {episode.seriesTitle ? `${episode.seriesTitle} · ` : ""}
                          {episode.episodeNumber ? `حلقة ${episode.episodeNumber} · ` : ""}
                          {episode.status}
                        </span>
                        {/*
                          Whether the film still exists, and when that was measured. A row whose
                          master is gone says so; a row nobody has checked says that instead of
                          looking fine, because an absent measurement is not a passing one.
                        */}
                        <span
                          className={
                            episode.master.state === "gone"
                              ? "text-[10px] font-semibold text-red-300/90"
                              : episode.master.state === "alive"
                                ? "text-[10px] text-emerald-300/70"
                                : "text-[10px] text-ink-faint/70"
                          }
                          title={
                            episode.master.checkedAt
                              ? `قياس بتاريخ ${episode.master.checkedAt}`
                              : "لا يوجد قياس مسجّل لهذا الصف"
                          }
                        >
                          {masterLabelAr(episode.master)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </article>
            ))}
          </div>
        ) : (
          <Unavailable section={library.programmes} />
        )}
      </section>

      <p className="text-[11px] leading-6 text-brand-cream/35">
        هذه الصفحة تقرأ فقط. النشر من المكتبة — أي إنشاء طلب من ملف موجود بدل رندر جديد — هو الشريحة التالية،
        ولن يظهر هنا حتى يعمل رفع الحملات وتعود الخلفيات المولدة تكتب صفوفًا.
      </p>
    </section>
  );
}
