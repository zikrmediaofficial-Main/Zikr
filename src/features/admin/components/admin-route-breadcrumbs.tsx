"use client";

import { LocaleLink as Link } from "@/components/layout/locale-link";
import { usePathname } from "next/navigation";
import type { AdminNavGroup } from "@/features/admin/components/admin-sidebar";

const SPECIAL_LABELS: Record<string, string> = {
  "/admin/security/step-up": "التحقق الإضافي",
};

export function AdminRouteBreadcrumbs({ groups }: { groups: AdminNavGroup[] }) {
  const pathname = usePathname();
  if (!pathname || pathname === "/admin") return null;

  const candidates = groups.flatMap((group) =>
    group.items.map((item) => ({ group, item })),
  );
  const match = candidates
    .filter(({ item }) => pathname === item.href || pathname.startsWith(`${item.href}/`))
    .sort((a, b) => b.item.href.length - a.item.href.length)[0];

  if (!match) return null;

  const isExact = pathname === match.item.href;
  const currentLabel = isExact ? match.item.label : SPECIAL_LABELS[pathname] ?? "تفاصيل";
  const parentItem = isExact ? null : match.item;
  const showParent = Boolean(parentItem && parentItem.href !== pathname && parentItem.href !== "/admin");
  const showGroup = match.group.group !== currentLabel;

  return (
    <nav
      aria-label="مسار التنقل الإداري"
      dir="rtl"
      className="flex flex-wrap items-center gap-2 border-b border-brand-gold/8 px-4 py-3 text-xs text-ink-faint sm:px-6 lg:px-8"
    >
      <Link href="/admin" className="transition hover:text-ink">لوحة الإدارة</Link>
      {showGroup ? (
        <>
          <span aria-hidden="true" className="text-ink">/</span>
          <span className="text-ink-soft">{match.group.group}</span>
        </>
      ) : null}
      {showParent ? (
        <>
          <span aria-hidden="true" className="text-ink">/</span>
          <Link href={parentItem!.href} className="transition hover:text-ink">{parentItem!.label}</Link>
        </>
      ) : null}
      <span aria-hidden="true" className="text-ink">/</span>
      <span className="font-medium text-ink" aria-current="page">{currentLabel}</span>
    </nav>
  );
}
