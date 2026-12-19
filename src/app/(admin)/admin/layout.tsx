import type { Metadata } from "next";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { AdminMobileNav, AdminSidebar, type AdminNavGroup } from "@/features/admin/components/admin-sidebar";
import { requireAdmin } from "@/features/admin/services/admin";
import { hasAdminPermission, type AdminPermission } from "@/features/admin/services/permissions";
import { ADMIN_NAVIGATION } from "@/features/admin/config/navigation";
import { buildSidebarGroups } from "@/features/admin/config/navigation-layout";
import { AdminPageViewTracker } from "@/features/admin/components/admin-page-view-tracker";
import { AdminCommandPalette } from "@/features/admin/components/admin-command-palette";
import { AdminRouteBreadcrumbs } from "@/features/admin/components/admin-route-breadcrumbs";

export const metadata: Metadata = {
  title: "لوحة الإدارة | ذِكرٌ",
  description: "مركز إدارة وتشغيل منصة ذِكرٌ",
  robots: { index: false, follow: false },
  // Installable panel: the browser reads this manifest only on admin pages, so the
  // public site keeps its own manifest and the two installs stay separate.
  manifest: "/admin.webmanifest",
  applicationName: "إدارة ذِكرٌ",
  appleWebApp: {
    capable: true,
    title: "إدارة ذِكرٌ",
    statusBarStyle: "default",
  },
  icons: {
    icon: "/icons/icon-192.png",
    apple: "/icons/icon-192.png",
  },
};

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireAdmin();
  const role = profile.role;

  // ADMIN_NAVIGATION remains the registry; the sidebar layout only groups it for display.
  void ADMIN_NAVIGATION;
  const allowed = (permission: string) => hasAdminPermission(role, permission as AdminPermission);
  // A door stays visible when the door page is allowed or when any child under it is:
  // hiding a door because its own page is denied would hide every child with it, and a
  // role that may open «المصادر» but not «إدارة المحتوى» would lose the way there.
  const visibleGroups: AdminNavGroup[] = buildSidebarGroups()
    .map((group) => ({
      key: group.key,
      group: group.group,
      icon: group.icon,
      items: group.items
        .filter((item) =>
          item.door
            ? allowed(item.permission) || group.items.some((child) => child.parent === item.href && allowed(child.permission))
            : allowed(item.permission),
        )
        .map(({ href, label, icon, door, parent }) => ({
          href,
          label,
          icon,
          ...(door ? { door: true as const } : {}),
          ...(parent ? { parent } : {}),
        })),
    }))
    .filter((group) => group.items.length > 0);

  return (
    <div className="admin-surface flex min-h-screen bg-brand-emeraldDeep" dir="rtl">
      {/* The panel used to inherit the public site's skip link, because it inherited the public
          site's <main>. It has its own main now, so it carries its own. */}
      <a
        href="#main-content"
        className="sr-only z-[100] rounded-md bg-background px-4 py-3 text-foreground focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:outline-none focus:ring-2 focus:ring-primary"
      >
        تخطي إلى المحتوى
      </a>
      <AdminPageViewTracker />
      <AdminSidebar groups={visibleGroups} />
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Not sticky, deliberately. This bar carried `sticky top-0 z-20` while body
            was a scroll container, so it never stuck; when body stopped being one the
            navbar above it began to work, and two elements at top-0 with the navbar at
            z-40 put this bar's top 65px behind it. Restoring the behaviour it has always
            had is the least-change fix. Making the admin bar stack under the navbar is a
            design decision for the admin rebuild, with a frame, not a side effect of a
            CSS fix. */}
        {/* The bar's dark surface used to come from the .admin-surface parent being dark. The
            parent is the paper now (globals.css paints it), so the bar carries its own colour
            instead of relying on a negative-z overlay landing behind someone else's background:
            on paper that overlay painted underneath it and the bar came out pale gold on cream. */}
        <div className="relative border-b border-brand-gold/10 bg-brand-emeraldDeep px-4 py-3">
          {/* Same rule as the public header: keep the blur off the sticky container so fixed
              overlays inside it (the admin quick search) cover the viewport, not the header strip. */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-brand-emeraldDeep/95 backdrop-blur-md" />
          <div className="mx-auto flex max-w-[1800px] items-center justify-between gap-3">
            <div>
              <p className="text-sm font-bold text-brand-gold">مركز إدارة منصة ذِكرٌ</p>
              <p className="text-[11px] text-brand-cream/85">تنقل موحّد · صلاحيات حسب الدور</p>
            </div>
            <div className="flex items-center gap-2">
              <AdminCommandPalette groups={visibleGroups} />
              <div className="hidden rounded-lg border border-brand-gold/10 bg-black/10 px-3 py-1.5 text-right sm:block">
                <p className="text-[10px] text-brand-cream/85">{profile.email ?? "حساب الإدارة"}</p>
                <p className="mt-0.5 text-[11px] font-semibold text-brand-gold">{String(role).replaceAll("_", " ")}</p>
              </div>
              <Link href="/" className="hidden rounded-lg border border-brand-gold/25 px-3 py-1.5 text-xs text-brand-gold/80 transition hover:bg-brand-gold/10 sm:inline-flex">
                عرض الموقع
              </Link>
            </div>
          </div>
        </div>
        <AdminMobileNav groups={visibleGroups} />
        <AdminRouteBreadcrumbs groups={visibleGroups} />
        {/* #main-content is not decoration: globals.css gives the reading surface its ink and
            its paper through this id, and the skip link above lands here. The panel lost the
            public shell's copy of it on 19 Dec, which is why the panel's own main has to be it. */}
        <main id="main-content" tabIndex={-1} className="min-w-0 flex-1">{children}</main>
      </div>
    </div>
  );
}
