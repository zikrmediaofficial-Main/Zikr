export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import Image from "next/image";

import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Container } from "@/components/ui/container";
import { AdminCard } from "@/features/admin/components/ui/admin-card";
import { AdminPageHeader } from "@/features/admin/components/ui/admin-page-header";
import { formatAdminDate } from "@/features/admin/lib/format-date";
import { requireAdminPermission } from "@/features/admin/services/admin";
import { loadPlateStudio } from "@/features/admin/video-plates/load-plate-library";
import { lastUsed } from "@/features/videos/services/plate-library";

export const metadata: Metadata = { title: "الصور والخلفيات والقوالب | الأدمن" };

/** How many plates one family shows before the grid becomes a wall. */
const PLATES_PER_FAMILY = 12;

export default async function AdminVideoPlatesPage() {
  await requireAdminPermission("video.read");
  const { library, filmsReadable, filmsRead, typeBindings, bindingsReadable } = await loadPlateStudio();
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

      <AdminCard
        title="العائلات"
        description="كل عائلة أسلوب، وكم طبقاً ومشهداً فيها، وكم فيلماً استخدمها."
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {library.families.map((family) => (
            <div key={family.family} className="rounded-xl border border-brand-gold/10 bg-black/20 p-4">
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

      {library.families.map((family) => {
        const plates = library.plates.filter((plate) => plate.family === family.family);
        return (
          <AdminCard
            key={family.family}
            title={`أطباق ${family.family}`}
            description={`${plates.length} طبقاً · يُعرض ${Math.min(plates.length, PLATES_PER_FAMILY)}`}
          >
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {plates.slice(0, PLATES_PER_FAMILY).map((plate) => (
                <figure key={plate.id} className="overflow-hidden rounded-xl border border-brand-gold/10 bg-black/25">
                  {/* The plate is a render input, not a public asset, so the admin serves it by id. */}
                  <Image
                    src={`/api/admin/backgrounds/plate?id=${encodeURIComponent(plate.id)}`}
                    alt={plate.id}
                    width={480}
                    height={270}
                    unoptimized
                    className="h-28 w-full object-cover"
                  />
                  <figcaption className="space-y-1 p-3">
                    <p className="truncate font-mono text-[11px] text-brand-cream/80">{plate.id}</p>
                    <p className="text-[11px] text-brand-cream/50">
                      {plate.topic} · حركة {plate.motionScore.toFixed(2)} · استُخدم في {plate.filmIds.length}
                    </p>
                    <p className="line-clamp-2 text-[11px] text-brand-cream/40">{plate.licence}</p>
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
