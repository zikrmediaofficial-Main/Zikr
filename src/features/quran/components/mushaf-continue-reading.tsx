"use client";

import { LocaleLink as Link } from "@/components/layout/locale-link";
import { useEffect, useState } from "react";

import { readBookmark, readPosition, type ReadingPosition } from "@/features/quran/services/reading-position";
import { useLanguage } from "@/components/layout/language-provider";
import { surahs as FALLBACK_SURAHS } from "@/features/quran/data/fallback";

const AR_DIGITS = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];
const arabicNumber = (value: number) =>
  String(value)
    .split("")
    .map((digit) => AR_DIGITS[Number(digit)] ?? digit)
    .join("");

/**
 * "Carry on from page ٥٠" — the mushaf index is static, so the place a person
 * stopped is only known in the browser. Until the reader has opened a page
 * there is nothing to resume, and the card stays out of the way.
 */
/**
 * The saved position carries the surah's Arabic name, because that is what the reader was
 * reading. An English reader is told the page, the juz and "الفاتحة" — the one Arabic word
 * in an English sentence. The name is resolved for display instead of being stored twice,
 * so positions saved before this change are named too.
 */
function surahNameForReader(name: string, isEnglish: boolean): string {
  if (!isEnglish) return name;
  const match = FALLBACK_SURAHS.find((surah) => surah.nameAr.trim() === name.trim());
  return match ? match.nameEn : name;
}

export function MushafContinueReading() {
  const { isEnglish } = useLanguage();
  const [last, setLast] = useState<ReadingPosition | null>(null);
  const [marked, setMarked] = useState<ReadingPosition | null>(null);

  useEffect(() => {
    setLast(readPosition());
    setMarked(readBookmark());
  }, []);

  if (!last && !marked) return null;

  const describe = (position: ReadingPosition) => {
    const page = isEnglish ? `Page ${position.page}` : `صفحة ${arabicNumber(position.page)}`;
    const juz = position.juz ? (isEnglish ? ` · Juz ${position.juz}` : ` · جزء ${arabicNumber(position.juz)}`) : "";
    const surah = position.surah ? ` · ${surahNameForReader(position.surah, isEnglish)}` : "";
    return `${page}${juz}${surah}`;
  };

  return (
    <section className="mx-auto max-w-5xl px-4 pt-6">
      <div className="rounded-2xl border border-brand-gold/30 bg-white p-4 sm:p-5">
        {last ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs tracking-[0.18em] text-brand-cream/50">
                {isEnglish ? "Carry on" : "كمّل من حيث وقفت"}
              </p>
              <p className="mt-1 truncate text-sm font-bold text-brand-gold">{describe(last)}</p>
            </div>
            <Link
              href={`/mushaf/${last.page}`}
              className="inline-flex min-h-11 items-center justify-center rounded-full bg-brand-gold px-5 text-sm font-bold text-black transition hover:bg-[#e1c27d]"
            >
              {isEnglish ? "Open the page" : "افتح الصفحة"}
            </Link>
          </div>
        ) : null}
        {marked ? (
          <div className={`flex flex-wrap items-center justify-between gap-3 ${last ? "mt-3 border-t border-[#0e4b45]/15 pt-3" : ""}`}>
            <div className="min-w-0">
              <p className="text-xs tracking-[0.18em] text-brand-cream/50">
                {isEnglish ? "Marked page" : "الصفحة المعلّمة"}
              </p>
              <p className="mt-1 truncate text-sm font-bold text-brand-gold">★ {describe(marked)}</p>
            </div>
            <Link
              href={`/mushaf/${marked.page}`}
              className="inline-flex min-h-11 items-center justify-center rounded-full border border-brand-gold/40 px-5 text-sm font-semibold text-brand-gold transition hover:bg-brand-gold/10"
            >
              {isEnglish ? "Go to it" : "روح لها"}
            </Link>
          </div>
        ) : null}
      </div>
    </section>
  );
}
