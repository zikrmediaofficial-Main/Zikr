"use client";

import { useMemo } from "react";

import type { LessonAudioExample } from "@/lib/content/lessons";
import { quranAyahAudioUrl, resolveQuranVideoReciter } from "@/features/videos/services/quran-reciter";

/**
 * The rule read aloud. Al-Husary is the murattal most teaching recordings use,
 * so the example a person hears here is the one a teacher would play.
 */
export function LessonAudio({ example }: { example: LessonAudioExample }) {
  const url = useMemo(() => {
    try {
      // everyayah is already in the media-src policy; the quranicaudio mirror
      // serves the same files but is not, and a blocked audio tag fails silently.
      const reciter = { ...resolveQuranVideoReciter("Husary"), baseUrl: "https://everyayah.com/data/Husary_64kbps" };
      return quranAyahAudioUrl(reciter, example.surah, example.ayah);
    } catch {
      return null;
    }
  }, [example.surah, example.ayah]);

  if (!url) return null;

  return (
    <section className="rounded-2xl border border-brand-gold/30 bg-white p-5">
      <h2 className="text-lg font-bold text-[#8a6828]">اسمع القاعدة</h2>
      {example.note ? <p className="mt-1 text-sm leading-7 text-brand-emeraldDeep/80">{example.note}</p> : null}
      <audio controls preload="none" src={url} className="mt-3 w-full" />
      <p className="mt-2 text-[11px] leading-6 text-brand-emeraldDeep/55">
        تلاوة: محمود خليل الحصري — سورة {example.name ?? example.surah}، الآية {example.ayah}
      </p>
    </section>
  );
}
