import { LocaleLink as Link } from "@/components/layout/locale-link";
import { ADMIN_MODULES } from "@/features/admin/config/modules";

export function AdminBreadcrumbs({ current, parentHref = "/admin" }: { current: string; parentHref?: string }) {
  const parent = ADMIN_MODULES.find((module) => module.basePath === parentHref);
  return (
    <nav aria-label="مسار التنقل الإداري" dir="rtl" className="mb-4 flex flex-wrap items-center gap-2 text-xs text-ink-faint">
      <Link href="/admin" className="transition hover:text-ink">لوحة الإدارة</Link>
      {parent && parent.basePath !== "/admin" ? <><span aria-hidden="true" className="text-ink">/</span><Link href={parent.basePath} className="transition hover:text-ink">{parent.label}</Link></> : null}
      <span aria-hidden="true" className="text-ink">/</span>
      <span className="text-ink" aria-current="page">{current}</span>
    </nav>
  );
}
