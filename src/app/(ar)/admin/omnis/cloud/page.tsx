export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Container } from "@/components/ui/container";
import { requireAdminPermission } from "@/features/admin/services/admin";
import { buildCloudServiceChecks, buildDatabaseConnectionCheck, isSupabaseConfigured, type ServiceCheck, type ServiceStatus } from "@/features/admin/omnis/cloud-services";
import { assertSupabaseConnection } from "@/lib/supabase/server";
import { AdminCard, AdminCardGrid } from "@/features/admin/components/ui/admin-card";

import { AdminPageHeader } from "@/features/admin/components/ui/admin-page-header";
export const metadata: Metadata = { title: "مركز الخدمات السحابية | ZIKR OMNIS" };

const STATUS_LABEL: Record<ServiceStatus, string> = {
  ok: "مضبوط",
  missing: "ناقص",
  invalid: "قيمة غير صالحة",
  unreadable: "تعذّرت القراءة",
};

const STATUS_CLASS: Record<ServiceStatus, string> = {
  ok: "text-emerald-200/90",
  missing: "text-red-200/85",
  invalid: "text-amber-200/85",
  unreadable: "text-amber-200/85",
};

export default async function OmnisCloudPage() {
  await requireAdminPermission("system.read");
  const checks = buildCloudServiceChecks(process.env);

  const configured = isSupabaseConfigured(process.env);
  let reachable = false;
  let connectionError: string | null = null;
  if (configured) {
    try {
      reachable = (await assertSupabaseConnection()) === true;
    } catch (error) {
      connectionError = error instanceof Error ? error.message : String(error);
    }
  }
  const connection: ServiceCheck = buildDatabaseConnectionCheck({ configured, reachable, error: connectionError });
  const rows = [...checks, connection];

  return (
    <Container className="space-y-7 py-8 md:py-10" dir="rtl">
      <AdminPageHeader
      back={{ href: "/admin/omnis", label: "OMNIS" }}
      title="مركز الخدمات السحابية"
      description={<>حالة تشغيل المنصة على Cloudflare Workers وSupabase والتخزين، للقراءة فقط. تُعرض حالة الإعداد ومعرّفات غير سرية فقط، ولا تُعرض أي قيم سرية. «ناقص» تعني أن الإعداد غير موجود، و«قيمة غير صالحة» تعني أنه موجود لكن لا يُقرأ، و«تعذّرت القراءة» تعني أن الفحص نفسه لم يكتمل. لا تغييرات من هنا. حالة GitHub وسير العمل في صفحة الصحة، والفروع وطلبات الدمج في مركز تطوير الكود.</>}
/>
      <AdminCardGrid columns={2}>
        {rows.map((check) => (
          <AdminCard key={check.key} title={check.label} description={<span dir="auto">{check.detail}</span>}>
            <p className={`text-sm font-semibold ${STATUS_CLASS[check.status]}`}>{STATUS_LABEL[check.status]}</p>
          </AdminCard>
        ))}
      </AdminCardGrid>
    </Container>
  );
}
