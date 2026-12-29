// resource-gate: cost requests=6 bytes=50000
//
// Four reads behind one view: the type panel, the publish times, the templates, and the khatmah units with
// their plan and surah embedded in each row. The plan's progress and its next units are counted from that one
// unit read rather than asked for separately. 40,000 bytes is a bound above what those rows can return, not a
// measured figure - the panel is eight rows and the units are 114.
import type { Metadata } from "next";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Container } from "@/components/ui/container";
import { hasAdminPermission } from "@/features/admin/services/permissions";
import { requireAdminPermission } from "@/features/admin/services/admin";
import { loadTypePanel } from "@/features/admin/video-types/load-type-panel";
import TypeRowsClient from "@/features/admin/video-types/type-rows-client";
import { khatmahUnitLabelAr, khatmahUnitRefusalAr } from "@/features/videos/services/quran-khatmah-plan";
import type { ProgrammeDay } from "@/features/admin/video-types/load-type-panel";

export const dynamic = "force-dynamic";

/**
 * أنواع الفيديو — one row per type, and the row is where its plan, look and times live.
 *
 * This is the page he asked for on 22 December: not a settings screen beside a scheduler beside a library, but
 * one surface where a type is a row you open. The plan is real today - the quran rows walk the seeded mushaf
 * plan and the panel below prints the next unit and whether it can be filmed at all - and the look and the
 * times are stored here with their state printed beside each field, because a control that saves and does
 * nothing must say so on its own face rather than in a footnote.
 */

const NUMBER_AR = new Intl.NumberFormat("ar-EG");

export const metadata: Metadata = { title: "أنواع الفيديو | الأدمن" };

