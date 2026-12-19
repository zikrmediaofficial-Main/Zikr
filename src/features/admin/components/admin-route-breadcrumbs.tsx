"use client";

import { LocaleLink as Link } from "@/components/layout/locale-link";
import { usePathname } from "next/navigation";
import type { AdminNavGroup } from "@/features/admin/components/admin-sidebar";
import { buildAdminRouteTrail } from "@/features/admin/config/route-trail";

const SPECIAL_LABELS: Record<string, string> = {
  "/admin/security/step-up": "التحقق الإضافي",
};

/**
 * The way back, and the trail behind it.
 *
 * The back control is not conditional: it renders on every admin page but the home, including
 * the deep pages that match no sidebar item, which previously had no route home at all.
 */
export function AdminRouteBreadcrumbs({ groups }: { groups: AdminNavGroup[] }) {
  const pathname = usePathname();
  const trail = buildAdminRouteTrail(pathname, groups, SPECIAL_LABELS);
  if (!trail) return null;

  return (
    <nav
      aria-label="مسار التنقل الإداري"
      dir="rtl"
      className="flex flex-wrap items-center gap-2 border-b border-brand-gold/8 px-4 py-2.5 text-xs text-ink-faint sm:px-6 lg:px-8"
    >
      <Link
        href={trail.backHref}
        aria-label={trail.backLabel}
        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-brand-gold/25 bg-brand-gold/10 px-3 py-1.5 text-xs font-semibold text-brand-gold transition hover:bg-brand-gold/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-gold"
      >
        <span aria-hidden="true">→</span>
        {trail.backLabel}
      </Link>
      {trail.group ? (
        <>
          <span aria-hidden="true" className="text-ink">/</span>
          <span className="text-ink-soft">{trail.group}</span>
        </>
      ) : null}
      {trail.parent ? (
        <>
          <span aria-hidden="true" className="text-ink">/</span>
          <Link href={trail.parent.href} className="transition hover:text-ink">{trail.parent.label}</Link>
        </>
      ) : null}
      {trail.current ? (
        <>
          <span aria-hidden="true" className="text-ink">/</span>
          <span className="font-medium text-ink" aria-current="page">{trail.current}</span>
        </>
      ) : null}
    </nav>
  );
}
