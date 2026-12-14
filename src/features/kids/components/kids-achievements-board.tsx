'use client';

import { LocaleLink as Link } from "@/components/layout/locale-link";
import { useEffect, useMemo, useState } from 'react';
import { LockKeyhole, ShieldCheck, Star, Trophy } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Container } from '@/components/ui/container';
import {
  EMPTY_KIDS_PROGRESS,
  getEarnedKidsAchievements,
  KIDS_ACHIEVEMENTS,
  type KidsProgress,
} from '@/features/kids/data/audio';
import { readKidsProgress } from '@/features/kids/data/audio-client';
import { useLanguage } from '@/components/layout/language-provider';

type HonorLevel = {
  title: string;
  titleEn: string;
  minimumStars: number;
  description: string;
  descriptionEn: string;
};

const HONOR_LEVELS: HonorLevel[] = [
  { title: 'بذرة الخير', titleEn: 'A seed of good', minimumStars: 0, description: 'ابدأ بخطوة صغيرة كل يوم.', descriptionEn: 'Start with one small step every day.' },
  { title: 'صديق الذكر', titleEn: 'A friend of dhikr', minimumStars: 5, description: 'تجمع النجوم بالاستماع والعمل الطيب.', descriptionEn: 'You collect stars by listening and by doing good.' },
  { title: 'قائد التعلم', titleEn: 'A learning guide', minimumStars: 10, description: 'تجرب أكثر من مسار وتشارك أسرتك ما تعلمت.', descriptionEn: 'You try more than one path and share what you learn with your family.' },
  { title: 'بطل المغامرة', titleEn: 'Adventure champion', minimumStars: 20, description: 'تثبت أن المثابرة أجمل من السرعة.', descriptionEn: 'You show that keeping on is better than going fast.' },
  { title: 'نجم ذِكر', titleEn: 'A ZIKR star', minimumStars: 30, description: 'قدوة في التعلم الهادئ والخلق الجميل.', descriptionEn: 'An example of calm learning and good manners.' },
];

function getCurrentHonorLevel(stars: number) {
  return HONOR_LEVELS.reduce((current, level) => stars >= level.minimumStars ? level : current, HONOR_LEVELS[0]);
}

function getNextHonorLevel(stars: number) {
  return HONOR_LEVELS.find(level => level.minimumStars > stars);
}

