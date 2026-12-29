"use client";

import { useSearchParams } from "next/navigation";

import { DocumentLocale } from "@/components/layout/document-locale";
import { LanguageProvider } from "@/components/layout/language-provider";
import { isEnglishPath } from "@/lib/i18n/paths";
import { LoginPage } from "@/features/auth/components/login-page";

/**
 * Which language the sign-in form speaks, decided in the browser.
 *
 * The page itself is static so the asset layer can answer it (see page.tsx). Everything that
 * depends on the query string therefore has to happen here: `lang` wins when it is given, and
 * otherwise an English `next` means the reader came from an English page and should get an English
 * form and land back where they started. That is the same rule the server applied before, moved
 * across without changing it.
 *
 * `next` is not used here beyond that decision: LoginPage already reads it for its hidden field
 * and its Google button, so this component only decides the wrapper.
 */
export function LoginLocaleGate() {
  const params = useSearchParams();
  const lang = params.get("lang");
  const next = params.get("next");
  const english = lang === "en" || (lang === null && isEnglishPath(next));

  if (!english) return <LoginPage />;

  return (
    <LanguageProvider overrideLocale="en">
      <DocumentLocale locale="en" />
      <LoginPage />
    </LanguageProvider>
  );
}
