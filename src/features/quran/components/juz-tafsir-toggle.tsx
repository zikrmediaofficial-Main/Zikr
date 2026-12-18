'use client';

import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';

import { toArabicDigits } from '@/lib/content/arabic-digits';
import type { JuzAyah, JuzSurah } from '@/lib/content/tafsir-juz';

type Props = {
  juz: number;
  ayahs: JuzAyah[];
  surahs: JuzSurah[];
  children: ReactNode;
};

/**
 * The tafsir is the section, so it is on by default: the juz's tafsir file is a
 * static asset and is fetched as soon as the page opens. The ayah text itself is
 * prerendered on the server, so the page still reads as Quran without JavaScript
 * and the crawlers see every ayah; the button only takes the tafsir away for a
 * reader who wants the text alone.
 */
export function JuzTafsirToggle({ juz, ayahs, surahs, children }: Props) {
  const [showTafsir, setShowTafsir] = useState(true);
  const [tafsir, setTafsir] = useState<Record<string, string> | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const file = String(juz).padStart(3, '0');
        const response = await fetch(`/tafsir/juz/${file}.json`, { cache: 'force-cache' });
        if (!response.ok) throw new Error(String(response.status));
        const data = (await response.json()) as { tafsir?: Record<string, string> };
        if (!cancelled) setTafsir(data.tafsir ?? {});
      } catch {
        if (!cancelled) setFailed(true);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [juz]);

  const loading = !tafsir && !failed;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand-gold/20 bg-brand-gold/5 px-4 py-3">
        <p className="text-sm leading-7 text-brand-emeraldDeep/75">
          {showTafsir
            ? 'التفسير تحت كل آية في الجزء. اضغط لو عايز تقرا الآيات لوحدها.'
            : 'الآيات لوحدها. اضغط عشان التفسير يرجع تحت كل آية.'}
        </p>
        <button
          type="button"
          onClick={() => setShowTafsir((value) => !value)}
          aria-pressed={!showTafsir}
          className="min-h-10 rounded-full border border-brand-gold/40 px-5 text-sm font-bold text-[#8a6828] transition-colors hover:bg-brand-gold/10"
        >
          {showTafsir ? 'اعرض الآيات لوحدها' : 'رجّع التفسير'}
        </button>
      </div>

      {showTafsir && loading ? <p className="text-sm text-brand-emeraldDeep/75">بنحمّل تفسير الجزء…</p> : null}
      {showTafsir && failed ? (
        <p className="text-sm text-red-700">تعذر تحميل التفسير. جرّب تحديث الصفحة.</p>
      ) : null}

      {showTafsir && tafsir ? (
        <div className="space-y-10">
          {surahs.map((surah) => {
            const rows = ayahs.filter((ayah) => ayah.s === surah.id);
            if (rows.length === 0) return null;
            return (
              <section key={surah.id} className="space-y-4">
                <h2 className="text-2xl font-bold text-brand-gold">سورة {surah.name}</h2>
                {surah.basmala ? (
                  <p className="text-center font-arabic text-xl text-brand-gold">بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ</p>
                ) : null}
                {rows.map((ayah) => {
                  const body = tafsir[`${ayah.s}:${ayah.a}`];
                  return (
                    <article
                      key={`${ayah.s}:${ayah.a}`}
                      id={`ayah-${ayah.s}-${ayah.a}`}
                      className="space-y-3 rounded-2xl border border-brand-gold/15 p-4"
                    >
                      <p className="font-arabic text-xl leading-10">
                        <span className="ml-2 inline-flex min-w-8 justify-center rounded-full bg-brand-gold/15 px-2 py-0.5 text-sm font-bold text-[#8a6828]">
                          {toArabicDigits(ayah.a)}
                        </span>
                        {ayah.t}
                      </p>
                      <p className="border-t border-brand-gold/10 pt-3 text-base leading-9 text-brand-emeraldDeep/80">
                        {body ?? 'التفسير غير متاح لهذه الآية.'}
                      </p>
                    </article>
                  );
                })}
              </section>
            );
          })}
        </div>
      ) : null}

      {!showTafsir ? children : null}
    </div>
  );
}
