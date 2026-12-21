// resource-gate: cache none this page reports why a role lookup failed and reads ?reason=, so it
// cannot be a static render. It is noindex and only reached by an admin whose session just failed,
// which is the one moment a fresh render is the entire point.
// resource-gate: cost requests=1 bytes=20000
import type { Metadata } from "next";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Container } from "@/components/ui/container";
import { getRequestLocale } from "@/lib/i18n/server";
import type { Locale } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  return {
    title: locale === "en" ? "Permissions could not be checked | ZIKR" : "تعذّر التحقق من الصلاحيات | ذِكر",
    robots: { index: false, follow: false },
  };
}

/**
 * This page's copy, in both languages.
 *
 * /en/access-unavailable is a generated mirror of this component, so hardcoded Arabic here is an
 * Arabic page inside an English shell - and this is the page an English-speaking admin reaches at
 * the exact moment something already went wrong, which is the worst time to hand them a language
 * they did not choose. The reasons are keyed the same way so a support code stays machine-readable.
 */
const copy = {
  ar: {
    dir: "rtl" as const,
    deniedKicker: "صلاحية غير كافية",
    temporaryKicker: "تحقق مؤقت",
    deniedHeading: "دورك الحالي لا يفتح هذه الصفحة",
    failedHeading: "تعذّر التحقق من صلاحياتك الآن",
    deniedBody:
      "قرأنا دورك بنجاح، وهو لا يحمل الصلاحية التي تحتاجها هذه الصفحة. لم يحدث خطأ ولم يُسحب شيء الآن: هذه صفحة إدارة، وحدودها مكتوبة في الصلاحيات لا في الصفحة.",
    failedBody:
      "لم يتغيّر شيء في حسابك ولم تُسحب أي صلاحية. المشكلة أن اللوحة لم تستطع قراءة بيانات الصلاحيات في هذه اللحظة، ولم تُتخذ أي حماية قرارًا نيابة عنك: لا منح ولا رفض.",
    fallbackReason: "تعذّرت قراءة بيانات الصلاحيات.",
    retry: "إعادة المحاولة",
    profile: "الملف الشخصي",
    support:
      "إن تكرر هذا في كل محاولة، فالسبب عادةً انقطاع قصير في قاعدة البيانات أو تعيين دور لم يُحفظ. الرمز التقني للدعم:",
    reasons: {
      assignment_lookup_failed: "تعذّرت قراءة تعيين دورك في لوحة الإدارة.",
      profile_query_failed: "تعذّرت قراءة ملفك الشخصي.",
      profile_lookup_failed: "لا يوجد ملف شخصي مرتبط بحسابك.",
      auth_lookup_failed: "تعذّر التحقق من جلستك.",
    } as Record<string, string>,
  },
  en: {
    dir: "ltr" as const,
    deniedKicker: "Not enough permission",
    temporaryKicker: "Temporary check",
    deniedHeading: "Your current role cannot open this page",
    failedHeading: "Your permissions could not be checked just now",
    deniedBody:
      "Your role was read successfully, and it does not carry the permission this page needs. Nothing went wrong and nothing was taken away: this is an admin page, and its limits live in the permissions rather than in the page.",
    failedBody:
      "Nothing changed on your account and no permission was removed. The panel could not read the permission data at this moment, and no protection decision was taken on your behalf: neither granted nor refused.",
    fallbackReason: "The permission data could not be read.",
    retry: "Try again",
    profile: "Profile",
    support:
      "If this repeats on every attempt, the cause is usually a short database interruption or a role assignment that was never saved. Support code:",
    reasons: {
      assignment_lookup_failed: "Your role assignment in the admin panel could not be read.",
      profile_query_failed: "Your profile could not be read.",
      profile_lookup_failed: "No profile is linked to your account.",
      auth_lookup_failed: "Your session could not be verified.",
    } as Record<string, string>,
  },
} as const satisfies Record<Locale, unknown>;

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
  const locale = await getRequestLocale();
  const text = copy[locale];
  const params = await searchParams;
  const denied = String(params.reason ?? "") === "denied";
  const permission = String(params.permission ?? "");
  const candidate = String(params.next ?? "");
  const retryPath = candidate === "/admin" || candidate.startsWith("/admin/") ? candidate : "/admin";
  const reason = text.reasons[String(params.reason ?? "")] ?? text.fallbackReason;

  return (
    <Container className="py-12 sm:py-20" dir={text.dir}>
      <section className="mx-auto max-w-2xl rounded-3xl border border-amber-400/25 bg-amber-400/5 p-6 text-center sm:p-10">
        <p className="text-xs tracking-[0.2em] text-amber-200/70">
          {denied ? text.deniedKicker : text.temporaryKicker}
        </p>
        <h1 className="mt-3 text-2xl font-bold text-brand-gold sm:text-3xl">
          {denied ? text.deniedHeading : text.failedHeading}
        </h1>
        {denied ? (
          <>
            <p className="mt-4 text-sm leading-7 text-brand-cream/70">{text.deniedBody}</p>
            {permission ? (
              <p className="mt-2 font-mono text-xs text-brand-cream/55" dir="ltr">
                required: {permission}
              </p>
            ) : null}
          </>
        ) : (
          <>
            <p className="mt-4 text-sm leading-7 text-brand-cream/70">{text.failedBody}</p>
            <p className="mt-2 text-sm leading-7 text-brand-cream/55">{reason}</p>
          </>
        )}

        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <Link
            href={retryPath}
            className="rounded-xl border border-brand-gold/30 bg-brand-gold/10 px-5 py-2.5 text-sm font-semibold text-brand-gold transition hover:bg-brand-gold/15"
          >
            {text.retry}
          </Link>
          <Link
            href="/profile"
            className="rounded-xl border border-brand-gold/15 px-5 py-2.5 text-sm text-brand-cream/70 transition hover:border-brand-gold/30 hover:text-brand-gold"
          >
            {text.profile}
          </Link>
        </div>

        <p className="mt-6 text-xs leading-6 text-brand-cream/40">
          {text.support}{" "}
          <span dir="ltr" className="font-mono">{String(params.reason ?? "unknown")}</span>
        </p>
      </section>
    </Container>
  );
}
