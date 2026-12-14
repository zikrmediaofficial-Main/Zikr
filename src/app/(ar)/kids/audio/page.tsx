import { ContentGuide } from "@/components/content/content-guide";
import type { Metadata } from 'next';
import { pageMetadata } from '@/lib/site';
import KidsAudioHub from '@/features/kids/components/kids-audio-hub';
import { getRequestLocale } from '@/lib/i18n/server';

export const dynamic = 'force-static';

export const metadata: Metadata = pageMetadata({
  title: 'صوتيات الأطفال | ذكر',
  description: 'قصص وأناشيد وأذكار صوتية للأطفال مع تسجيل محلي آمن.',
  path: '/kids/audio',
});

const copy = {
  ar: {
    title: 'مكتبة صوتيات الأطفال',
    intro: 'مساحة مخصصة للقصص والأناشيد والأذكار الصوتية المناسبة للأنشطة التعليمية في قسم الأطفال.',
    items: [
      'يمكن تشغيل المادة الصوتية أثناء النشاط أو الاستماع المنفصل دون الحاجة إلى فتح صفحة اللعبة نفسها.',
      'تسجيلات الطفل، عندما تكون الميزة متاحة، موجهة للتدريب والمتابعة وليست منشورة للعامة تلقائيًا.',
      'يفضل استخدام الصوتيات كجزء من نشاط قصير ومتكرر بدل تشغيل المحتوى بلا هدف تعليمي.',
      'توفر الصوتيات يعتمد على الأصول الصوتية التي تم اعتمادها وإضافتها إلى قاعدة المحتوى.',
    ],
    games: 'ألعاب الأطفال',
    adventures: 'مغامرات ذِكر',
    note: 'لا نضيف مواد صوتية غير موثقة إلى المكتبة. عند غياب أصل صوتي معتمد، تعرض الواجهة حالة عدم التوفر بدل رابط وهمي.',
  },
  en: {
    title: 'The kids audio library',
    intro: 'A space for stories, nasheeds and audio adhkar that suit the learning activities in ZIKR Kids.',
    items: [
      'Audio can play during an activity, or on its own, without opening the game page.',
      "A child's recordings, where the feature is available, are for practice and follow-up. They are not published automatically.",
      'Use the audio as part of a short activity you repeat, rather than playing it with no learning aim.',
      'What is available depends on the audio assets that have been approved and added to the content base.',
    ],
    games: 'Kids games',
    adventures: 'ZIKR adventures',
    note: 'We do not add undocumented audio to the library. When no approved asset exists, the page shows an unavailable state instead of a link that goes nowhere.',
  },
} as const;

export default async function KidsAudioPage() {
  const locale = await getRequestLocale();
  const isEnglish = locale === 'en';
  const text = copy[isEnglish ? 'en' : 'ar'];

  return (
    <>
      <KidsAudioHub />
      <div className="container mx-auto px-4 pb-12">
        <ContentGuide
          locale={isEnglish ? 'en' : 'ar'}
          title={text.title}
          intro={text.intro}
          items={[...text.items]}
          links={[{ label: text.games, href: "/kids/games" }, { label: text.adventures, href: "/kids/adventures" }]}
          note={text.note}
        />
      </div>
    </>
  );
}
