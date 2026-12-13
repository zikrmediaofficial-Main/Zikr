'use client';

import { ContentGuide } from "@/components/content/content-guide";
import { useLanguage } from "@/components/layout/language-provider";
import { t } from "@/lib/i18n/messages";

import { TasbeehPage } from '@/features/tasbeeh/components/tasbeeh-page';

export default function Page() {
  const { locale } = useLanguage();
  return (
    <>
      <TasbeehPage />
      <div className="container mx-auto px-4 pb-12">
        <ContentGuide
          title={t(locale, "tasbeeh.page.guide-title")}
          intro={t(locale, "tasbeeh.page.guide-intro")}
          items={[
            t(locale, "tasbeeh.page.guide-1"),
            t(locale, "tasbeeh.page.guide-2"),
            t(locale, "tasbeeh.page.guide-3"),
            t(locale, "tasbeeh.page.guide-4"),
          ]}
          links={[
            { label: t(locale, "tasbeeh.page.link-adhkar"), href: "/adhkar" },
            { label: t(locale, "tasbeeh.page.link-quran"), href: "/quran" },
          ]}
          note={t(locale, "tasbeeh.page.guide-note")}
        />
      </div>
    </>
  );
}