export default async function AdminVideoTypesPage() {
  const admin = await requireAdminPermission("video.read");
  const canManage = hasAdminPermission(admin.role, "video.manage");
  const snapshot = await loadTypePanel();

  const khatmah = snapshot.khatmah.state === "ok" ? snapshot.khatmah.value : null;
  const nextUnits = snapshot.khatmahNext.state === "ok" ? snapshot.khatmahNext.value : [];
  const programmeDay: ProgrammeDay | null = snapshot.programmeDay.state === "ok" ? snapshot.programmeDay.value : null;
  const programmeDayError = snapshot.programmeDay.state === "failed" ? snapshot.programmeDay.reasonAr : null;
  const clockAr = (minuteOfDay: number) =>
    `${String(Math.floor(minuteOfDay / 60)).padStart(2, "0")}:${String(minuteOfDay % 60).padStart(2, "0")}`;

  return (
    <Container className="space-y-8 py-10 text-right" dir="rtl">
      <header className="space-y-2">
        <Link href="/admin/video" className="text-xs text-brand-gold/60 hover:text-brand-gold">
          ← العودة إلى مصنع الفيديو
        </Link>
        <p className="mt-4 text-xs tracking-[0.2em] text-ink-faint">VIDEO TYPES</p>
        <h1 className="text-3xl font-bold text-brand-gold">أنواع الفيديو</h1>
        <p className="max-w-3xl text-sm leading-7 text-brand-cream/55">
          كل نوع صف: خطته، وقالبه، وخلفيته، ومهلة توليده، وأوقات نشره. ما يقرأه المصنع الآن مكتوب بجانب كل
          خانة، وما هو محفوظ ولم يُقرأ بعد مكتوب كذلك — لا خانة تُوهم بأنها تعمل.
        </p>
      </header>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-brand-cream/85">برنامج اليوم</h2>
        {programmeDayError ? (
          <p className="text-sm leading-7 text-red-200">تعذّرت قراءة برنامج اليوم: {programmeDayError}</p>
        ) : programmeDay ? (
          <>
            <p className="max-w-3xl text-sm leading-7 text-brand-cream/55">
              أربعة أفلام في اليوم، وكل فيلم نوع. النوع اللي له أوقات بيخرج في وقته، والنوع اللي مالوش أوقات
              بياخد وقت البرنامج في موضعه. الترتيب والعدد ما بيتغيّرش بالتبديل.
            </p>
            <ul className="grid gap-2 md:grid-cols-2 xl:grid-cols-4">
              {programmeDay.slots.map((slot, index) => (
                <li
                  key={`${slot.typeSlug}-${index}`}
                  className="rounded-2xl border border-brand-gold/10 bg-black/15 p-4"
                >
                  <p className="text-xs text-ink-faint">{NUMBER_AR.format(index + 1)}</p>
                  <p className="mt-1 text-lg font-bold text-brand-cream/85">{slot.nameAr || slot.typeSlug}</p>
                  <p className="mt-1 text-sm text-brand-cream/70">
                    <bdi dir="ltr">{clockAr(slot.minuteOfDay)}</bdi>
                  </p>
                  <p className="mt-1 text-[11px] text-ink-faint">
                    {slot.source === "type"
                      ? "وقت النوع نفسه"
                      : slot.fellBack
                        ? "للنوع أوقات ولا واحد منها ينطبق اليوم — أخذ وقت البرنامج"
                        : "وقت البرنامج"}
                  </p>
                </li>
              ))}
            </ul>
            {programmeDay.waiting.length ? (
              <p className="text-sm leading-7 text-brand-cream/55">
                أنواع لها أوقات وليست في برنامج اليوم:{" "}
                {programmeDay.waiting.map((item) => item.nameAr).join("، ")}. تُدخل بدل نوع من الأربعة من صف
                النوع تحت.
              </p>
            ) : null}
          </>
        ) : null}
      </section>

      {khatmah ? (
        <section className="space-y-3">
          <h2 className="text-lg font-bold text-brand-cream/85">خطة الختمة — {khatmah.name_ar}</h2>
          <p className="max-w-3xl text-sm leading-7 text-brand-cream/55">
            الخطة تسير على المصحف بالترتيب من الفاتحة، وتتجاوز أي وحدة مصوّرة بالفعل. الوحدات المصوّرة
            المسجّلة هنا طوبقت مع الكتالوج — أي فيلم موجود يُطابق وحدته — ولم تخترها الخطة.
          </p>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-2xl border border-brand-gold/10 bg-black/15 p-5">
              <p className="text-xs text-ink-faint">الوحدات</p>
              <p className="mt-1 text-2xl font-bold text-brand-cream/85">
                {NUMBER_AR.format(khatmah.units_total)}
              </p>
              <p className="mt-1 text-[11px] text-ink-faint" dir="ltr">
                quran_khatmah_units
              </p>
            </div>
            <div className="rounded-2xl border border-emerald-400/20 bg-emerald-400/5 p-5">
              <p className="text-xs text-ink-faint">مصوّرة</p>
              <p className="mt-1 text-2xl font-bold text-emerald-200">
                {NUMBER_AR.format(khatmah.units_generated + khatmah.units_published)}
              </p>
              <p className="mt-1 text-[11px] text-ink-faint">
                منها منشورة: {NUMBER_AR.format(khatmah.units_published)}
              </p>
            </div>
            <div className="rounded-2xl border border-brand-gold/10 bg-black/15 p-5">
              <p className="text-xs text-ink-faint">آيات مصوّرة</p>
              <p className="mt-1 text-2xl font-bold text-brand-cream/85">
                {NUMBER_AR.format(khatmah.ayahs_filmed)} / {NUMBER_AR.format(khatmah.ayahs_total)}
              </p>
              <p className="mt-1 text-[11px] text-ink-faint" dir="ltr">
                quran_khatmah_progress
              </p>
            </div>
            <div className="rounded-2xl border border-brand-gold/10 bg-black/15 p-5">
              <p className="text-xs text-ink-faint">الوحدة التالية</p>
              <p className="mt-1 text-lg font-bold text-brand-cream/85">
                {khatmah.next_surah_id
                  ? `سورة ${nextUnits.find((unit) => unit.surah_id === khatmah.next_surah_id)?.surah_name_ar ?? khatmah.next_surah_id}`
                  : "اكتملت الخطة"}
              </p>
              <p className="mt-1 text-[11px] text-ink-faint">
                {khatmah.next_from_ayah && khatmah.next_to_ayah
                  ? `الآيات ${khatmah.next_from_ayah}-${khatmah.next_to_ayah}`
                  : "لا وحدة مفتوحة"}
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-brand-gold/10 bg-black/15 p-5">
            <p className="text-sm font-bold text-brand-cream/85">الوحدات القادمة، وهل يمكن تصويرها اليوم</p>
            {snapshot.khatmahNext.state === "failed" ? (
              <p className="mt-2 text-sm leading-7 text-red-200">
                تعذّرت قراءة الوحدات القادمة: {snapshot.khatmahNext.reasonAr}
              </p>
            ) : nextUnits.length === 0 ? (
              <p className="mt-2 text-sm leading-7 text-brand-cream/60">لا وحدات مفتوحة في هذه الخطة.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {nextUnits.map((unit) => {
                  const refusal = khatmahUnitRefusalAr(
                    { surahId: unit.surah_id, fromAyah: unit.from_ayah, toAyah: unit.to_ayah },
                    { ayahCount: unit.surah_ayah_count },
                  );
                  return (
                    <li key={unit.span_id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
                      <span className="text-ink-faint">{NUMBER_AR.format(unit.position)}.</span>
                      <span className="text-brand-cream/85">
                        {khatmahUnitLabelAr(
                          { surahId: unit.surah_id, fromAyah: unit.from_ayah, toAyah: unit.to_ayah },
                          unit.surah_name_ar,
                        )}
                      </span>
                      <bdi dir="ltr" className="text-[11px] text-ink-faint">
                        {unit.span_id}
                      </bdi>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[11px] ${
                          refusal
                            ? "border-amber-400/30 bg-amber-400/5 text-amber-200"
                            : "border-emerald-400/30 bg-emerald-400/5 text-emerald-200"
                        }`}
                      >
                        {refusal ? "بلا تلاوة محفوظة بعد" : "جاهزة للتصوير"}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
            <p className="mt-3 text-[11px] leading-5 text-brand-cream/45">
              الوحدة القادمة هي أول وحدة بترتيب المصحف لم تُصوَّر. الحالة تأتي من{" "}
              <bdi dir="ltr">quran_khatmah_unit_state</bdi>: ما صُوِّر يُعرف من الأفلام نفسها لا من وسم يدوي.
            </p>
          </div>
        </section>
      ) : (
        <section className="rounded-2xl border border-amber-400/25 bg-amber-400/5 p-5">
          <p className="text-sm leading-7 text-amber-200">
            {snapshot.khatmah.state === "failed"
              ? `تعذّرت قراءة خطة الختمة: ${snapshot.khatmah.reasonAr}`
              : "لا خطة ختمة في قاعدة البيانات. الهجرة التي تنشئها لم تُطبَّق بعد."}
          </p>
        </section>
      )}

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-brand-cream/85">الأنواع</h2>
        {snapshot.types.state === "failed" ? (
          <div className="rounded-2xl border border-red-400/25 bg-red-400/5 p-5">
            <p className="text-sm font-bold text-red-200">تعذّرت قراءة الأنواع</p>
            <p className="mt-2 text-sm leading-7 text-brand-cream/60">{snapshot.types.reasonAr}</p>
            <p className="mt-2 text-[11px] text-red-200/70">هذه الحالة غير معروفة، وليست قائمة فارغة.</p>
          </div>
        ) : (
          <TypeRowsClient
            programmeDay={programmeDay}
            canManage={canManage}
            rows={snapshot.types.value}
            publishTimes={snapshot.publishTimes}
            templates={snapshot.templates}
            recentFilms={snapshot.recentFilms}
          />
        )}
      </section>
    </Container>
  );
}
