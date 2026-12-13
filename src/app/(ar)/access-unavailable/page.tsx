// resource-gate: cache none this page reports why a role lookup failed and reads ?reason=, so it
// cannot be a static render. It is noindex and only reached by an admin whose session just failed,
// which is the one moment a fresh render is the entire point.
// resource-gate: cost requests=1 bytes=20000
import type { Metadata } from "next";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Container } from "@/components/ui/container";

export const metadata: Metadata = {
  title: "تعذّر التحقق من الصلاحيات | ذِكر",
  robots: { index: false, follow: false },
};

const REASONS: Record<string, string> = {
  assignment_lookup_failed: "تعذّرت قراءة تعيين دورك في لوحة الإدارة.",
  profile_query_failed: "تعذّرت قراءة ملفك الشخصي.",
  profile_lookup_failed: "لا يوجد ملف شخصي مرتبط بحسابك.",
  auth_lookup_failed: "تعذّر التحقق من جلستك.",
};

/**
 * صفحة الخطأ الصريحة لتعذّر قراءة الصلاحيات.
 *
 * كانت البوابة تحوّل هذا الفشل إلى /profile?error=admin_permission_required،
 * فيرى المدير الأعلى صندوقًا أحمر بالرمز الخام ويظن أن صلاحيته سُحبت. الفرق
 * كبير: هنا لا قرار وصول اتُّخذ أصلًا، ولا شيء تغيّر في الحساب.
 */
export default async function AccessUnavailablePage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; reason?: string; permission?: string }>;
}) {
  const params = await searchParams;
  const denied = String(params.reason ?? "") === "denied";
  const permission = String(params.permission ?? "");
  const candidate = String(params.next ?? "");
  const retryPath = candidate === "/admin" || candidate.startsWith("/admin/") ? candidate : "/admin";
  const reason = REASONS[String(params.reason ?? "")] ?? "تعذّرت قراءة بيانات الصلاحيات.";

  return (
    <Container className="py-12 sm:py-20" dir="rtl">
      <section className="mx-auto max-w-2xl rounded-3xl border border-amber-400/25 bg-amber-400/5 p-6 text-center sm:p-10">
        <p className="text-xs tracking-[0.2em] text-amber-200/70">{denied ? "صلاحية غير كافية" : "تحقق مؤقت"}</p>
        <h1 className="mt-3 text-2xl font-bold text-brand-gold sm:text-3xl">
          {denied ? "دورك الحالي لا يفتح هذه الصفحة" : "تعذّر التحقق من صلاحياتك الآن"}
        </h1>
        {denied ? (
          <>
            <p className="mt-4 text-sm leading-7 text-brand-cream/70">
              قرأنا دورك بنجاح، وهو لا يحمل الصلاحية التي تحتاجها هذه الصفحة. لم يحدث خطأ ولم يُسحب شيء الآن:
              هذه صفحة إدارة، وحدودها مكتوبة في الصلاحيات لا في الصفحة.
            </p>
            {permission ? (
              <p className="mt-2 font-mono text-xs text-brand-cream/55" dir="ltr">
                required: {permission}
              </p>
            ) : null}
          </>
        ) : (
          <>
            <p className="mt-4 text-sm leading-7 text-brand-cream/70">
              لم يتغيّر شيء في حسابك ولم تُسحب أي صلاحية. المشكلة أن اللوحة لم تستطع قراءة بيانات الصلاحيات في هذه
              اللحظة، ولم تُتخذ أي حماية قرارًا نيابة عنك: لا منح ولا رفض.
            </p>
            <p className="mt-2 text-sm leading-7 text-brand-cream/55">{reason}</p>
          </>
        )}

        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <Link
            href={retryPath}
            className="rounded-xl border border-brand-gold/30 bg-brand-gold/10 px-5 py-2.5 text-sm font-semibold text-brand-gold transition hover:bg-brand-gold/15"
          >
            إعادة المحاولة
          </Link>
          <Link
            href="/profile"
            className="rounded-xl border border-brand-gold/15 px-5 py-2.5 text-sm text-brand-cream/70 transition hover:border-brand-gold/30 hover:text-brand-gold"
          >
            الملف الشخصي
          </Link>
        </div>

        <p className="mt-6 text-xs leading-6 text-brand-cream/40">
          إن تكرر هذا في كل محاولة، فالسبب عادةً انقطاع قصير في قاعدة البيانات أو تعيين دور لم يُحفظ. الرمز
          التقني للدعم: <span dir="ltr" className="font-mono">{String(params.reason ?? "unknown")}</span>
        </p>
      </section>
    </Container>
  );
}
