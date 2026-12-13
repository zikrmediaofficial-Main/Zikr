"use client";

import { useEffect, useRef, useState } from "react";
import { Volume2, Square } from "lucide-react";
import { EID_TAKBEERAT } from "@/lib/audio/bundled-library";
import { useLanguage } from "@/components/layout/language-provider";
import { t } from "@/lib/i18n/messages";

/**
 * Eid takbeerat. The recording ships with the app, so it plays with no network,
 * and the licence line stays visible next to it: the file is redistributed
 * inside the app, so the terms travel with it.
 */
export function TakbeeratPlayer() {
  const { locale } = useLanguage();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => () => {
    audioRef.current?.pause();
  }, []);

  const toggle = () => {
    const element = audioRef.current;
    if (!element) return;
    if (element.paused) {
      setFailed(false);
      void element.play().then(() => setPlaying(true)).catch(() => setFailed(true));
      return;
    }
    element.pause();
    setPlaying(false);
  };

  return (
    <section
      dir="rtl"
      className="mx-auto mt-8 max-w-5xl rounded-2xl border border-brand-gold/15 bg-brand-gold/5 p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-brand-gold">{locale === "en" ? EID_TAKBEERAT.titleEn : EID_TAKBEERAT.title}</h2>
          <p className="mt-1 text-sm leading-7 text-brand-cream/70">{locale === "en" ? EID_TAKBEERAT.descriptionEn : EID_TAKBEERAT.description}</p>
        </div>
        <button
          type="button"
          onClick={toggle}
          aria-pressed={playing}
          className="shrink-0 inline-flex items-center gap-2 rounded-full bg-brand-gold/15 px-4 py-2 text-sm font-semibold text-brand-gold transition-colors hover:bg-brand-gold/25 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-gold"
        >
          {playing ? <Square className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          {playing ? t(locale, "audio.takbeerat.stop") : t(locale, "audio.takbeerat.play")}
        </button>
      </div>
      <audio
        ref={audioRef}
        src={EID_TAKBEERAT.webUrl}
        preload="none"
        onEnded={() => setPlaying(false)}
        onPause={() => setPlaying(false)}
      />
      {failed ? (
        <p className="mt-3 text-xs text-brand-cream/60">{t(locale, "audio.takbeerat.failed")}</p>
      ) : null}
      <p className="mt-3 text-[11px] leading-6 text-brand-cream/50">
        {t(locale, "audio.takbeerat.source")} {EID_TAKBEERAT.sourceName} · {t(locale, "audio.takbeerat.licence")} {EID_TAKBEERAT.license} ·{" "}
        <a
          href={EID_TAKBEERAT.sourceUrl}
          target="_blank"
          rel="noreferrer"
          className="underline decoration-brand-gold/40 underline-offset-2 hover:text-brand-gold"
        >
          {t(locale, "audio.takbeerat.source-page")}
        </a>
      </p>
    </section>
  );
}
