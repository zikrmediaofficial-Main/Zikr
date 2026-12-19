import type { ReactNode } from "react";
import { AdminMobileNav, AdminSidebar, type AdminNavGroup } from "@/features/admin/components/admin-sidebar";
import { buildSidebarGroups } from "@/features/admin/config/navigation-layout";

/**
 * هيكل اللوحة كما يُرسم في الإنتاج، بلا جلسة وبلا قراءة.
 *
 * الأشرطة والأزرار هنا هي نفس مكوّنات اللوحة (AdminSidebar وAdminMobileNav)،
 * والمجموعات تأتي من نفس ملف التخطيط، فلا ينفصل الفريم عن الشاشة التي يصفها.
 * الشريط العلوي يقول «معاينة» بلفظه، حتى لا يُقرأ الفريم كأنه اللوحة الحقيقية.
 */
export function adminPreviewGroups(): AdminNavGroup[] {
  return buildSidebarGroups().map((group) => ({
    key: group.key,
    group: group.group,
    icon: group.icon,
    items: group.items.map(({ href, label, icon, door, parent }) => ({
      href,
      label,
      icon,
      ...(door ? { door: true as const } : {}),
      ...(parent ? { parent } : {}),
    })),
  }));
}

export function AdminPreviewShell({ children }: { children: ReactNode }) {
  const groups = adminPreviewGroups();
  return (
    // #main-content هو الشرط الذي يجعل .admin-surface يرسم الورق (f3ecdd) بدل الخلفية
    // الداكنة: القاعدة في globals.css مقيّدة به، وفي الإنتاج يوفّره SiteShell.
    <div id="main-content">
    <div className="admin-surface flex min-h-screen bg-brand-emeraldDeep" dir="rtl">
      <AdminSidebar groups={groups} />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="border-b border-brand-gold/10 px-4 py-3">
          <div className="mx-auto flex max-w-[1800px] flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-bold text-brand-gold">مركز إدارة منصة ذِكرٌ</p>
              <p className="text-[11px] text-brand-cream/85">تنقل موحّد · صلاحيات حسب الدور</p>
            </div>
            <div className="flex items-center gap-2">
              <span className="rounded-full border border-amber-400/40 bg-amber-400/10 px-3 py-1 text-[10px] text-amber-200">
                معاينة · بيانات وهمية
              </span>
              <div className="hidden rounded-lg border border-brand-gold/10 bg-black/10 px-3 py-1.5 text-right sm:block">
                <p className="text-[10px] text-brand-cream/85">admin-sweep@zikrmediaofficial.dpdns.org</p>
                <p className="mt-0.5 text-[11px] font-semibold text-brand-gold">super admin</p>
              </div>
            </div>
          </div>
        </div>
        <AdminMobileNav groups={groups} />
        <main className="min-w-0 flex-1">{children}</main>
      </div>
    </div>
    </div>
  );
}
