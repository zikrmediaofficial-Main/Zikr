// resource-gate: cost requests=1 bytes=91385
// Measured on production, signed out, with the smoke header on 2026-12-13: 91,385 bytes of
// HTML, 16,382 gzipped, for /en/kids/achievements. Signed out there are no earned badges, so
// a signed-in view of this page is the heavier one.

import { ContentGuide } from "@/components/content/content-guide";
import type { Metadata } from 'next';
import { pageMetadata } from '@/lib/site';
import KidsAchievementsBoard from '@/features/kids/components/kids-achievements-board';
import { getRequestLocale } from '@/lib/i18n/server';

export const dynamic = 'force-static';

export const metadata: Metadata = pageMetadata({
  title: 'إنجازات الأطفال | ذكر',
  description: 'نجوم وشارات ولوحة شرف محلية تشجع الأطفال على التعلم والذكر.',
  path: '/kids/achievements',
});

// The page's own guidance copy, in both languages. Badge names live in the data and carry
// their English beside the Arabic.
const copy = {
  ar: {
    title: 'كيف تعمل إنجازات الأطفال؟',
    intro:
      'لوحة الإنجازات تحول التعلم واللعب إلى أهداف صغيرة قابلة للمتابعة، مع نجوم وشارات بدل المقارنة بين الأطفال.',
    items: [
      'النجوم والشارات مرتبطة بالأنشطة التي ينفذها الطفل داخل عالم ذِكر.',
      'التقدم الشخصي أهم من ترتيب الطفل على الآخرين؛ الهدف هو الاستمرار والتعلم.',
      'قد تظهر بعض الإنجازات بعد اكتمال نشاط أو تسجيل صوتي أو لعب لعبة تدعم هذه الميزة.',
      'الإنجازات ليست شهادة علمية أو حكمًا على مستوى الطفل، بل مؤشر تحفيزي داخل التطبيق.',
    ],
    kidsWorld: 'عالم الأطفال',
    progress: 'متابعة التقدم',
    note: 'يفضل أن يراجع ولي الأمر المحتوى المناسب لعمر الطفل وأن يستخدم الإنجازات كوسيلة تشجيع لا كضغط.',
  },
  en: {
    title: 'How do kids achievements work?',
    intro:
      'The achievements board turns learning and play into small goals a child can follow, with stars and badges instead of comparisons between children.',
    items: [
      'Stars and badges are tied to the activities a child does inside ZIKR Kids.',
      "A child's own progress matters more than their place against others. The point is to keep going and to learn.",
      'Some achievements appear after an activity, a voice recording, or a game that supports the feature is finished.',
      'Achievements are not a certificate and not a judgement of a child. They are an encouraging signal inside the app.',
    ],
    kidsWorld: 'ZIKR Kids',
    progress: 'Progress',
    note: 'A parent should check what suits the child\'s age, and use achievements to encourage rather than to press.',
  },
} as const;

export default async function KidsAchievementsPage() {
  const locale = await getRequestLocale();
  const isEnglish = locale === 'en';
  const text = copy[isEnglish ? 'en' : 'ar'];

  return (
    <>
      <KidsAchievementsBoard />
      <div className="container mx-auto px-4 pb-12">
        <ContentGuide
          locale={isEnglish ? 'en' : 'ar'}
          title={text.title}
          intro={text.intro}
          items={[...text.items]}
          links={[{ label: text.kidsWorld, href: "/kids" }, { label: text.progress, href: "/kids/progress" }]}
          note={text.note}
        />
      </div>
    </>
  );
}
