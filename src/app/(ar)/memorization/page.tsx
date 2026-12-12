import { Card } from '@/components/ui/card';
import { Container } from '@/components/ui/container';
import { Button } from '@/components/ui/button';
import { getMemorizationPlans } from '@/features/site-content/services/site-content';
import { VoiceRecorder } from './voice-recorder';
import { ProgressTracker } from './progress-tracker';
import { getMemorizationProgress } from './actions';

export const dynamic = 'force-dynamic';

import { pageMetadata } from '@/lib/site';
import { getRequestLocale } from '@/lib/i18n/server';

export const metadata = pageMetadata({
  title: 'حفظ القرآن',
  description: 'خطط عملية لحفظ القرآن الكريم ومراجعته مع متابعة التقدم والتسجيل الصوتي للتسميع.',
  path: '/memorization',
  noindex: true,
});

const plans = {
  ar: [
    { title: 'ورد يومي للحفظ', cadence: 'يومي', target: '5 آيات أو نصف صفحة', tajweed: 'تصحيح المخارج والمدود قبل الانتقال.' },
    { title: 'مراجعة أسبوعين', cadence: 'كل أسبوعين', target: 'مراجعة ما سبق + اختبار أكمل', tajweed: 'تسجيل صوتي ومراجعة الغنة والقلقلة.' },
    { title: 'تثبيت الحفظ', cadence: '3 مرات أسبوعيًا', target: 'تسميع بلا نظر', tajweed: 'بطء في التلاوة مع علامات الوقف.' },
  ],
  en: [
    { title: 'A daily portion to memorise', cadence: 'Daily', target: '5 verses or half a page', tajweed: 'Correct the points of articulation and the elongations before moving on.' },
    { title: 'A two-week review', cadence: 'Every two weeks', target: 'Review what came before, then a fill-in-the-gap test', tajweed: 'Record yourself and check the nasalisation and the qalqalah.' },
    { title: 'Settling what you have memorised', cadence: 'Three times a week', target: 'Recite from memory without looking', tajweed: 'Recite slowly, observing the stopping marks.' },
  ],
} as const;

// The page's own copy. Plan titles and notes entered by an admin are that plan's own words and
// stay as the admin wrote them.
const copy = {
  ar: {
    heading: 'الحفظ والتسميع بالتجويد',
    intro:
      'اختار ورد يومي أو خطة أسبوعين، جاوب على أسئلة أكمل، وسجّل تسميعك صوتيًا ليتم تقييم الحفظ والتجويد عبر خدمة الذكاء الاصطناعي عند إرسال التسجيل.',
    openMushaf: 'فتح المصحف',
    cadence: 'التكرار',
    adminPortion: 'ورد مخصص من الأدمن',
    adminFollowUp: 'متابعة حفظ وتجويد.',
    progressTitle: 'متابعة تقدمك في الحفظ',
    voiceTitle: 'تسميع فويس وتقييم فوري',
    questionsTitle: 'أسئلة متابعة سريعة',
    questions: [
      'أكمل الآية التالية من غير نظر، ثم قارنها بالمصحف.',
      'حدد موضع المد اللازم أو الغنة في ورد اليوم.',
      'سجّل دقيقة واحدة بترتيل هادئ وراجع الوقف والابتداء.',
    ],
  },
  en: {
    heading: 'Memorisation and recitation, with tajweed',
    intro:
      'Pick a daily portion or a two-week plan, answer the fill-in-the-gap questions, and record your recitation so the memorisation and tajweed can be assessed when you send the recording.',
    openMushaf: 'Open the mushaf',
    cadence: 'Repeats',
    adminPortion: 'A portion set by the admin',
    adminFollowUp: 'Keep up the memorisation and the tajweed.',
    progressTitle: 'Your memorisation progress',
    voiceTitle: 'Recite by voice, assessed straight away',
    questionsTitle: 'Quick follow-up questions',
    questions: [
      'Finish the next verse without looking, then check it against the mushaf.',
      'Find the obligatory elongation or the nasalisation in today\'s portion.',
      'Record one minute of calm recitation and go over where you stopped and started.',
    ],
  },
} as const;

export default async function MemorizationPage() {
  const locale = await getRequestLocale();
  const isEnglish = locale === 'en';
  const text = copy[isEnglish ? 'en' : 'ar'];
  const adminPlans = await getMemorizationPlans();
  const { entries, loggedIn } = await getMemorizationProgress();
  const visiblePlans = adminPlans.length ? adminPlans.map((plan) => ({
    title: plan.title,
    cadence: plan.cadence,
    target: plan.target_ref ?? text.adminPortion,
    tajweed: plan.tajweed_focus ?? plan.prompt ?? text.adminFollowUp,
  })) : plans[isEnglish ? 'en' : 'ar'];

  return <Container className={`space-y-8 py-10 ${isEnglish ? 'text-left' : 'text-right'}`}>
    <section className='space-y-3'>
      <h1 className='text-3xl font-bold text-brand-gold'>{text.heading}</h1>
      <p className='max-w-3xl leading-8 arabic-muted'>{text.intro}</p>
      <Button href='/quran'>{text.openMushaf}</Button>
    </section>

    <section className='grid gap-4 md:grid-cols-3'>
      {visiblePlans.map((plan) => <Card key={plan.title} className='space-y-3'>
        <h2 className='text-xl text-brand-gold'>{plan.title}</h2>
        <p className='text-sm arabic-muted'>{text.cadence}: {plan.cadence}</p>
        <p className='leading-7'>{plan.target}</p>
        <p className='text-sm leading-6 arabic-muted'>{plan.tajweed}</p>
      </Card>)}
    </section>

    <Card className='space-y-4'>
      <h2 className='text-2xl text-brand-gold'>{text.progressTitle}</h2>
      <ProgressTracker initialEntries={entries} loggedIn={loggedIn} />
    </Card>

    <Card className='space-y-4'>
      <h2 className='text-2xl text-brand-gold'>{text.voiceTitle}</h2>
      <VoiceRecorder />
    </Card>

    <Card className='space-y-3'>
      <h2 className='text-2xl text-brand-gold'>{text.questionsTitle}</h2>
      <ul className='list-inside list-disc space-y-2 leading-8 arabic-muted'>
        {text.questions.map((question) => <li key={question}>{question}</li>)}
      </ul>
    </Card>
  </Container>;
}
