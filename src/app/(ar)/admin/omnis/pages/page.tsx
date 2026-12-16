export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { formatAdminDateTime } from "@/features/admin/lib/format-date";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Container } from "@/components/ui/container";
import { AdminCard } from "@/features/admin/components/ui/admin-card";
import { requireAdminPermission } from "@/features/admin/services/admin";
import { PageBlocksView } from "@/features/site-content/components/page-blocks-view";
import { blocksToText, isCustomPagesEnabled } from "@/features/site-content/pages/page-blocks";
import { getCustomPage, getPageVersionBlocks, listCustomPages, listPageVersions, type CustomPage, type CustomPageVersionMeta } from "@/features/site-content/pages/page-store";
import {
  createCustomPageAction,
  publishCustomPageVersionAction,
  saveCustomPageVersionAction,
  unpublishCustomPageAction,
} from "./actions";

export const metadata: Metadata = { title: "منشئ الصفحات والمكونات | ZIKR OMNIS" };

const SAMPLE = "## عنوان القسم\n\nفقرة تعريفية.\n\n> ملاحظة بارزة\n\n- [القرآن الكريم](/quran)\n\n[[ابدأ الآن|/quran]]";

export default async function OmnisPagesPage({ searchParams }: { searchParams: Promise<{ id?: string; ok?: string; error?: string }> }) {
  await requireAdminPermission("system.manage");
  const { id, ok, error } = await searchParams;
  let pages: CustomPage[] = [];
  let loadError: string | null = null;
  try {
    pages = await listCustomPages();
  } catch {
    loadError = "تعذرت قراءة الصفحات. إن لم تُطبَّق ملفات الترحيل بعد فهذا متوقع.";
  }
  const selected = id && !loadError ? await getCustomPage(id).catch(() => null) : null;
  // A failed versions read used to become an empty list, which renders as "this page
  // has no versions" - and an admin reading that would publish a fresh one over a
  // history that does exist. null now means unknown, and the screen says so.
  let versionsUnavailable = false;
  const versions: CustomPageVersionMeta[] = selected
    ? await listPageVersions(selected.id).catch((cause) => {
        console.error("[admin/omnis/pages] version history read failed:", cause);
        versionsUnavailable = true;
        return [];
      })
    : [];
  const latest = versions[0];
  // The list carries numbers and timestamps only; the blocks are read for the one version that
  // opens, which is the latest here.
  const latestBlocks = selected && latest ? await getPageVersionBlocks(selected.id, latest.version) : [];
  const published = selected?.published_version != null ? versions.find((v) => v.version === selected.published_version) : undefined;

  return (
    <Container className="space-y-7 py-8 md:py-10" dir="rtl">
      <header className="space-y-3">
        <Link href="/admin/omnis/studio" className="text-xs text-brand-gold/70 hover:text-brand-gold">← استوديو الموقع والتطبيق</Link>
        <h1 className="text-3xl font-bold text-brand-gold">منشئ الصفحات والمكونات</h1>
        <p className="max-w-4xl text-sm leading-7 text-brand-cream/55">
          صفحات من مكوّنات محددة (عنوان، فقرة، ملاحظة، قائمة روابط، صورة Cloudinary، زر). لا يوجد HTML خام. كل حفظ ينشئ نسخة جديدة، والنشر والتراجع يختاران نسخة موجودة. الصفحات العامة على /p/الرابط ({isCustomPagesEnabled() ? "مفعّلة" : "متوقفة حتى يُضبط CUSTOM_PAGES_ENABLED"}).
        </p>
      </header>

      {ok ? <p role="status" className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3 text-sm text-brand-cream/60">{ok}</p> : null}
      {error ? <p role="alert" className="rounded-xl border border-red-500/25 bg-red-500/10 p-3 text-sm text-brand-cream/60">{error}</p> : null}
      {loadError ? <p role="alert" className="rounded-xl border border-red-500/25 bg-red-500/10 p-3 text-sm text-brand-cream/60">{loadError}</p> : null}

      <section className="grid gap-6 lg:grid-cols-[18rem_1fr]">
        <aside className="space-y-3">
          <h2 className="font-bold text-brand-gold">الصفحات</h2>
          <ul className="space-y-2 text-sm">
            {pages.map((page) => (
              <li key={page.id}>
                <Link href={`/admin/omnis/pages?id=${page.id}`} className="block rounded-xl border border-brand-gold/10 bg-black/15 p-3 hover:border-brand-gold/30">
                  <span className="font-semibold text-brand-cream">{page.title}</span>
                  <span className="mt-1 block font-mono text-xs text-brand-cream/40" dir="ltr">/p/{page.slug}</span>
                  <span className="mt-1 block text-xs text-brand-cream/50">{page.published_version ? `منشورة (نسخة ${page.published_version})` : "مسودة"}</span>
                </Link>
              </li>
            ))}
            {!pages.length && !loadError ? <li className="text-xs text-brand-cream/40">لا توجد صفحات بعد.</li> : null}
          </ul>

          <AdminCard title="صفحة جديدة">
            <form action={createCustomPageAction} className="space-y-2">
              <input name="slug" dir="ltr" placeholder="about-us" required className="w-full rounded-lg border border-brand-gold/15 bg-black/30 px-3 py-2 text-sm" />
              <input name="title" placeholder="العنوان" required maxLength={120} className="w-full rounded-lg border border-brand-gold/15 bg-black/30 px-3 py-2 text-sm" />
              <textarea name="content" defaultValue={SAMPLE} rows={8} required className="w-full rounded-lg border border-brand-gold/15 bg-black/30 px-3 py-2 font-mono text-xs" />
              <button type="submit" className="w-full rounded-xl border border-brand-gold/30 bg-brand-gold/10 px-3 py-2 text-sm font-semibold text-brand-gold">إنشاء كمسودة</button>
            </form>
          </AdminCard>
        </aside>

        <div className="space-y-5">
          {selected && latest ? (
            <>
              <h2 className="text-xl font-bold text-brand-gold">{selected.title} <span className="font-mono text-xs font-normal text-brand-cream/40" dir="ltr">/p/{selected.slug}</span></h2>
              <form action={saveCustomPageVersionAction} className="space-y-2">
                <input type="hidden" name="id" value={selected.id} />
                <label className="block text-xs text-brand-cream/50">المحتوى (آخر نسخة: {latest.version}). الصيغة: ## عنوان، &gt; ملاحظة، - [نص](رابط)، ![وصف](رابط Cloudinary)، [[نص الزر|رابط]]، وأي نص آخر فقرة. افصل المكوّنات بسطر فارغ.</label>
                <textarea name="content" defaultValue={blocksToText(latestBlocks)} rows={14} required className="w-full rounded-lg border border-brand-gold/15 bg-black/30 px-3 py-2 font-mono text-xs" />
                <button type="submit" className="rounded-xl border border-brand-gold/30 bg-brand-gold/10 px-4 py-2 text-sm font-semibold text-brand-gold">حفظ كنسخة جديدة</button>
              </form>

              <AdminCard title="معاينة آخر نسخة (غير منشورة)" className="space-y-2">
                <PageBlocksView blocks={latestBlocks} />
              </AdminCard>

              <section aria-label="النسخ" className="space-y-2">
                <h3 className="text-sm font-bold text-brand-gold">النسخ</h3>
                {versionsUnavailable ? (
                  <p role="alert" className="rounded-xl border border-amber-400/25 bg-amber-400/5 p-3 text-sm leading-7 text-brand-cream/60">
                    تعذّرت قراءة سجل النسخ، فهذه الصفحة لا تعرف الآن ما نُشر منها ولا ما حُفظ. هذا ليس «لا نسخ»: أعد تحميل الصفحة قبل النشر أو التراجع.
                  </p>
                ) : null}
                <ul className="space-y-2 text-sm">
                  {versions.map((v) => (
                    <li key={v.version} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand-gold/10 bg-black/15 p-3">
                      <span>نسخة {v.version} · {formatAdminDateTime(v.created_at, { locale: "ar-EG" })} {selected.published_version === v.version ? "· منشورة" : ""}</span>
                      {selected.published_version !== v.version ? (
                        <form action={publishCustomPageVersionAction}>
                          <input type="hidden" name="id" value={selected.id} />
                          <input type="hidden" name="version" value={v.version} />
                          <button type="submit" className="rounded-lg border border-brand-gold/30 px-3 py-1 text-xs text-brand-gold">{selected.published_version !== null && v.version < selected.published_version ? "تراجع إلى هذه النسخة" : "نشر هذه النسخة"}</button>
                        </form>
                      ) : null}
                    </li>
                  ))}
                </ul>
                {selected.published_version !== null ? (
                  <form action={unpublishCustomPageAction}>
                    <input type="hidden" name="id" value={selected.id} />
                    <button type="submit" className="rounded-xl border border-red-500/30 px-4 py-2 text-sm text-red-200">إلغاء النشر</button>
                  </form>
                ) : null}
                {published ? <p className="text-xs text-brand-cream/40">المنشور حاليًا: نسخة {published.version}.</p> : null}
              </section>
            </>
          ) : (
            <p className="text-sm text-brand-cream/50">اختر صفحة من القائمة أو أنشئ صفحة جديدة.</p>
          )}
        </div>
      </section>
    </Container>
  );
}
