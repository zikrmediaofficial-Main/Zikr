export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { formatAdminDateTime } from "@/features/admin/lib/format-date";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Container } from "@/components/ui/container";
import { AdminCard } from "@/features/admin/components/ui/admin-card";
import { requireAnyAdminPermission } from "@/features/admin/services/admin";
import { ADMIN_SEARCH_ACCESS_PERMISSIONS, getAdminSearchResultHref } from "@/features/admin/services/admin-search-visibility";
import { searchAdminContent } from "@/features/admin/services/platform";

export const metadata: Metadata = { title: "بحث الإدارة | الأدمن" };

export default async function AdminSearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const profile = await requireAnyAdminPermission(ADMIN_SEARCH_ACCESS_PERMISSIONS);
  const params = await searchParams;
  const query = String(params.q ?? "").trim();
  const searchResult = query
    ? await searchAdminContent(query, profile.role)
    : { items: [], unavailableSources: [] as string[] };
  const results = searchResult.items;
  const partial = searchResult.unavailableSources.length > 0;
  // Arabic counts do not take the singular after 3, and "0 نتيجة" is not a sentence. The old line printed
  // the number and the singular for every count.
  const resultLabel =
    results.length === 0 ? "لا نتائج" : results.length === 1 ? "نتيجة واحدة" : results.length === 2 ? "نتيجتان" : `${results.length} نتائج`;

  return (
    <Container className="py-10 space-y-6" dir="rtl">
      <header>
        <p className="text-xs tracking-[0.2em] text-ink-faint">GLOBAL SEARCH</p>
        <h1 className="mt-2 text-3xl font-bold text-brand-gold">البحث المركزي</h1>
        <p className="mt-2 text-sm leading-7 text-brand-cream/50">بحث موحد داخل مصادر المحتوى المسموح بها حسب صلاحيات حسابك.</p>
      </header>

      <form className="flex gap-2" method="get">
        <input name="q" defaultValue={query} placeholder="ابحث بالعنوان أو المحتوى…" className="min-w-0 flex-1 rounded-xl border border-brand-gold/15 bg-black/20 px-4 py-3 text-sm text-brand-cream outline-none focus:border-brand-gold/40" />
        <button className="rounded-xl border border-brand-gold/25 px-5 py-3 text-sm font-semibold text-brand-gold hover:bg-brand-gold/10" type="submit">بحث</button>
      </form>

      {query && (
        <p className="text-sm text-brand-cream/40">
          نتائج البحث عن: <span className="text-brand-cream/70">{query}</span> — {partial ? "نتائج جزئية" : resultLabel}
        </p>
      )}

      {partial && (
        <AdminCard className="ring-1 ring-amber-400/20">
          <p role="alert" className="text-sm leading-6 text-brand-cream/60">
            تعذر البحث في بعض المصادر: {searchResult.unavailableSources.join("، ")}. النتائج المعروضة جزئية ولا تعني أن هذه المصادر لا تحتوي على تطابقات.
          </p>
        </AdminCard>
      )}

      <div className="space-y-3">
        {results.map((item) => {
          const href = getAdminSearchResultHref(item);
          return (
            <AdminCard
              key={`${item.type}-${item.id}`}
              title={item.title}
              description={`${item.type} · ${item.published ? "منشور" : "مسودة"} · ${item.updated_at ? formatAdminDateTime(item.updated_at, { locale: "ar-EG-u-nu-latn" }) : "—"}`}
              action={
                <Link href={href} className="rounded-lg border border-brand-gold/15 px-3 py-2 text-xs text-brand-gold hover:bg-brand-gold/10">فتح</Link>
              }
            />
          );
        })}
        {query && results.length === 0 && !partial && (
          <AdminCard>
            <p className="py-4 text-center text-sm text-brand-cream/40">لم يتم العثور على نتائج في المصادر التي تم فحصها بنجاح.</p>
          </AdminCard>
        )}
        {query && results.length === 0 && partial && (
          <AdminCard className="ring-1 ring-amber-400/20">
            <p role="status" className="py-4 text-center text-sm text-brand-cream/60">لا توجد نتائج من المصادر المتاحة، وبعض المصادر لم تنجح قراءتها.</p>
          </AdminCard>
        )}
      </div>
    </Container>
  );
}
