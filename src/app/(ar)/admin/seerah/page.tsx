// resource-gate: cost requests=2 bytes=60000
export const dynamic = 'force-dynamic';

import type { Metadata } from "next";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Container } from '@/components/ui/container';
import { Card } from '@/components/ui/card';
import { requireAdminPermission } from '@/features/admin/services/admin';
import { getAdminBattles } from '@/features/admin/services/battles';
import { SEERAH_ERAS, SEERAH_SOURCE, SEERAH_STAGES } from '@/features/seerah/data';

/**
 * السيرة النبوية: الخيط الذي يربط الأنبياء بالغزوات.
 *
 * الأنبياء صفحة، والغزوات صفحة، ولا شيء يجمعهما إلا السيرة: كل غزوة تخص مرحلة،
 * وكل مرحلة تخص النبي ﷺ. هذه الصفحة تعرض المراحل الاثنتين والعشرين بغزواتها،
 * وتُظهر ما ليس مرتبطًا من الجهتين، حتى لا تبقى غزوة منشورة بلا مرحلة ولا مرحلة
 * بلا غزوة. القراءة فقط: لا تُنشئ ولا تُعدّل شيئًا.
 */
export const metadata: Metadata = { title: "السيرة النبوية | الأدمن" };

export default async function AdminSeerahPage() {
  await requireAdminPermission("knowledge.read");

  const { rows: battles, ok: battlesLoaded } = await getAdminBattles();
  const battleBySlug = new Map(battles.map((battle) => [battle.slug, battle] as const));

  const linkedSlugs = new Set(SEERAH_STAGES.flatMap((stage) => (stage.battles ?? []).map((battle) => battle.slug)));
  const stagesWithBattles = SEERAH_STAGES.filter((stage) => (stage.battles ?? []).length > 0);
  const unlinkedBattles = battles.filter((battle) => !linkedSlugs.has(battle.slug));
  const missingBattles = battlesLoaded
    ? SEERAH_STAGES.flatMap((stage) =>
        (stage.battles ?? [])
          .filter((battle) => !battleBySlug.has(battle.slug))
          .map((battle) => ({ stage: stage.title, name: battle.name, slug: battle.slug })),
      )
    : [];

  return (
    <Container className="max-w-5xl space-y-8 py-8 text-right">
      <section className="space-y-1">
        <div className="mb-1 flex items-center gap-3">
          <div className="h-6 w-1 rounded-full bg-brand-gold" />
          <h1 className="text-2xl font-bold text-brand-gold">السيرة النبوية</h1>
        </div>
        <p className="mr-4 text-sm text-brand-cream/45">
          {SEERAH_STAGES.length} مرحلة من المولد إلى الوفاة، و{stagesWithBattles.length} منها لها غزوة مسجلة. هذه الصفحة هي الرابط بين
          الأنبياء والغزوات: تفتح المرحلة، وتفتح غزوتها، ولا تدمج الصفحتين.
        </p>
      </section>

      <section className="grid gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-[11px] text-brand-cream/45">المراحل</p>
          <p className="mt-1 text-2xl font-bold text-brand-gold">{SEERAH_STAGES.length}</p>
          <p className="mt-1 text-[11px] text-brand-cream/40">مكة {SEERAH_STAGES.filter((stage) => stage.era === 'mecca').length} · المدينة {SEERAH_STAGES.filter((stage) => stage.era === 'medina').length}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] text-brand-cream/45">غزوات مرتبطة بمرحلة</p>
          <p className="mt-1 text-2xl font-bold text-brand-gold">{battlesLoaded ? linkedSlugs.size : '—'}</p>
          <p className="mt-1 text-[11px] text-brand-cream/40">
            {battlesLoaded ? `من ${battles.length} غزوة في قاعدة البيانات` : 'تعذر قراءة الغزوات'}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] text-brand-cream/45">غزوات بلا مرحلة</p>
          <p className={`mt-1 text-2xl font-bold ${unlinkedBattles.length ? 'text-amber-300' : 'text-emerald-300'}`}>
            {battlesLoaded ? unlinkedBattles.length : '—'}
          </p>
          <p className="mt-1 text-[11px] text-brand-cream/40">تحتاج ربطًا في بيانات السيرة</p>
        </Card>
      </section>

      <section className="flex flex-wrap items-center gap-2">
        <Link href="/admin/prophets" className="rounded-full border border-brand-gold/25 px-3 py-1.5 text-xs text-brand-gold transition hover:bg-brand-gold/10">
          صفحة الأنبياء ↗
        </Link>
        <Link href="/admin/battles" className="rounded-full border border-brand-gold/25 px-3 py-1.5 text-xs text-brand-gold transition hover:bg-brand-gold/10">
          صفحة الغزوات ↗
        </Link>
        <Link href="/seerah" target="_blank" className="rounded-full border border-brand-cream/15 px-3 py-1.5 text-xs text-brand-cream/60 transition hover:border-brand-gold/30 hover:text-brand-gold">
          صفحة السيرة على الموقع ↗
        </Link>
      </section>

      {!battlesLoaded ? (
        <section role="alert" aria-live="polite" className="space-y-2 rounded-2xl border border-red-500/20 bg-red-500/5 p-6 text-center">
          <h2 className="font-semibold text-red-300">تعذر تحميل الغزوات</h2>
          <p className="text-sm text-brand-cream/60">
            المراحل معروضة من بيانات السيرة، لكن حالة كل غزوة غير معروفة الآن. لم يُقرأ فشل القراءة كجدول فارغ.
          </p>
        </section>
      ) : null}

      {missingBattles.length ? (
        <section className="space-y-2 rounded-2xl border border-amber-500/20 bg-amber-500/5 p-5">
          <h2 className="text-sm font-bold text-amber-300">مراحل تشير إلى غزوات غير موجودة</h2>
          <ul className="list-inside list-disc space-y-1 text-sm text-brand-cream/60">
            {missingBattles.map((entry) => (
              <li key={`${entry.stage}-${entry.slug}`}>
                {entry.stage}: {entry.name} <span className="text-brand-cream/35">/{entry.slug}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {SEERAH_ERAS.map((era) => (
        <section key={era.id} className="space-y-4">
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-brand-gold">{era.title}</h2>
            <p className="text-xs text-brand-cream/40">{era.subtitle}</p>
          </div>
          <div className="space-y-3">
            {SEERAH_STAGES.filter((stage) => stage.era === era.id)
              .sort((a, b) => a.order - b.order)
              .map((stage) => (
                <Card key={stage.slug} className="space-y-3 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <h3 className="text-base font-bold text-brand-gold">
                        <span className="ml-2 text-xs text-brand-cream/35">{stage.order}</span>
                        {stage.title}
                      </h3>
                      <p className="text-[11px] text-brand-cream/40">{stage.period}</p>
                    </div>
                    <Link href={`/seerah/${stage.slug}`} target="_blank" className="text-xs text-brand-gold/60 transition hover:text-brand-gold">
                      المرحلة على الموقع ↗
                    </Link>
                  </div>
                  <p className="text-sm leading-6 text-brand-cream/60">{stage.summary}</p>
                  {(stage.battles ?? []).length ? (
                    <div className="space-y-2 border-t border-brand-gold/10 pt-3">
                      <p className="text-[11px] font-semibold text-brand-gold/70">الغزوات في هذه المرحلة</p>
                      <ul className="space-y-1.5">
                        {(stage.battles ?? []).map((battle) => {
                          const live = battleBySlug.get(battle.slug);
                          return (
                            <li key={battle.slug} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                              <span className="text-brand-cream/70">
                                {battle.name}
                                {live?.year_hijri ? <span className="mr-2 text-[11px] text-brand-cream/35">سنة {live.year_hijri}هـ</span> : null}
                              </span>
                              <span className="flex items-center gap-2">
                                {!battlesLoaded ? null : live ? (
                                  <span className={`rounded-full border px-2 py-0.5 text-[10px] ${live.published ? 'border-emerald-500/30 bg-emerald-950/20 text-emerald-300' : 'border-brand-cream/15 bg-black/20 text-brand-cream/40'}`}>
                                    {live.published ? 'منشورة' : 'مخفية'}
                                  </span>
                                ) : (
                                  <span className="rounded-full border border-red-500/30 bg-red-950/20 px-2 py-0.5 text-[10px] text-red-300">غير موجودة</span>
                                )}
                                <Link href="/admin/battles" className="text-[11px] text-brand-gold/50 transition hover:text-brand-gold">
                                  إدارة ↗
                                </Link>
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ) : (
                    <p className="border-t border-brand-gold/10 pt-3 text-[11px] text-brand-cream/35">لا غزوة مسجلة لهذه المرحلة.</p>
                  )}
                </Card>
              ))}
          </div>
        </section>
      ))}

      {battlesLoaded && unlinkedBattles.length ? (
        <section className="space-y-2 rounded-2xl border border-brand-gold/20 bg-brand-gold/5 p-5">
          <h2 className="text-sm font-bold text-brand-gold">غزوات في قاعدة البيانات بلا مرحلة في السيرة</h2>
          <ul className="flex flex-wrap gap-2">
            {unlinkedBattles.map((battle) => (
              <li key={battle.slug} className="rounded-full border border-brand-cream/15 px-2.5 py-1 text-[11px] text-brand-cream/60">
                {battle.name_ar}
              </li>
            ))}
          </ul>
          <p className="text-[11px] text-brand-cream/35">الربط يُضاف في بيانات السيرة (src/features/seerah/data.ts) على المرحلة التي تخص الغزوة.</p>
        </section>
      ) : null}

      <Card className="space-y-2 border-brand-gold/20 bg-brand-gold/5 p-5">
        <h2 className="text-sm font-bold text-brand-gold">المصدر والترخيص</h2>
        <p className="text-sm text-brand-cream/60">{SEERAH_SOURCE.work} — {SEERAH_SOURCE.author}</p>
        <p className="text-xs text-brand-cream/40">{SEERAH_SOURCE.license}</p>
        <p className="text-xs text-brand-cream/40">{SEERAH_SOURCE.note}</p>
      </Card>
    </Container>
  );
}
