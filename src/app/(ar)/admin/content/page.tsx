export const dynamic = 'force-dynamic';

import type { Metadata } from 'next';
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Container } from '@/components/ui/container';
import { Card } from '@/components/ui/card';
import { SectionHeader } from '@/components/ui/section-header';
import { requireAdminPermission } from '@/features/admin/services/admin';
import { hasAdminPermission } from '@/features/admin/services/permissions';
import { getManagedContent, getManagedContentCounts, getScheduledContent } from '@/features/admin/services/content';
import { ContentConsole } from './content-console';
import { ContentLibraryPanel } from '@/features/admin/components/content-library-panel';
import { ContentEditorialPanel } from '@/features/admin/components/content-editorial-panel';

export const metadata: Metadata = { title: 'المحتوى | الأدمن' };

type TabKey = 'content' | 'library' | 'editorial';

const TABS: readonly { key: TabKey; label: string; permission: 'content.manage' | 'library.manage' | 'knowledge.manage'; description: string }[] = [
  { key: 'content', label: 'المحتوى', permission: 'content.manage', description: 'الجرد والنشر والجدولة' },
  { key: 'library', label: 'المكتبة', permission: 'library.manage', description: 'المواد والمصادر والمراجعة' },
  { key: 'editorial', label: 'التحرير', permission: 'knowledge.manage', description: 'السير التحريري خطوة بخطوة' },
];

type SearchParams = { tab?: string; error?: string; success?: string; q?: string; page?: string };

/**
 * المحتوى: صفحة واحدة بثلاثة تبويبات.
 *
 * كانت ثلاث صفحات تعرض الجدول نفسه: /admin/content و/admin/library و/admin/editorial.
 * المكتبة والتحرير صارا تبويبين هنا، والعنوانان القديمان يحوّلان إلى التبويب الصحيح،
 * فلا رابط ينكسر. الصلاحية تُفحص لكل تبويب لا للصفحة: من لا يملك library.manage لا
 * يرى تبويب المكتبة، وإجراءات كل تبويب تحرس نفسها على الخادم كما كانت.
 */
export default async function ContentPage({ searchParams }: { searchParams?: Promise<SearchParams> }) {
  const admin = await requireAdminPermission('content.manage');
  const params = searchParams ? await searchParams : {};
  const allowed = TABS.filter((tab) => hasAdminPermission(admin.role, tab.permission));
  const requested = TABS.find((tab) => tab.key === params.tab);
  const active = requested && allowed.some((tab) => tab.key === requested.key) ? requested : allowed[0];

  return (
    <Container className="py-10 space-y-8 text-right">
      <section className="space-y-2">
        <h1 className="text-3xl font-bold text-brand-gold">المحتوى</h1>
        <p className="arabic-muted leading-7">جرد المحتوى والمكتبة والسير التحريري في صفحة واحدة: ثلاث طرق للنظر إلى الجدول نفسه بدل ثلاث صفحات منفصلة.</p>
      </section>

      <nav aria-label="تبويبات المحتوى" className="flex flex-wrap gap-2">
        {allowed.map((tab) => {
          const isActive = tab.key === active?.key;
          return (
            <Link
              key={tab.key}
              href={`/admin/content?tab=${tab.key}`}
              aria-current={isActive ? 'page' : undefined}
              className={`rounded-xl border px-4 py-2 text-sm transition-colors ${isActive ? 'border-brand-gold/40 bg-brand-gold/15 text-brand-gold' : 'border-brand-gold/15 text-brand-cream/60 hover:border-brand-gold/30 hover:text-brand-gold'}`}
            >
              <span className="font-semibold">{tab.label}</span>
              <span className="mr-2 text-[11px] text-brand-cream/40">{tab.description}</span>
            </Link>
          );
        })}
      </nav>

      {!active ? (
        <Card className="p-6 text-sm text-brand-cream/60">لا يملك دورك صلاحية أي تبويب من تبويبات المحتوى.</Card>
      ) : active.key === 'library' ? (
        <ContentLibraryPanel searchParams={searchParams} />
      ) : active.key === 'editorial' ? (
        <ContentEditorialPanel searchParams={searchParams} />
      ) : (
        <ContentOverview
          canPublish={hasAdminPermission(admin.role, 'content.publish')}
          canDelete={hasAdminPermission(admin.role, 'content.delete')}
        />
      )}
    </Container>
  );
}

