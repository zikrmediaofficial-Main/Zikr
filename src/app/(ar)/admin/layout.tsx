import type { Metadata } from "next";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { AdminMobileNav, AdminSidebar, type AdminNavGroup } from "@/features/admin/components/admin-sidebar";
import { requireAdmin } from "@/features/admin/services/admin";
import { SERVER_AUTH_MARKER_ID, serializeServerAuthIdentity } from "@/lib/auth/server-auth-marker";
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
  const visibleGroups: AdminNavGroup[] = buildSidebarGroups()
    .map((group) => ({
      key: group.key,
      group: group.group,
      icon: group.icon,
      items: group.items
        .filter((item) => hasAdminPermission(role, item.permission as AdminPermission))
        .map(({ href, label, icon, caption }) => ({ href, label, icon, ...(caption ? { caption } : {}) })),
    }))
    .filter((group) => group.items.length > 0);

  return (
    <div className="admin-surface flex min-h-screen bg-brand-emeraldDeep" dir="rtl">
      {/* The identity this layout already resolved, for the client shell to use instead of reading
          the session again. AuthStateProvider reads it and skips its Supabase import; see
          src/lib/auth/server-auth-marker.ts for the measurement and the rules. */}
      <script
        id={SERVER_AUTH_MARKER_ID}
        type="application/json"
        // Server-authored JSON with no user input in it, and the values are escaped by JSON.stringify.
        dangerouslySetInnerHTML={{
          __html: serializeServerAuthIdentity({
            id: profile.id,
            email: profile.email ?? null,
            isAdmin: true,
          }),
        }}
      />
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
        <div className="border-b border-brand-gold/10 px-4 py-3">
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
        <main className="min-w-0 flex-1">{children}</main>
      </div>
    </div>
  );
}
