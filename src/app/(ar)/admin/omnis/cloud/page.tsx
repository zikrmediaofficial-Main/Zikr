export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Container } from "@/components/ui/container";
import { requireAdminPermission } from "@/features/admin/services/admin";
import { buildCloudServiceChecks, buildDatabaseConnectionCheck, type ServiceCheck, type ServiceStatus } from "@/features/admin/omnis/cloud-services";
import { assertSupabaseConnection } from "@/lib/supabase/server";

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
  await requireAdminPermission("system.manage");
  const checks = buildCloudServiceChecks(process.env);

  const configured = Boolean(
    (process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL)?.trim() &&
      (process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)?.trim(),
  );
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
      <header className="space-y-3">
        <Link href="/admin/omnis" className="text-xs text-brand-gold/70 hover:text-brand-gold">← OMNIS</Link>
        <h1 className="text-3xl font-bold text-brand-gold">مركز الخدمات السحابية</h1>
        <p className="max-w-4xl text-sm leading-7 text-brand-cream/55">
          حالة تشغيل المنصة على Cloudflare Workers وSupabase والتخزين، للقراءة فقط. تُعرض حالة الإعداد ومعرّفات غير سرية فقط، ولا تُعرض أي قيم سرية. «ناقص» تعني أن الإعداد غير موجود، و«قيمة غير صالحة» تعني أنه موجود لكن لا يُقرأ، و«تعذّرت القراءة» تعني أن الفحص نفسه لم يكتمل. لا تغييرات من هنا. حالة GitHub وسير العمل في صفحة الصحة، والفروع وطلبات الدمج في مركز تطوير الكود.
        </p>
      </header>
      <ul className="grid gap-3 sm:grid-cols-2">
        {rows.map((check) => (
          <li key={check.key} className="rounded-2xl border border-brand-gold/10 bg-black/15 p-4 text-sm">
            <p className="font-semibold text-brand-cream">{check.label}</p>
            <p className={STATUS_CLASS[check.status]}>{STATUS_LABEL[check.status]}</p>
            <p className="mt-1 text-xs text-brand-cream/50" dir="auto">{check.detail}</p>
          </li>
        ))}
      </ul>
    </Container>
  );
}
