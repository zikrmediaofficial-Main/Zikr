'use client';

import { ContentGuide } from "@/components/content/content-guide";
import { useLanguage } from "@/components/layout/language-provider";

import { TasbeehPage } from '@/features/tasbeeh/components/tasbeeh-page';

// Our own guidance copy about the tool, in both languages. The guide's fourth point is a
// statement about how the platform sources a virtue, not a ruling, and it is worded the same
// way in English.
const copy = {
  ar: {
    title: "استخدام المسبحة الإلكترونية",
    intro: "المسبحة أداة للعد والمراجعة اليومية، وليست مرجعًا يحدد عددًا شرعيًا من تلقاء نفسه.",
    items: [
      "اختر الذكر والعدد المستهدف وفق المحتوى الموثق أو العادة التي تريد متابعتها.",
      "استخدم العدّاد كوسيلة مساعدة على التركيز، مع إمكانية إعادة ضبط الجولة وبدء جلسة جديدة.",
      "لا تُبنى فضيلة الذكر في المنصة على الرقم وحده؛ النص والمصدر هما الأساس عند ذكر فضيلة مخصوصة.",
      "يمكن دمج المسبحة مع الأذكار اليومية أو بعد الصلاة بدل استخدامها كصفحة منفصلة بلا سياق.",
    ],
    adhkar: "الأذكار",
    quran: "القرآن",
    note: "هذه الصفحة أداة تقنية للعد. أي نص يذكر فضلًا خاصًا أو عددًا محددًا يحتاج إلى مصدر ديني واضح.",
  },
  en: {
    title: "Using the digital tasbeeh",
    intro: "The tasbeeh is a tool for counting and for keeping up a daily habit. It is not a reference that sets a religious count on its own.",
    items: [
      "Choose the dhikr and the target count from documented content, or from the habit you want to keep.",
      "Use the counter as an aid to focus. You can reset the round and start a new session.",
      "On this platform a dhikr's virtue is never built on the number alone: the text and its source are the basis whenever a particular virtue is mentioned.",
      "The tasbeeh can sit alongside your daily adhkar or your post-prayer adhkar rather than being a page on its own with no context.",
    ],
    adhkar: "Adhkar",
    quran: "The Quran",
    note: "This page is a technical counting tool. Any text that mentions a particular virtue or a specific number needs a clear religious source.",
  },
} as const;

export default function Page() {
  const { isEnglish } = useLanguage();
  const text = copy[isEnglish ? 'en' : 'ar'];

  return (
    <>
      <TasbeehPage />
      <div className="container mx-auto px-4 pb-12">
        <ContentGuide
          locale={isEnglish ? 'en' : 'ar'}
          title={text.title}
          intro={text.intro}
          items={[...text.items]}
          links={[
            { label: text.adhkar, href: "/adhkar" },
            { label: text.quran, href: "/quran" },
          ]}
          note={text.note}
        />
      </div>
    </>
  );
}
