import { DocumentLocale } from "@/components/layout/document-locale";
import { LoginPage } from "@/features/auth/components/login-page";
import { LanguageProvider } from "@/components/layout/language-provider";
import { PRODUCTION_URL } from "@/lib/site";
import { isEnglishPath } from "@/lib/i18n/paths";
import { headers } from "next/headers";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

type LoginPageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

/**
 * The login form speaks the language the visitor came from.
 *
 * /auth is Arabic-only in the URL tree (there is no /en/auth/login to generate), so the
 * path cannot carry the locale here. The page reads it from the `next` path the guard
 * put in the query, or from an explicit `lang`, and pins the form to it: an English
 * reader who follows "Sign in" from /en/favorites gets an English form and lands back on
 * /en/favorites afterwards, instead of an Arabic form on the way to an English page.
 */
/**
 * The login page sits in the Arabic tree, so its metadata comes from the auth layout and
 * said «الحساب» even when the form inside was English: an English sign-in page with an
 * Arabic tab title. Read the same next/lang the form reads and answer in that language.
 */
export async function generateMetadata({ searchParams }: LoginPageProps): Promise<Metadata> {
  const params = searchParams ? await searchParams : {};
  const lang = typeof params.lang === "string" ? params.lang : null;
  const next = typeof params.next === "string" ? params.next : null;
  const english = lang === "en" || (lang === null && isEnglishPath(next));
  if (!english) {
    return { title: "تسجيل الدخول | ZIKR", description: "تسجيل الدخول وإنشاء حساب في منصة ZIKR." };
  }
  return {
    title: "Sign in | ZIKR",
    description: "Sign in to or create an account on ZIKR.",
  };
}

export default async function Page({ searchParams }: LoginPageProps) {
  const params = searchParams ? await searchParams : {};
  const requestHeaders = await headers();
  const forwardedHost =
    requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host") ?? "";
  const requestHost = forwardedHost.split(",")[0].trim().split(":")[0].toLowerCase();
  const canonicalHost = new URL(PRODUCTION_URL).hostname.toLowerCase();

  if (
    process.env.VERCEL_ENV === "production" &&
    requestHost.endsWith(".vercel.app") &&
    requestHost !== canonicalHost
  ) {
    const canonicalLogin = new URL("/auth/login", PRODUCTION_URL);
    for (const [key, value] of Object.entries(params)) {
      if (typeof value === "string") canonicalLogin.searchParams.set(key, value);
      else if (Array.isArray(value)) {
        for (const item of value) canonicalLogin.searchParams.append(key, item);
      }
    }
    redirect(canonicalLogin.toString());
  }

  const lang = typeof params.lang === "string" ? params.lang : null;
  const next = typeof params.next === "string" ? params.next : null;
  const english = lang === "en" || (lang === null && isEnglishPath(next));

  if (!english) return <LoginPage />;

  return (
    <LanguageProvider overrideLocale="en">
      <DocumentLocale locale="en" />
      <LoginPage />
    </LanguageProvider>
  );
}
