// resource-gate: cost requests=3 bytes=140084
// requests: the page itself and the two admin reads behind it (the recent films, the type panel).
// bytes: the worst case a single view spends on images - seven families at four plates each, 28
// thumbnails at the measured maximum of 5,003 bytes. At the measured average it is 79,604. A filtered
// shelf shows 24 (68 KB at the average), and opening one plate is a deliberate single preview at
// 35,571 bytes on average. The 262 KB ceiling is not reached in any of those shapes.
export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import Image from "next/image";

import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Container } from "@/components/ui/container";
import { AdminCard } from "@/features/admin/components/ui/admin-card";
import { AdminPageHeader } from "@/features/admin/components/ui/admin-page-header";
import { formatAdminDate } from "@/features/admin/lib/format-date";
import { requireAdminPermission } from "@/features/admin/services/admin";
import { hasAdminPermission } from "@/features/admin/services/permissions";
import { loadPlateStudio } from "@/features/admin/video-plates/load-plate-library";
import { generatePlatesAction, setBackgroundOverrideAction } from "./actions";
import { lastUsed } from "@/features/videos/services/plate-library";

export const metadata: Metadata = { title: "الصور والخلفيات والقوالب | الأدمن" };

/**
 * How many plates one family shows.
 *
 * The budget is bytes, not taste. A 320 px thumbnail measures 2,843 bytes on average across the 219 plates
 * in the store, largest 5,003, and a page view is held to 262 KB: a family shows four, and a filtered shelf
 * shows twenty-four - 68 KB at the average, which leaves room for the page itself. Opening one plate is a
 * deliberate single image: a 720 px preview at 35,571 bytes on average, largest 71,354. The master stays a
 * render input and is not served - publishing 61 MB of them for a preview is not a trade this page makes.
 */
const PLATES_PER_FAMILY = 4;
const PLATES_PER_FILTERED_SHELF = 24;

/** The thumbnail a plate is drawn with: one committed file per plate, served as a static asset. */
function plateAsset(plate: { path: string }, size: "thumbs" | "previews"): string {
  const name = plate.path.split("/").pop() ?? "";
  return `/media/background-store/${size}/${encodeURIComponent(name.replace(/\.(jpe?g|png)$/i, ".jpg"))}`;
}

const thumbSrc = (plate: { path: string }) => plateAsset(plate, "thumbs");
const previewSrc = (plate: { path: string }) => plateAsset(plate, "previews");

/** The measured bytes, from `node scripts/background-store/make-thumbs.mjs --report` on 2027-01-01. */
const PLATE_BYTES = {
  thumbAverage: 2843,
  thumbMax: 5003,
  previewAverage: 35571,
  previewMax: 71354,
  fullAverage: 375622,
  fullMax: 2328576,
};

