import type { ReactNode } from "react";
import "../globals.css";
import { amiri, notoNaskhArabic, notoSansArabic } from "@/components/layout/root-document";
import { getChromeSettings } from "@/features/site-content/services/site-content";
import { buildThemeCss, parseSiteExperience } from "@/lib/omnis/site-experience";

/**
 * جذر منفصل لصفحات المعاينة التي تُرسم منها الفريمات.
 *
 * السبب: صفحات المعاينة داخل (ar) ترث SiteShell، فيظهر شريط الموقع العام وشريط
 * تثبيت التطبيق داخل فريم لوحة الإدارة، والقصّ حولهما حلّ مؤقت يصبح دائمًا.
 *
 * ويأخذ نفس متغيّرات الثيم التي يبنيها RootDocument، لأن ألوان اللوحة (الورق
 * والبطاقات) تأتي من تلك المتغيّرات: بلا الثيم يُرسم الشريط الجانبي شفافًا فوق
 * خلفية داكنة، وهو فريم لا يشبه الشاشة.
 *
 * لا يُشحن للعامة: الصفحة تحته تُرجع 404 خارج بيئة التطوير.
 */
export default async function PreviewRootLayout({ children }: { children: ReactNode }) {
  const themeCss = buildThemeCss(parseSiteExperience((await getChromeSettings()).site_experience).colors);

  return (
    <html
      lang="ar"
      dir="rtl"
      className={`bg-[var(--paper,#fbf7ef)] ${notoNaskhArabic.variable} ${notoSansArabic.variable} ${amiri.variable}`}
      suppressHydrationWarning
    >
      <head>{themeCss ? <style dangerouslySetInnerHTML={{ __html: themeCss }} /> : null}</head>
      <body
        className={[
          "font-arabic antialiased",
          notoNaskhArabic.variable,
          notoSansArabic.variable,
          amiri.variable,
        ].join(" ")}
      >
        {children}
      </body>
    </html>
  );
}
