import { redirect } from 'next/navigation';
import { countLabel } from "@/lib/i18n/arabic-count";
import { LibraryPublishConfirm } from "@/features/admin/components/library-publish-confirm";
import { AdminDestructiveAction } from "@/features/admin/components/admin-destructive-action";
import { AdminCard, AdminCardGrid } from "@/features/admin/components/ui/admin-card";
import { revalidatePath, updateTag } from 'next/cache';
import { createAdminClient, supabaseServerAdminRequest } from '@/lib/supabase/server';
import { requireAdminPermission } from '@/features/admin/services/admin';
import { hasAdminPermission } from '@/features/admin/services/permissions';
import { requireAdminStepUp } from '@/features/admin/services/security';
import { recordAdminAuditEvent } from '@/features/admin/services/audit';
import { AdminTable, type AdminColumn } from '@/features/admin/components/ui/admin-table';

const reviewStatusLabels: Record<string, string> = {
  draft: "مسودة",
  editorial_review: "مراجعة تحريرية",
  scholarly_review: "مراجعة علمية",
  approved: "معتمد",
  rejected: "مرفوض",
};

type LibraryAction = 'create' | 'status' | 'publish' | 'unpublish' | 'delete';

function redirectLibrary(query: { error?: string; success?: string }): never {
  const search = new URLSearchParams();
  if (query.error) search.set('error', query.error);
  if (query.success) search.set('success', query.success);
  redirect(`/admin/library?${search.toString()}`);
}