export default async function AdminVideoPlatesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const admin = await requireAdminPermission("video.read");
  // Reading the library is video.read; making a new shelf is video.manage. The button is shown only to a
  // person who may press it, and the action checks again - a hidden button is not a permission.
  const canGenerate = hasAdminPermission(admin.role, "video.manage");
  const params = await searchParams;
  const familyFilter = typeof params.family === "string" ? params.family : null;
  // The question the page exists to answer is "what should I fix or delete", so it is one click, not a
  // sort a person has to do in their head.
  const shelfFilter = params.filter === "unused" || params.filter === "incomplete" ? params.filter : null;
  const generated = typeof params.generate === "string" ? params.generate : null;
  const generatedTopic = typeof params.topic === "string" ? params.topic : "";
  const overrideOutcome = typeof params.override === "string" ? params.override : null;
  const { library, filmsReadable, filmsRead, typeBindings, bindingsReadable, recentFilms } = await loadPlateStudio();
  const newestUse = lastUsed(library);

  return (
    <Container className="space-y-6 py-6 text-right" dir="rtl">
      <AdminPageHeader
        eyebrow="VIDEO FACTORY / PLATES & TEMPLATES"
        title="الصور والخلفيات والقوالب"
        description="كل طبق خلفية يملكه الاستوديو، والمشاهد المركّبة منه، والقوالب التي يلبسها كل نوع محتوى. العمود الذي يجعل هذا استوديو لا مجلداً هو «استُخدم في»: الفيلم يسجّل المشهد الذي رسمه فعلاً، فتُقرأ الاستخدامات من الأفلام نفسها."
        meta={
          <>
            <span className="rounded-full border border-brand-gold/25 px-3 py-1 text-xs text-brand-gold">
              {library.totals.plates} طبق
            </span>
            <span className="rounded-full border border-brand-gold/25 px-3 py-1 text-xs text-brand-gold">
              {library.totals.sequences} مشهد
            </span>
            <span className="rounded-full border border-brand-gold/15 px-3 py-1 text-xs text-brand-cream/65">
              {library.totals.filmsWithAttribution} فيلم مسجَّل المصدر
            </span>
            {newestUse ? (
              <span className="rounded-full border border-brand-gold/15 px-3 py-1 text-xs text-brand-cream/65">
                آخر استخدام {formatAdminDate(newestUse)}
              </span>
            ) : null}
          </>
        }
        actions={
          <>
            <Link
              href="/admin/video/types"
              className="rounded-xl border border-brand-gold/25 bg-brand-gold/10 px-4 py-2 text-sm font-semibold text-brand-gold hover:bg-brand-gold/15"
            >
              قوالب الأنواع
            </Link>
            <Link
              href="/admin/video/studio?panel=visuals"
              className="rounded-xl border border-brand-gold/15 px-4 py-2 text-sm text-brand-cream/65 hover:border-brand-gold/30 hover:text-brand-gold"
            >
              مزوّدو الصورة
            </Link>
          </>
        }
      />

      {!filmsReadable ? (
        <p role="alert" className="rounded-xl border border-red-400/30 bg-red-500/10 p-4 text-sm text-brand-cream/70">
          تعذّرت قراءة الأفلام، فعمود «استُخدم في» غير معروف الآن — وليس صفراً. أعد تحميل الصفحة قبل أن تعتمد على هذه الأرقام.
        </p>
      ) : library.totals.filmsWithoutAttribution > 0 ? (
        <p className="rounded-xl border border-brand-gold/15 bg-black/15 p-4 text-sm text-brand-cream/65">
          {library.totals.filmsWithoutAttribution} من {filmsRead} فيلماً في آخر دفعة لا يحمل سجل خلفية، لأنها رُسمت قبل أن يسجّل العامل المشهد على الصف. تظهر هنا «غير معروفة»، ولا تُحسب كأنها لم تستخدم شيئاً.
        </p>
      ) : null}

      {generated ? (
        <p
          role="status"
          className={`rounded-xl border p-4 text-sm ${
            generated === "started"
              ? "border-brand-gold/25 bg-brand-gold/10 text-brand-gold"
              : "border-red-400/30 bg-red-500/10 text-brand-cream/70"
          }`}
        >
          {generated === "started"
            ? `بدأ توليد مشاهد «${generatedTopic}». لا يكلّف شيئاً: ffmpeg على المشغّل، بلا نموذج وبلا رصيد. تظهر النتيجة في تبويب Actions تحت Background store scenes، وفيها جدول الوصفات والمقاطع. لا شيء يُحفظ في المستودع من هناك: الجدول يصل إلى المخزن عبر طلب دمج حتى يرى أحدهم الرف قبل أن يرسم منه المصنع.`
            : generated === "bad-topic"
              ? "اسم الرف غير صالح، فلم يبدأ شيء."
              : "تعذّر بدء التوليد. لم يُرسل أي شيء إلى GitHub؛ السبب في سجل الخادم."}
        </p>
      ) : null}

      {canGenerate ? (
        <AdminCard
          title="توليد مشاهد"
          description="يأخذ أطباق رفٍّ موجود ويصنع منها مشاهد: حركة كاميرا ونَفَس تعريض وحبيبات، بـ ffmpeg على المشغّل. مجاني: لا استدعاء لنموذج ولا رصيد."
        >
          <form action={generatePlatesAction} className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-xs text-brand-cream/60">
              الرف
              <input
                name="topic"
                defaultValue="adhkar"
                required
                className="rounded-lg border border-brand-gold/20 bg-black/30 px-3 py-2 text-sm text-brand-cream"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs text-brand-cream/60">
              وصفة واحدة (اختياري)
              <input
                name="only"
                placeholder="adhkar-street-push"
                className="rounded-lg border border-brand-gold/20 bg-black/30 px-3 py-2 text-sm text-brand-cream"
              />
            </label>
            <button
              type="submit"
              className="rounded-xl border border-brand-gold/25 bg-brand-gold/10 px-4 py-2 text-sm font-semibold text-brand-gold hover:bg-brand-gold/15"
            >
              ولّد
            </button>
            <p className="w-full text-[11px] text-brand-cream/40">
              النتيجة تظهر في Actions ← Background store scenes، وتُرفع كأثر باسم background-store-&lt;الرف&gt;. لا يُحفظ شيء في المستودع من هناك.
            </p>
          </form>
        </AdminCard>
      ) : null}

      {overrideOutcome ? (
        <p
          role="status"
          className={`rounded-xl border p-4 text-sm ${
            overrideOutcome === "set" ? "border-brand-gold/25 bg-brand-gold/10 text-brand-gold" : "border-red-400/30 bg-red-500/10 text-brand-cream/70"
          }`}
        >
          {overrideOutcome === "set"
            ? "حُفظ الاختيار على صف الفيلم. الرندر القادم لهذا الفيلم يرسم هذا المشهد (أو أول مشهد كامل في العائلة)، وسجل الفيلم سيقول إن شخصاً اختاره."
            : overrideOutcome === "missing-film"
              ? "لم يُعثر على الفيلم، فلم يُحفظ شيء."
              : overrideOutcome === "bad-sequence"
                ? "اسم المشهد غير صالح، فلم يُحفظ شيء."
                : "تعذّر حفظ الاختيار. السبب في سجل الخادم."}
        </p>
      ) : null}

      <AdminCard
        title="خلفية كل فيلم، ولمن كانت"
        description="آخر الأفلام، والمشهد الذي رسمه كل واحد، وهل اختاره شخص. التغيير يُحفظ على صف الفيلم ويطبّقه الرندر القادم."
      >
        {!filmsReadable ? (
          <p role="alert" className="text-sm text-brand-cream/60">تعذّرت قراءة الأفلام؛ لا تُعرض هنا كأنها فارغة.</p>
        ) : recentFilms.length === 0 ? (
          <p className="text-sm text-brand-cream/50">لا أفلام في آخر دفعة.</p>
        ) : (
          <ul className="space-y-2">
            {recentFilms.map((film) => (
              <li key={film.id} className="rounded-xl border border-brand-gold/10 bg-black/20 p-3 on-dark">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="min-w-0 text-sm text-brand-cream/80">
                    <span className="truncate">{film.title ?? "بلا عنوان"}</span>
                    <span className="mr-2 font-mono text-[11px] text-brand-cream/40">{film.id.slice(0, 12)}</span>
                  </p>
                  <p className="text-[11px] text-brand-cream/50">
                    {film.sequenceId ? `رسم ${film.sequenceId}` : "لا سجل خلفية"}
                    {film.overrideRequested ? ` · اختاره شخص: ${film.overrideRequested}` : ""}
                    {film.overrideRejected ? ` · اختيار لم يُطبَّق: ${film.overrideRejected}` : ""}
                  </p>
                </div>
                {canGenerate ? (
                  <form action={setBackgroundOverrideAction} className="mt-2 flex flex-wrap items-end gap-2">
                    <input type="hidden" name="requestId" value={film.id} />
                    <label className="flex flex-col gap-1 text-[11px] text-brand-cream/50">
                      المشهد القادم
                      <select
                        name="sequenceId"
                        defaultValue={film.overrideRequested ?? ""}
                        className="rounded-lg border border-brand-gold/20 bg-black/30 px-3 py-2 text-xs text-brand-cream"
                      >
                        <option value="">اترك المصنع يختار</option>
                        {library.sequences
                          .filter((sequence) => sequence.complete)
                          .map((sequence) => (
                            <option key={sequence.id} value={sequence.id}>
                              {sequence.id} · {sequence.family ?? "—"}
                            </option>
                          ))}
                      </select>
                    </label>
                    <button
                      type="submit"
                      className="rounded-lg border border-brand-gold/25 bg-brand-gold/10 px-3 py-2 text-xs font-semibold text-brand-gold hover:bg-brand-gold/15"
                    >
                      احفظ
                    </button>
                    <p className="w-full text-[11px] text-brand-cream/40">
                      يُحفظ على صف الفيلم فقط. الرندر القادم يرسم هذا المشهد، وسيقول سجل الفيلم إن شخصاً اختاره. اختيار «اترك المصنع يختار» يمسح الاختيار.
                    </p>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </AdminCard>

      <AdminCard
        title="ما يحتاج إصلاحاً"
        description="سؤال الصفحة الحقيقي: ماذا أحذف أو أصلح. اضغط واحداً لتراه."
        action={
          <div className="flex gap-2">
            <Link
              href="/admin/video/plates?filter=unused"
              className={`rounded-lg border px-3 py-1 text-xs ${shelfFilter === "unused" ? "border-brand-gold/40 bg-brand-gold/15 text-brand-gold" : "border-brand-gold/15 text-brand-cream/60 hover:text-brand-gold"}`}
            >
              أطباق لم يستخدمها شيء ({library.plates.filter((plate) => plate.filmIds.length === 0).length})
            </Link>
            <Link
              href="/admin/video/plates?filter=incomplete"
              className={`rounded-lg border px-3 py-1 text-xs ${shelfFilter === "incomplete" ? "border-brand-gold/40 bg-brand-gold/15 text-brand-gold" : "border-brand-gold/15 text-brand-cream/60 hover:text-brand-gold"}`}
            >
              مشاهد ناقصة ({library.sequences.filter((sequence) => !sequence.complete).length})
            </Link>
            {shelfFilter ? (
              <Link href="/admin/video/plates" className="rounded-lg border border-brand-gold/15 px-3 py-1 text-xs text-brand-cream/60 hover:text-brand-gold">
                إلغاء
              </Link>
            ) : null}
          </div>
        }
      >
        {shelfFilter === "unused" ? (
          <div className="space-y-2">
            <p className="text-xs text-brand-cream/50">
              {library.plates.filter((plate) => plate.filmIds.length === 0).length} طبقاً لا يسجّل أي فيلم أنه رسمه.
              {library.totals.filmsWithoutAttribution > 0
                ? ` تنبيه: ${library.totals.filmsWithoutAttribution} فيلماً لا يحمل سجل خلفية أصلاً، فهذه القائمة تعني «لا فيلم مسجَّل استخدمه» وليست «لم يُستخدم قط».`
                : " كل الأفلام في آخر دفعة تحمل سجل خلفية، فالقائمة كاملة."}
            </p>
            <ul className="grid gap-2 text-xs text-brand-cream/70 sm:grid-cols-2 lg:grid-cols-3">
              {library.plates
                .filter((plate) => plate.filmIds.length === 0)
                .map((plate) => (
                  <li key={plate.id} className="rounded-lg border border-brand-gold/10 bg-black/20 px-3 py-2">
                    <span className="font-mono">{plate.id}</span>
                    <span className="text-brand-cream/40"> · {plate.family ?? "—"} · {plate.topic}</span>
                  </li>
                ))}
            </ul>
          </div>
        ) : shelfFilter === "incomplete" ? (
          <ul className="space-y-2 text-xs text-brand-cream/70">
            {library.sequences.filter((sequence) => !sequence.complete).length === 0 ? (
              <li className="text-brand-cream/50">لا مشهد ناقص: كل مشهد في المخزن يشير إلى أطباق موجودة.</li>
            ) : (
              library.sequences
                .filter((sequence) => !sequence.complete)
                .map((sequence) => (
                  <li key={sequence.id} className="rounded-lg border border-red-400/20 bg-red-500/5 px-3 py-2">
                    <span className="font-mono">{sequence.id}</span>
                    <span className="text-brand-cream/50"> · {sequence.plateIds.join(", ")}</span>
                  </li>
                ))
            )}
          </ul>
        ) : (
          <p className="text-xs text-brand-cream/45">اختر واحداً من الزرّين أعلاه.</p>
        )}
      </AdminCard>

      <AdminCard
        title="العائلات"
        description="كل عائلة أسلوب، وكم طبقاً ومشهداً فيها، وكم فيلماً استخدمها."
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {library.families.map((family) => (
            <div key={family.family} className="rounded-xl border border-brand-gold/10 bg-black/20 p-4 on-dark">
              <p className="text-sm font-semibold text-brand-gold">{family.family}</p>
              <p className="mt-1 text-xs text-brand-cream/60">
                {family.plates} طبق · {family.sequences} مشهد · {family.films} فيلم
              </p>
            </div>
          ))}
        </div>
      </AdminCard>

      <AdminCard
        title="المشاهد"
        description="المشهد هو ما يطلبه الفيلم فعلاً: ثلاثة أو أربعة أطباق تتلاشى بينها. المشهد الذي يشير إلى طبق غير موجود لا يُرسم."
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[46rem] text-right text-sm">
            <thead className="text-xs text-brand-cream/50">
              <tr>
                <th className="p-2 font-normal">المشهد</th>
                <th className="p-2 font-normal">العائلة</th>
                <th className="p-2 font-normal">الموضوع</th>
                <th className="p-2 font-normal">الأطباق</th>
                <th className="p-2 font-normal">استُخدم في</th>
                <th className="p-2 font-normal">آخر استخدام</th>
              </tr>
            </thead>
            <tbody>
              {library.sequences.map((sequence) => (
                <tr key={sequence.id} className="border-t border-brand-gold/5">
                  <td className="p-2 font-mono text-xs text-brand-cream/80">{sequence.id}</td>
                  <td className="p-2 text-brand-cream/60">{sequence.family ?? "—"}</td>
                  <td className="p-2 text-brand-cream/60">{sequence.topic}</td>
                  <td className="p-2 text-brand-cream/60">
                    {sequence.plateIds.length}
                    {sequence.complete ? "" : " · ناقص"}
                  </td>
                  <td className="p-2 text-brand-cream/80">{sequence.filmIds.length}</td>
                  <td className="p-2 text-brand-cream/50">
                    {sequence.lastUsedAt ? formatAdminDate(sequence.lastUsedAt) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </AdminCard>

      {library.families
        .filter((family) => (familyFilter ? family.family === familyFilter : true))
        .map((family) => {
          const plates = library.plates.filter((plate) => plate.family === family.family);
          const shown = familyFilter ? PLATES_PER_FILTERED_SHELF : PLATES_PER_FAMILY;
          return (
            <AdminCard
              key={family.family}
              title={`أطباق ${family.family}`}
              description={`${plates.length} طبقاً · يُعرض ${Math.min(plates.length, shown)} · المصغّرة ${Math.round(PLATE_BYTES.thumbAverage / 1024)} كيلوبايت، والمعاينة عند الفتح ${Math.round(PLATE_BYTES.previewAverage / 1024)} كيلوبايت`}
              action={
                <Link
                  href={familyFilter === family.family ? "/admin/video/plates" : `/admin/video/plates?family=${encodeURIComponent(family.family)}`}
                  className="text-xs text-brand-gold hover:underline"
                >
                  {familyFilter === family.family ? "كل العائلات" : "اعرض الرف كله"}
                </Link>
              }
            >
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {plates.slice(0, shown).map((plate) => (
                  <figure key={plate.id} className="overflow-hidden rounded-xl border border-brand-gold/10 bg-black/25">
                    {/* A committed 320 px thumbnail under public/, served as a static asset: no route, no
                        filesystem at request time. The full plate is a render input and the site does not
                        serve it - publishing 61 MB of masters for a preview is not a trade this page makes. */}
                    <a
                      href={previewSrc(plate)}
                      target="_blank"
                      rel="noreferrer"
                      title={`افتح المعاينة (720 بكسل، ${Math.round(PLATE_BYTES.previewAverage / 1024)} كيلوبايت)`}
                    >
                      <Image
                        src={thumbSrc(plate)}
                        alt={plate.id}
                        width={320}
                        height={180}
                        unoptimized
                        className="h-28 w-full object-cover"
                      />
                    </a>
                    <figcaption className="space-y-1 p-3">
                      <p className="truncate font-mono text-[11px] text-brand-cream/80">{plate.id}</p>
                      <p className="text-[11px] text-brand-cream/50">
                        {plate.topic} · حركة {plate.motionScore.toFixed(2)} · استُخدم في {plate.filmIds.length}
                      </p>
                      <p className="line-clamp-2 text-[11px] text-brand-cream/40">{plate.licence}</p>
                      <p className="truncate font-mono text-[10px] text-brand-cream/30" title="مسار الطبق الكامل في المستودع">
                        {plate.path.split("/").pop()}
                      </p>
                    </figcaption>
                  </figure>
                ))}
              </div>
            </AdminCard>
          );
        })}

      <AdminCard
        title="القوالب لكل نوع"
        description="ما يلبسه كل نوع محتوى: القالب وعائلة الخلفية. التغيير من شاشة قوالب الأنواع، لأن لها كاتباً واحداً."
        action={
          <Link href="/admin/video/types" className="text-xs text-brand-gold hover:underline">
            تعديل
          </Link>
        }
      >
        {!bindingsReadable ? (
          <p role="alert" className="text-sm text-brand-cream/60">
            تعذّرت قراءة ربط الأنواع؛ لا تُعرض هنا كأنها فارغة.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[32rem] text-right text-sm">
              <thead className="text-xs text-brand-cream/50">
                <tr>
                  <th className="p-2 font-normal">النوع</th>
                  <th className="p-2 font-normal">القالب</th>
                  <th className="p-2 font-normal">عائلة الخلفية</th>
                </tr>
              </thead>
              <tbody>
                {typeBindings.map((binding) => (
                  <tr key={binding.typeSlug} className="border-t border-brand-gold/5">
                    <td className="p-2 text-brand-cream/80">{binding.nameAr}</td>
                    <td className="p-2 font-mono text-xs text-brand-cream/60">{binding.templateSlug ?? "—"}</td>
                    <td className="p-2 text-brand-cream/60">{binding.backgroundFamily ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </AdminCard>
    </Container>
  );
}
