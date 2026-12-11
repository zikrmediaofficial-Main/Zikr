import type { Metadata } from "next";
import { Container } from "@/components/ui/container";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { requireAdminPermission } from "@/features/admin/services/admin";
import { destructiveMfaRequired } from "@/features/admin/services/security";
import { AdminStepUp } from "@/features/admin/components/admin-step-up";
import { sanitizeInternalPath } from "@/lib/safe-redirect";

export const metadata: Metadata = { title: "تحقق إضافي | الأدمن" };

export default async function AdminStepUpPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  await requireAdminPermission("admin.access");
  // Read the policy rather than describing it from memory: this page used to announce
  // that destructive-action MFA was enabled while the setting said it was off.
  const mfaRequired = await destructiveMfaRequired();
  const params = await searchParams;
  const candidate = sanitizeInternalPath(params.next);
  const nextPath = candidate === "/admin" || candidate.startsWith("/admin/") ? candidate : "/admin";

  return (
    <Container className="py-16 max-w-xl" dir="rtl">
      <section className="rounded-3xl border border-brand-gold/15 bg-black/20 p-6 md:p-8">
        <p className="text-xs tracking-[0.2em] text-brand-cream/30">STEP-UP AUTHENTICATION</p>
        <h1 className="mt-2 text-2xl font-bold text-brand-gold">
          {mfaRequired ? "تحقق إضافي مطلوب" : "التحقق الإضافي غير مفعّل"}
        </h1>
        {mfaRequired ? (
          <>
            <p className="mt-2 mb-5 text-sm leading-7 text-brand-cream/50">هذا الإجراء يتطلب تحققًا إضافيًا. أكمل رمز تطبيق المصادقة ثم يعود النظام للصفحة المطلوبة.</p>
            <AdminStepUp nextPath={nextPath} />
          </>
        ) : (
          <>
            <p className="mt-2 mb-5 text-sm leading-7 text-brand-cream/50">التحقق الإضافي غير مفعّل على المنصة حاليًا، فلا حاجة إلى أي رمز. يمكنك متابعة العمل من الصفحة المطلوبة.</p>
            <Link href={nextPath} className="inline-flex rounded-xl border border-brand-gold/25 px-4 py-2 text-sm text-brand-gold/80 transition hover:bg-brand-gold/10">
              العودة إلى الصفحة المطلوبة
            </Link>
          </>
        )}
      </section>
    </Container>
  );
}
