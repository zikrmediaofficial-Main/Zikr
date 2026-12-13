'use client';

import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { getQuranReciters } from '@/features/quran/services/quran-client';
import type { Reciter } from '@/features/quran/types/quran';
import { surahs as FALLBACK_SURAHS } from '@/features/quran/data/fallback';
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { DetailCard, DetailShell } from '@/features/sections/components/detail-shell';
import { useLanguage } from '@/components/layout/language-provider';
import { surahHref } from '@/lib/content/surah-pages';
import { QuranAudioPlayer } from '@/features/quran/components/audio-player';

const SURAHS = FALLBACK_SURAHS.map((surah) => ({
  number: surah.id,
  nameAr: surah.nameAr,
}));

export default function ReciterPage() {
  const { isEnglish } = useLanguage();
  const params = useParams();
  const slug = typeof params.slug === 'string' ? params.slug : '';
  const [reciter, setReciter] = useState<Reciter | null>(null);
  const [loading, setLoading] = useState(true);
  const [currentSurah, setCurrentSurah] = useState<number | null>(null);
  const [search, setSearch] = useState('');

  useEffect(() => {
    let active = true;
    getQuranReciters().then((rows) => {
      if (!active) return;
      setReciter(rows.find((r) => r.id === slug || r.code === slug) ?? null);
      setLoading(false);
    }).catch(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [slug]);

  const shell = (title: string, body: React.ReactNode, subtitle?: string | null, facts: string[] = []) => (
    <DetailShell isEnglish={isEnglish} groupId="listen" sectionHref="/reciters" sectionLabel="تلاوات القراء" title={title} subtitle={subtitle} facts={facts}>
      {body}
    </DetailShell>
  );

  if (loading) {
    return shell("جاري تحميل بيانات القارئ", <DetailCard className="text-center text-brand-emeraldDeep/70">لحظة من فضلك.</DetailCard>);
  }

  if (!reciter) {
    return shell(
      "القارئ غير موجود",
      <DetailCard className="space-y-4 text-center">
        <p className="text-brand-emeraldDeep/75">لم يتم العثور على القارئ المطلوب.</p>
        <Link href="/reciters" className="inline-flex rounded-full border border-brand-gold/40 px-4 py-2 text-sm font-semibold text-[#8a6828] hover:bg-brand-gold/10">
          العودة للقراء
        </Link>
      </DetailCard>,
    );
  }

  const filtered = SURAHS.filter((s) => s.nameAr.includes(search));
  return shell(
    reciter.nameAr,
    <div className="space-y-6">
      {currentSurah && (
        <>
          <QuranAudioPlayer surahId={currentSurah} initialReciterId={reciter.id} />
          <Link href={surahHref(currentSurah)} prefetch={false} className="inline-flex min-h-11 items-center font-semibold text-brand-emerald underline underline-offset-4">
            {isEnglish ? "Read the selected surah in the Mushaf" : "اقرأ السورة المختارة في المصحف"}
          </Link>
        </>
      )}

      <input
        type="text"
        placeholder="ابحث عن سورة..."
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className="w-full rounded-xl border border-brand-gold/30 bg-white/80 p-3 text-brand-emeraldDeep placeholder:text-brand-emeraldDeep/40 focus:border-brand-gold focus:outline-none"
        dir="rtl"
      />

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
        {filtered.map((surah) => (
          <button
            key={surah.number}
            onClick={() => setCurrentSurah(surah.number)}
            className={`rounded-xl border p-3 text-center text-sm transition-all hover:border-brand-gold/70 hover:bg-brand-gold/10 ${
              currentSurah === surah.number
                ? 'border-brand-gold bg-brand-gold/15 font-bold text-[#8a6828]'
                : 'border-brand-gold/25 bg-white/70 text-brand-emeraldDeep'
            }`}
          >
            <span className="mb-1 block text-xs text-brand-emeraldDeep/45">{surah.number}</span>
            {surah.nameAr}
          </button>
        ))}
      </section>

      <p className="text-center text-xs text-brand-emeraldDeep/55">
        التلاوات المتاحة عبر مكتبة الصوت الداخلية لمنصة ذِكر. يُعرض المصدر الأصلي في بيانات التسجيل عند توفره.
      </p>
    </div>,
    reciter.nameEn,
    [reciter.type === 'surah' ? 'تلاوة كاملة' : 'تلاوة مقطعية'],
  );
}