async function mutate(formData: FormData) {
  'use server';

  const action = String(formData.get('_action') ?? '') as LibraryAction;
  const id = String(formData.get('id') ?? '').trim();

  if (!['create', 'status', 'publish', 'unpublish', 'delete'].includes(action)) {
    redirectLibrary({ error: 'إجراء غير صالح.' });
  }

  if (action === 'create') {
    const admin = await requireAdminPermission('library.manage');
    const titleAr = String(formData.get('title_ar') ?? '').trim();
    const bodyAr = String(formData.get('body_ar') ?? '').trim();
    const type = String(formData.get('content_type') ?? 'article').trim() || 'article';
    const category = String(formData.get('category') ?? 'general').trim() || 'general';
    if (!titleAr || !bodyAr) redirectLibrary({ error: 'العنوان والمحتوى العربي مطلوبان.' });

    const slug = `${titleAr.toLowerCase().replace(/[^\p{Letter}\p{Number}]+/gu, '-').replace(/^-|-$/g, '') || 'item'}-${crypto.randomUUID().slice(0, 8)}`;
    try {
      const rows = await supabaseServerAdminRequest<Array<{ id: string }>>('/rest/v1/content_library', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
        body: JSON.stringify({
          slug,
          title_ar: titleAr,
          body_ar: bodyAr,
          content_type: type,
          category,
          tags: [],
          review_status: 'draft',
          published: false,
          updated_at: new Date().toISOString(),
        }),
      });
      const createdId = rows?.[0]?.id;
      if (createdId) {
        await recordAdminAuditEvent({
          action: 'library.content.create',
          permission: 'library.manage',
          resourceType: 'content_library',
          resourceId: createdId,
          metadata: { title_ar: titleAr, content_type: type, category, actor: admin.id },
        });
      }
    } catch (error) {
      console.error('[admin/library] create failed', error);
      redirectLibrary({ error: 'تعذر إنشاء المادة.' });
    }
  }

  if (!id && action !== 'create') redirectLibrary({ error: 'معرّف المادة مطلوب.' });

  if (id && action === 'status') {
    const admin = await requireAdminStepUp('knowledge.manage', '/admin/library');
    const status = String(formData.get('review_status') ?? 'draft').trim();
    const allowed = new Set(['draft', 'editorial_review', 'scholarly_review', 'approved', 'rejected']);
    if (!allowed.has(status)) redirectLibrary({ error: 'حالة مراجعة غير صالحة.' });
    try {
      const patch: Record<string, unknown> = {
        review_status: status,
        updated_at: new Date().toISOString(),
      };
      if (status !== 'approved') patch.published = false;
      await supabaseServerAdminRequest(`/rest/v1/content_library?id=eq.${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify(patch),
      });
      await recordAdminAuditEvent({
        action: 'library.content.review_status.update',
        permission: 'knowledge.manage',
        resourceType: 'content_library',
        resourceId: id,
        metadata: { status, actor: admin.id },
      });
    } catch (error) {
      console.error('[admin/library] status failed', error);
      redirectLibrary({ error: 'تعذر تحديث حالة المراجعة.' });
    }
  }

  if (id && action === 'publish') {
    await requireAdminStepUp('content.publish', '/admin/library');
    const sourceId = String(formData.get('source_id') ?? '').trim();
    if (!sourceId) redirectLibrary({ error: 'اختر مصدرًا موثوقًا قبل النشر.' });
    try {
      const source = await supabaseServerAdminRequest<Array<{ id: string; verified: boolean }>>(
        `/rest/v1/content_sources?select=id,verified&id=eq.${encodeURIComponent(sourceId)}&limit=1`,
        { method: 'GET' },
      );
      if (!source[0]?.verified) redirectLibrary({ error: 'المصدر المختار غير موثّق.' });

      const now = new Date().toISOString();
      await supabaseServerAdminRequest(`/rest/v1/content_library?id=eq.${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify({ review_status: 'approved', source_id: sourceId, published: true, published_at: now, updated_at: now }),
      });
      await recordAdminAuditEvent({
        action: 'library.content.publish',
        permission: 'content.publish',
        resourceType: 'content_library',
        resourceId: id,
        metadata: { source_id: sourceId },
      });
    } catch (error) {
      console.error('[admin/library] publish failed', error);
      redirectLibrary({ error: 'تعذر نشر المادة. تحقق من الاعتماد والمصدر.' });
    }
  }

  if (id && action === 'unpublish') {
    await requireAdminStepUp('content.publish', '/admin/library');
    try {
      await supabaseServerAdminRequest(`/rest/v1/content_library?id=eq.${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify({ published: false, updated_at: new Date().toISOString() }),
      });
      await recordAdminAuditEvent({
        action: 'library.content.unpublish',
        permission: 'content.publish',
        resourceType: 'content_library',
        resourceId: id,
      });
    } catch (error) {
      console.error('[admin/library] unpublish failed', error);
      redirectLibrary({ error: 'تعذر إلغاء النشر.' });
    }
  }

  if (id && action === 'delete') {
    await requireAdminStepUp('content.delete', '/admin/library');
    // The row used to carry a bare submit button: one click, no question. The question now
    // lives in AdminDestructiveAction, and this is the half that a request cannot skip.
    const confirmed = String(formData.get('confirmed') ?? '').trim();
    const reason = String(formData.get('reason') ?? '').trim();
    if (confirmed !== 'حذف') redirectLibrary({ error: 'الحذف يتطلب كتابة «حذف» في نافذة التأكيد.' });
    if (reason.length < 4) redirectLibrary({ error: 'الحذف يتطلب سببًا يُسجَّل في سجل التدقيق.' });
    try {
      const current = await supabaseServerAdminRequest<Array<{ published: boolean }>>(
        `/rest/v1/content_library?select=published&id=eq.${encodeURIComponent(id)}&limit=1`,
        { method: 'GET' },
      );
      if (!current[0]) redirectLibrary({ error: 'المادة غير موجودة.' });
      if (current[0].published) redirectLibrary({ error: 'لا يمكن حذف مادة منشورة. ألغِ النشر أولًا.' });

      await supabaseServerAdminRequest(`/rest/v1/content_library?id=eq.${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Prefer: 'return=minimal' },
      });
      await recordAdminAuditEvent({
        action: 'library.content.delete',
        permission: 'content.delete',
        resourceType: 'content_library',
        resourceId: id,
      });
    } catch (error) {
      console.error('[admin/library] delete failed', error);
      redirectLibrary({ error: 'تعذر حذف المادة.' });
    }
  }

  revalidatePath('/admin/library');
  updateTag('public-content-library');
  revalidatePath('/library');
  // Public detail pages and sitemap entries are cached independently of the
  // admin route; invalidate them after every review/publication mutation.
  revalidatePath('/content/[slug]', 'page');
  // The shelf pages are force-static with dynamicParams = false and their own generateStaticParams,
  // so an article that moves shelf left the old page standing and nothing said so. They are in the
  // list now, and the success line below tells the person that a shelf page is rebuilt rather than
  // live - a control that accepts an action and quietly does nothing is the defect, and only half
  // of it is on this side of the screen.
  revalidatePath('/library/shelf/[shelf]', 'page');
  revalidatePath('/sitemap.xml');
  revalidatePath('/sitemap-index.xml');
  revalidatePath('/sitemap-content/[id]', 'page');
  redirectLibrary({
    success: 'تم تنفيذ العملية بنجاح. صفحات الرفوف (/library/shelf) تُحدَّث مع إعادة البناء القادمة ولا تتغير فورًا في الصفحة المفتوحة.',
  });
}