export default function KidsAchievementsBoard() {
  const { isEnglish } = useLanguage();
  const t = (ar: string, en: string) => (isEnglish ? en : ar);
  const levelTitle = (level: HonorLevel) => (isEnglish ? level.titleEn : level.title);
  const levelDescription = (level: HonorLevel) => (isEnglish ? level.descriptionEn : level.description);
  const [progress, setProgress] = useState<KidsProgress>(EMPTY_KIDS_PROGRESS);

  useEffect(() => {
    setProgress(readKidsProgress());
    const refresh = () => setProgress(readKidsProgress());
    window.addEventListener('zikr-kids-progress', refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener('zikr-kids-progress', refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);

  const earned = useMemo(() => new Set(getEarnedKidsAchievements(progress).map(item => item.id)), [progress]);
  const currentLevel = getCurrentHonorLevel(progress.stars);
  const nextLevel = getNextHonorLevel(progress.stars);
  const levelProgress = nextLevel
    ? Math.min(100, Math.round(((progress.stars - currentLevel.minimumStars) / (nextLevel.minimumStars - currentLevel.minimumStars)) * 100))
    : 100;

  return (
    <Container className="space-y-10 py-10" dir={isEnglish ? 'ltr' : 'rtl'}>
      <section className="space-y-5 text-center">
        <span className="inline-flex items-center gap-2 rounded-full border border-brand-gold/30 bg-brand-gold/10 px-4 py-2 text-sm text-brand-gold"><Trophy className="h-4 w-4" aria-hidden="true" /> {t('لوحة شرف ذِكر', 'The ZIKR honor board')}</span>
        <h1 className="text-4xl font-bold text-brand-gold md:text-5xl">{t('كل خطوة طيبة تستحق نجمة', 'Every good step earns a star')}</h1>
        <p className="mx-auto max-w-2xl text-lg leading-relaxed text-brand-cream/70">{t('اجمع النجوم من الاستماع والقراءة والألعاب والمهام. لا توجد مقارنة بين الأطفال؛ لوحة الشرف هنا تقيس تقدم هذا الجهاز فقط.', 'Collect stars from listening, reading, games and tasks. No child is compared with another: this board measures progress on this device only.')}</p>
      </section>

      <section className="grid gap-4 sm:grid-cols-3" aria-label={t('ملخص التقدم', 'Progress summary')}>
        <Card className="space-y-2 border-brand-gold/30 bg-brand-gold/10 p-5 text-center"><Star className="mx-auto h-7 w-7 text-brand-gold" fill="currentColor" aria-hidden="true" /><p className="text-3xl font-bold text-brand-gold">{progress.stars}</p><p className="text-sm text-brand-cream/60">{t('نجمة', 'stars')}</p></Card>
        <Card className="space-y-2 border-brand-emerald/30 bg-brand-emerald/10 p-5 text-center"><p className="text-3xl font-bold text-brand-emerald">{earned.size}</p><p className="text-sm text-brand-cream/60">{t('شارة مكتسبة', 'badges earned')}</p></Card>
        <Card className="space-y-2 border-brand-gold/20 bg-black/15 p-5 text-center"><p className="text-3xl font-bold text-brand-gold">{progress.listenedTrackIds.length}</p><p className="text-sm text-brand-cream/60">{t('صوتية مسموعة', 'audio pieces heard')}</p></Card>
      </section>

      <section className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
        <Card className="space-y-5 border-brand-gold/30 bg-gradient-to-br from-brand-gold/15 to-transparent p-6">
          <div className="flex items-center justify-between gap-3"><div><p className="text-sm text-brand-gold/70">{t('مستواك الحالي', 'Your level now')}</p><h2 className="mt-1 text-2xl font-bold text-brand-gold">{levelTitle(currentLevel)}</h2></div><Trophy className="h-9 w-9 text-brand-gold" aria-hidden="true" /></div>
          <p className="leading-relaxed text-brand-cream/75">{levelDescription(currentLevel)}</p>
          <div className="h-3 overflow-hidden rounded-full bg-black/30" aria-label={t(`${levelProgress}% نحو المستوى التالي`, `${levelProgress}% of the way to the next level`)}><div className="h-full rounded-full bg-brand-gold transition-all" style={{ width: `${levelProgress}%` }} /></div>
          <p className="text-sm text-brand-cream/55">{nextLevel
            ? t(
                `تبقى ${Math.max(0, nextLevel.minimumStars - progress.stars)} نجوم للوصول إلى ${nextLevel.title}.`,
                `${Math.max(0, nextLevel.minimumStars - progress.stars)} more stars to reach ${nextLevel.titleEn}.`,
              )
            : t('وصلت إلى أعلى مستوى حاليًا؛ واصل التعلم بهدوء.', 'You are at the top level for now. Keep learning calmly.')}</p>
        </Card>
        <Card className="space-y-4 border-brand-emerald/25 bg-brand-emerald/10 p-6">
          <div className="flex items-center gap-3"><Trophy className="h-6 w-6 text-brand-emerald" aria-hidden="true" /><h2 className="text-2xl font-bold text-brand-emerald">{t('لوحة الشرف المحلية', 'The local honor board')}</h2></div>
          <p className="text-sm leading-relaxed text-brand-cream/70">{t('مراكز رمزية مبنية على عدد النجوم في هذا الجهاز، وليست ترتيبًا عامًا ولا تجمع بيانات الأطفال.', 'Symbolic places based on the stars on this device. They are not a public ranking, and no child data is collected.')}</p>
          <div className="space-y-2">
            {[...HONOR_LEVELS].reverse().map((level, index) => {
              const active = currentLevel.title === level.title;
              return <div key={level.title} className={`flex items-center justify-between rounded-xl border p-3 ${active ? 'border-brand-gold/50 bg-brand-gold/10' : 'border-brand-cream/10 bg-black/15'}`}><span className="flex items-center gap-3"><span className="text-brand-gold">{index + 1}</span><span className="font-bold text-brand-cream">{levelTitle(level)}</span></span><span className="text-sm text-brand-cream/55">{t(`${level.minimumStars}+ نجمة`, `${level.minimumStars}+ stars`)}</span></div>;
            })}
          </div>
        </Card>
      </section>

      <section className="space-y-5">
        <div><p className="text-sm text-brand-emerald/80">{t('شاراتك التعليمية', 'Your learning badges')}</p><h2 className="mt-1 text-2xl font-bold text-brand-gold">{t('افتح شارة جديدة بالتدرج', 'Open a new badge, step by step')}</h2></div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {KIDS_ACHIEVEMENTS.map(achievement => {
            const unlocked = earned.has(achievement.id);
            return <Card key={achievement.id} className={`space-y-3 p-5 ${unlocked ? 'border-brand-gold/40 bg-brand-gold/10' : 'border-brand-cream/10 bg-black/15 opacity-75'}`}><div className="flex items-center justify-between"><span className={`text-4xl ${unlocked ? 'text-brand-gold' : 'text-brand-cream/25'}`} aria-hidden="true">{unlocked ? achievement.icon : '◇'}</span>{unlocked ? <Star className="h-5 w-5 text-brand-gold" fill="currentColor" aria-label={t('شارة مكتسبة', 'badge earned')} /> : <LockKeyhole className="h-5 w-5 text-brand-cream/40" aria-label={t('شارة مقفلة', 'badge locked')} />}</div><h3 className="text-xl font-bold text-brand-gold">{isEnglish ? (achievement.titleEn ?? achievement.title) : achievement.title}</h3><p className="text-sm leading-relaxed text-brand-cream/65">{isEnglish ? (achievement.descriptionEn ?? achievement.description) : achievement.description}</p><p className="text-xs text-brand-cream/45">{t('الهدف: ', 'Target: ')}{achievement.threshold} {t(achievement.kind === 'stars' ? 'نجمة' : achievement.kind === 'audio' ? 'صوتيات' : achievement.kind === 'recording' ? 'تسجيل' : 'مهام', achievement.kind === 'stars' ? 'stars' : achievement.kind === 'audio' ? 'audio pieces' : achievement.kind === 'recording' ? 'recording' : 'tasks')}</p></Card>;
          })}
        </div>
      </section>

      <Card className="space-y-4 border-brand-cream/10 bg-black/15 p-5 text-center"><div className="flex items-center justify-center gap-2 text-brand-emerald"><ShieldCheck className="h-5 w-5" aria-hidden="true" /><strong>{t('تقدم خاص وآمن', 'Private, safe progress')}</strong></div><p className="text-sm leading-relaxed text-brand-cream/60">{t('التقدم والنجوم والشارات تُحفظ محليًا في المتصفح. لا نعرض أسماء الأطفال ولا أصواتهم ولا نرسل تسجيلاتهم تلقائيًا.', 'Progress, stars and badges are stored locally in the browser. We do not show children names or voices, and their recordings are not sent anywhere by themselves.')}</p><div className="flex flex-wrap justify-center gap-3"><Link href="/kids/audio" className="rounded-lg bg-brand-gold px-4 py-2 text-sm font-bold text-black hover:bg-brand-gold/90">{t('اذهب إلى الصوتيات', 'Go to the audio library')}</Link><Link href="/kids/adventures" className="rounded-lg border border-brand-gold/30 px-4 py-2 text-sm font-bold text-brand-gold hover:bg-brand-gold/10">{t('اذهب إلى المغامرات', 'Go to the adventures')}</Link></div></Card>
    </Container>
  );
}