async function ContentOverview({ canPublish, canDelete }: { canPublish: boolean; canDelete: boolean }) {
  const [contentResult, scheduledResult, countsResult] = await Promise.allSettled([
    getManagedContent(),
    getScheduledContent(),
    getManagedContentCounts(),
  ]);
  const contentAvailable = contentResult.status === 'fulfilled';
  const scheduledAvailable = scheduledResult.status === 'fulfilled';
  const countsAvailable = countsResult.status === 'fulfilled';
  const content = contentAvailable ? contentResult.value : [];
  const scheduled = scheduledAvailable ? scheduledResult.value : [];
  // Exact inventory counts, independent of the limited samples listed below.
  const counts = countsAvailable ? countsResult.value : null;
  return (
    <>
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"><Card><p className="text-sm arabic-muted">إجمالي العناصر</p><strong className="text-3xl text-brand-gold">{counts ? counts.total : 'غير متاح'}</strong><p className="mt-1 text-xs text-brand-cream/45">عدد دقيق لكامل الجرد</p></Card><Card><p className="text-sm arabic-muted">منشور</p><strong className="text-3xl text-emerald-300">{counts ? counts.published : 'غير متاح'}</strong><p className="mt-1 text-xs text-brand-cream/45">متاح للزوار</p></Card><Card><p className="text-sm arabic-muted">مسودة / مخفي</p><strong className="text-3xl text-amber-200">{counts ? counts.total - counts.published : 'غير متاح'}</strong><p className="mt-1 text-xs text-brand-cream/45">يحتاج مراجعة أو قرار</p></Card><Card><p className="text-sm arabic-muted">في قائمة الجدولة</p><strong className="text-3xl text-sky-200">{scheduledAvailable ? scheduled.length : "غير متاح"}</strong><p className="mt-1 text-xs text-brand-cream/45">سينشرها العامل تلقائياً (أحدث 100)</p></Card></section>
      {!contentAvailable ? (
        <div role="alert" className="rounded-2xl border border-red-500/25 bg-red-500/10 p-4 text-sm leading-7 text-brand-cream/60">
          تعذر تحميل جرد المحتوى. تم إيقاف إجراءات هذه القائمة مؤقتًا بدل عرضها فارغة أو بأعداد غير صحيحة.
        </div>
      ) : null}
      {!scheduledAvailable ? (
        <div role="status" className="rounded-2xl border border-amber-400/20 bg-amber-400/5 p-4 text-sm leading-7 text-brand-cream/60">
          تعذر قراءة طابور الجدولة. ستظل بيانات المحتوى المتاحة قابلة للمراجعة والتعديل، لكن أوامر الجدولة والإلغاء معطلة.
        </div>
      ) : null}
      <section className="space-y-4"><SectionHeader title="مساحة العمل التحريرية" subtitle={`القائمة تعرض أحدث 20 عنصرًا من كل نوع · ${contentAvailable ? content.length + ' معروض' : 'بيانات غير متاحة'} · ${scheduledAvailable ? scheduled.length + ' مجدول' : 'الجدولة غير متاحة'}`} />{!contentAvailable ? null : content.length === 0 ? <Card className="p-8 text-center"><p className="arabic-muted">لا يوجد محتوى في هذا الجرد حاليًا.</p></Card> : <ContentConsole content={content} scheduled={scheduled} scheduledAvailable={scheduledAvailable} canPublish={canPublish} canDelete={canDelete} />}</section>
    </>
  );
}