export default async function AdminLibraryPage({
  searchParams,
}: {
  searchParams?: Promise<{ error?: string; success?: string; q?: string; page?: string }>;
}) {
  const adminProfile = await requireAdminPermission('library.manage');
  // Review finding P2: this page is readable with library.manage, but its buttons run
  // under stronger permissions. Only show an action the signed-in role can actually
  // execute instead of offering a button that will be refused.
  const canSetReviewStatus = hasAdminPermission(adminProfile.role, 'knowledge.manage');
  const canPublish = hasAdminPermission(adminProfile.role, 'content.publish');
  const canDelete = hasAdminPermission(adminProfile.role, 'content.delete');
  const params = searchParams ? await searchParams : {};
  // Review finding P2: server-side search + pagination so older records stay reachable.
  const searchQuery = (params.q ?? '').trim().slice(0, 120);
  const requestedPage = Number.parseInt(params.page ?? '1', 10);
  const currentPage = Number.isFinite(requestedPage) && requestedPage > 0 ? Math.min(requestedPage, 10000) : 1;
  const pageSize = 50;
  const rangeFrom = (currentPage - 1) * pageSize;
  const rangeTo = rangeFrom + pageSize - 1;
  const db = createAdminClient();
  let itemsQuery = db.from('content_library').select('id,title_ar,title_en,content_type,category,review_status,published,source_id,updated_at').order('updated_at', { ascending: false });
  let filteredCountQuery = db.from('content_library').select('id', { count: 'exact', head: true });
  if (searchQuery) {
    const pattern = `%${searchQuery.replace(/[%_,()\\.]/g, ' ')}%`;
    itemsQuery = itemsQuery.or(`title_ar.ilike.${pattern},title_en.ilike.${pattern},category.ilike.${pattern}`);
    filteredCountQuery = filteredCountQuery.or(`title_ar.ilike.${pattern},title_en.ilike.${pattern},category.ilike.${pattern}`);
  }
  const [itemsResult, sourcesResult, mediaResult, gamesResult, libraryTotalResult, libraryPublishedResult, libraryReviewResult, filteredCountResult] = await Promise.all([
    itemsQuery.range(rangeFrom, rangeTo),
    db.from('content_sources').select('id,name_ar,name_en,verified,authority_level').order('name_ar'),
    db.from('media_assets').select('id', { count: 'exact', head: true }),
    db.from('kids_games').select('id', { count: 'exact', head: true }),
    // Review finding P2: exact counters, independent of the 100-row sample in the table.
    db.from('content_library').select('id', { count: 'exact', head: true }),
    db.from('content_library').select('id', { count: 'exact', head: true }).eq('published', true),
    db.from('content_library').select('id', { count: 'exact', head: true }).in('review_status', ['editorial_review', 'scholarly_review']),
    filteredCountQuery,
  ]);
  const itemsAvailable = !itemsResult.error;
  const sourcesAvailable = !sourcesResult.error;
  const mediaAvailable = !mediaResult.error;
  const gamesAvailable = !gamesResult.error;
  const rows = itemsResult.data ?? [];
  const sources = sourcesResult.data ?? [];
  const mediaCount = mediaResult.count;
  const gamesCount = gamesResult.count;
  const libraryCountsAvailable = !libraryTotalResult.error && !libraryPublishedResult.error && !libraryReviewResult.error;
  const filteredCount = filteredCountResult.error ? null : filteredCountResult.count ?? 0;
  const totalPages = filteredCount === null ? null : Math.max(1, Math.ceil(filteredCount / pageSize));
  const buildPageHref = (page: number) => {
    const query = new URLSearchParams();
    if (searchQuery) query.set('q', searchQuery);
    if (page > 1) query.set('page', String(page));
    const suffix = query.toString();
    return suffix ? `?${suffix}` : '?';
  };
  const columns: readonly AdminColumn<(typeof rows)[number]>[] = [
    {
      key: "title",
      header: "المادة",
      className: "min-w-[10rem]",
      render: (item) => <p className="font-semibold text-brand-cream/90">{item.title_ar}</p>,
    },
    { key: "type", header: "النوع", className: "min-w-[5rem] text-brand-cream/60", render: (item) => <span dir="ltr">{item.content_type}</span> },
    { key: "category", header: "التصنيف", className: "min-w-[6rem] text-brand-cream/60", render: (item) => <span dir="ltr">{item.category}</span> },
    {
      key: "review",
      header: "المراجعة",
      className: "min-w-[7rem] text-brand-cream/60",
      render: (item) => reviewStatusLabels[item.review_status] ?? item.review_status,
    },
    {
      key: "source",
      header: "المصدر",
      className: "min-w-[5rem]",
      render: (item) => (item.source_id ? <span className="text-emerald-300">مرتبط</span> : <span className="text-amber-300">غير مرتبط</span>),
    },
    {
      key: "published",
      header: "النشر",
      className: "min-w-[5rem]",
      render: (item) => (item.published ? <span className="text-emerald-300">منشور</span> : <span className="text-amber-300">مسودة</span>),
    },
    {
      key: "actions",
      header: "إجراء",
      // The destructive control sits at the end of the row, where the pointer is already heading for
      // the edge; a little trailing padding keeps delete off the cell boundary.
      className: "min-w-[15rem] pe-4",
      render: (item) => (
        <div className="flex flex-wrap gap-2">
          {canSetReviewStatus && <form action={mutate} className="flex items-center gap-1"><input type="hidden" name="_action" value="status"/><input type="hidden" name="id" value={item.id}/><select name="review_status" defaultValue={item.review_status} className="rounded-lg border border-brand-gold/15 bg-black/30 p-1.5 text-xs"><option value="draft">مسودة</option><option value="editorial_review">مراجعة تحريرية</option><option value="scholarly_review">مراجعة علمية</option><option value="approved">معتمد</option><option value="rejected">مرفوض</option></select><button className="rounded-lg border border-brand-gold/20 px-2 py-1 text-xs">حفظ</button></form>}
          {canPublish && !item.published && <LibraryPublishConfirm itemId={item.id} title={item.title_ar ?? item.title_en ?? "بدون عنوان"} sources={(sources ?? []).filter((s) => s.verified).map((s) => ({ id: s.id, label: s.name_ar ?? s.name_en ?? "بدون اسم" }))} action={mutate} disabled={!sourcesAvailable} disabledReason="تعذر قراءة المصادر، فلا يمكن اختيار مصدر للنشر." />}
          {canPublish && item.published && <form action={mutate} className="flex items-center gap-1"><input type="hidden" name="_action" value="unpublish"/><input type="hidden" name="id" value={item.id}/><button className="rounded-lg border border-amber-500/20 px-2 py-1 text-xs text-amber-300">إلغاء النشر</button></form>}
          {canDelete && <AdminDestructiveAction action={mutate} fields={{ _action: 'delete', id: item.id }} label="حذف" title="حذف نهائي" objectLabel={item.title_ar ?? item.title_en ?? 'بدون عنوان'} verb="حذف" consequences={["تختفي من مكتبة المحتوى ومن الموقع عند التحديث القادم.", "لا يمكن استرجاعها من اللوحة؛ يبقى أثرها في سجل التدقيق فقط."]} />}
        </div>
      ),
    },
  ];

  const published = libraryCountsAvailable ? libraryPublishedResult.count ?? 0 : 0;
  const review = libraryCountsAvailable ? libraryReviewResult.count ?? 0 : 0;
  const unavailableReads = [
    !itemsAvailable && 'مكتبة المحتوى',
    !sourcesAvailable && 'مصادر النشر',
    !mediaAvailable && 'أصول الوسائط',
    !gamesAvailable && 'ألعاب الأطفال',
  ].filter(Boolean) as string[];

  return (
    <main className="mx-auto max-w-[1600px] space-y-8 p-4 md:p-8 text-right" dir="rtl">
      <header>
        <p className="text-xs tracking-[0.2em] text-ink-faint uppercase">تشغيل المحتوى والمكتبة</p>
        <h1 className="mt-2 text-3xl font-bold text-brand-gold">المكتبة الإسلامية ومركز المحتوى</h1>
        <p className="mt-2 max-w-4xl text-sm leading-7 text-brand-cream/55">إدارة المحتوى والمصادر والمراجعة والنشر من مكان واحد. المواد التأسيسية لا تُنشر تلقائيًا.</p>
      </header>

      {(params.error || params.success) && (
        <div role={params.error ? 'alert' : 'status'} className={`rounded-2xl border px-4 py-3 text-sm ${params.error ? 'border-red-500/25 bg-red-500/10 text-brand-cream/60' : 'border-emerald-500/25 bg-emerald-500/10 text-brand-cream/60'}`}>
          {params.error ?? params.success}
        </div>
      )}
      {unavailableReads.length > 0 && (
        <div role="alert" className="rounded-2xl border border-red-500/25 bg-red-500/10 px-4 py-3 text-sm leading-6 text-brand-cream/60">
          تعذر تحميل بعض مصادر المكتبة: {unavailableReads.join('، ')}. لن يتم عرض فشل القراءة على أنه صفر أو قائمة فارغة.
        </div>
      )}

      {/* Five counters, not four with two of them sharing a tile: «وسائط / ألعاب» over «3 / 4» reads as a
          fraction and cannot be decoded without knowing which number is which. */}
      <AdminCardGrid columns={4}>
        {[
          ['إجمالي المواد', libraryCountsAvailable ? libraryTotalResult.count ?? 0 : 'غير متاح'],
          ['منشور', libraryCountsAvailable ? published : 'غير متاح'],
          ['قيد المراجعة', libraryCountsAvailable ? review : 'غير متاح'],
          ['الوسائط', mediaAvailable ? mediaCount ?? 0 : 'غير متاح'],
          ['الألعاب', gamesAvailable ? gamesCount ?? 0 : 'غير متاح'],
        ].map(([label, value]) => <AdminCard key={String(label)}><div className="text-2xl font-bold text-brand-gold">{value}</div><div className="mt-1 text-sm text-brand-cream/55">{label}</div></AdminCard>)}
      </AdminCardGrid>

      <section className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <form action={mutate} className="rounded-2xl border border-brand-gold/15 bg-black/20 p-5 space-y-4">
          <h2 className="text-lg font-bold text-brand-gold">إضافة مادة جديدة</h2>
          <input type="hidden" name="_action" value="create" />
          <input name="title_ar" required placeholder="العنوان بالعربية" className="w-full rounded-xl border border-brand-gold/15 bg-black/30 p-3 text-brand-cream" />
          <div className="grid grid-cols-2 gap-3">
            <input name="content_type" defaultValue="article" placeholder="نوع المحتوى" className="rounded-xl border border-brand-gold/15 bg-black/30 p-3 text-brand-cream" />
            <input name="category" defaultValue="general" placeholder="التصنيف" className="rounded-xl border border-brand-gold/15 bg-black/30 p-3 text-brand-cream" />
          </div>
          <textarea name="body_ar" required rows={8} placeholder="المحتوى العربي" className="w-full rounded-xl border border-brand-gold/15 bg-black/30 p-3 text-brand-cream" />
          <button className="rounded-xl bg-brand-gold px-5 py-2.5 font-bold text-black">حفظ كمسودة</button>
        </form>

        <section className="rounded-2xl border border-brand-gold/15 bg-black/20 p-5 space-y-4">
          <h2 className="text-lg font-bold text-brand-gold">مصادر النشر المعتمدة</h2>
          {sourcesAvailable ? sources.map((s) => <div key={s.id} className="flex items-center justify-between rounded-xl border border-brand-gold/10 bg-black/20 p-3"><div><div className="font-semibold text-brand-cream">{s.name_ar ?? s.name_en ?? "بدون اسم"}</div><div className="text-xs text-brand-cream/40">Authority {s.authority_level}</div></div><span className={`text-xs rounded-full border px-2 py-1 ${s.verified ? 'text-emerald-300 border-emerald-500/20' : 'text-amber-300 border-amber-500/20'}`}>{s.verified ? 'موثّق' : 'غير موثّق'}</span></div>) : <p role="status" className="rounded-xl border border-red-500/20 bg-red-500/5 p-3 text-sm text-brand-cream/60">قائمة المصادر غير متاحة حاليًا بسبب فشل القراءة.</p>}
          {sourcesAvailable && sources.length === 0 && <p className="text-sm text-amber-200">لا توجد مصادر مسجلة حتى الآن.</p>}
          <p className="text-xs leading-6 text-brand-cream/40">لا يمكن نشر مادة إلا بعد اعتمادها وربطها بمصدر موثّق.</p>
        </section>
      </section>

      {itemsAvailable && !(canSetReviewStatus && canPublish && canDelete) && (
        <p className="text-xs leading-6 text-brand-cream/40">تظهر لك فقط الإجراءات التي تسمح بها صلاحيات دورك؛ الإجراءات المخفية محمية أيضًا على الخادم.</p>
      )}

      <AdminCard padded={false}>
        <p className="border-b border-brand-gold/10 px-4 py-2 text-xs text-brand-cream/40">يعرض الجدول أحدث 100 مادة تحديثًا ({itemsAvailable ? countLabel(rows.length, { one: "صف واحد معروض", two: "صفان معروضان", few: "صفوف معروضة", many: "صفًا معروضًا" }) : 'غير متاح'})؛ العدّادات أعلاه أعداد دقيقة لكامل المكتبة.</p>
        <div className="flex flex-wrap items-center gap-3 border-b border-brand-gold/10 px-4 py-3">
          <form method="get" className="flex flex-wrap items-center gap-2">
            <input type="search" name="q" defaultValue={searchQuery} placeholder="بحث في العنوان أو التصنيف" className="rounded-lg border border-brand-gold/15 bg-black/30 p-2 text-sm text-brand-cream" />
            <button className="rounded-lg border border-brand-gold/20 px-3 py-2 text-sm">بحث</button>
          </form>
          <p className="text-xs text-brand-cream/40">{filteredCount === null ? 'عدد النتائج غير متاح' : `${countLabel(filteredCount, { one: "نتيجة واحدة", two: "نتيجتان", few: "نتائج", many: "نتيجة" })}${searchQuery ? ' لهذا البحث' : ''} · صفحة ${currentPage}${totalPages ? ` من ${totalPages}` : ''}`} · العدّادات أعلاه أعداد دقيقة لكامل المكتبة.</p>
          <div className="mr-auto flex items-center gap-2 text-sm">
            {currentPage > 1 && <a className="rounded-lg border border-brand-gold/20 px-3 py-1" href={buildPageHref(currentPage - 1)}>السابق</a>}
            {totalPages === null || currentPage < totalPages ? <a className="rounded-lg border border-brand-gold/20 px-3 py-1" href={buildPageHref(currentPage + 1)}>التالي</a> : null}
          </div>
        </div>
        <AdminTable
          rows={rows}
          unavailable={!itemsAvailable}
          getRowKey={(item) => item.id}
          emptyTitle="لا توجد مواد مسجلة في المكتبة حتى الآن."
          emptyDescription="تظهر المادة هنا بعد حفظها في content_library."
          columns={columns}
        />
      </AdminCard>
    </main>
  );
}
