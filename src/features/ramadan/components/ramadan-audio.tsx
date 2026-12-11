"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Pause, Play, Volume2, VolumeX } from "lucide-react";

/**
 * One audio element for the whole section.
 *
 * The radio, the tawasheeh and anything else that makes sound go through this
 * provider, so two things can never play at once and the audio keeps going while
 * the reader scrolls from the countdown to the khatmah.
 *
 * A stream that fails is retried on its second host before the reader is told
 * anything. Ten of the stream URLs the audio feature shipped with answered 500 on
 * 2026-12-12, so a player that trusted its first URL would have shown a dead
 * button; here a dead host costs one quiet retry, and only a station with no
 * working host produces a message.
 */

export interface RamadanTrack {
  id: string;
  title: string;
  /** Tried in order; the first host that answers is the one that plays. */
  urls: string[];
  /**
   * How the source has to be played. A plain MP3 stream uses the audio element; an
   * HLS stream (the Cairo station's own feed) needs an element that speaks HLS,
   * which is a video element on iOS and Android.
   */
  media?: "audio" | "hls";
  sourceLabel?: string;
  sourceUrl?: string;
}

interface RamadanAudioValue {
  current: RamadanTrack | null;
  playing: boolean;
  loading: boolean;
  error: string | null;
  muted: boolean;
  play: (track: RamadanTrack) => void;
  toggle: () => void;
  stop: () => void;
  toggleMuted: () => void;
}

const RamadanAudioContext = createContext<RamadanAudioValue | null>(null);

export function useRamadanAudio(): RamadanAudioValue {
  const value = useContext(RamadanAudioContext);
  if (!value) throw new Error("useRamadanAudio must be used inside RamadanAudioProvider");
  return value;
}

export function RamadanAudioProvider({ children }: { children: React.ReactNode }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const attemptRef = useRef(0);
  const currentRef = useRef<RamadanTrack | null>(null);
  const [current, setCurrent] = useState<RamadanTrack | null>(null);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);

  const elementFor = (track: RamadanTrack): HTMLMediaElement | null =>
    track.media === "hls" ? videoRef.current : audioRef.current;

  const load = useCallback((track: RamadanTrack, attempt: number) => {
    const element = elementFor(track);
    if (!element) return;
    // Only one element may carry a source, so two things can never play at once.
    const other = track.media === "hls" ? audioRef.current : videoRef.current;
    if (other) {
      other.pause();
      other.removeAttribute("src");
    }
    const url = track.urls[attempt];
    if (!url) {
      setLoading(false);
      setPlaying(false);
      setError("تعذّر تشغيل المحطة دلوقتي. جرّب محطة تانية.");
      return;
    }
    attemptRef.current = attempt;
    setError(null);
    setLoading(true);
    element.src = url;
    element.load();
    void element
      .play()
      .then(() => {
        setLoading(false);
        setPlaying(true);
      })
      .catch(() => {
        // Autoplay refusal is not a dead stream: leave it paused and say nothing.
        setLoading(false);
        setPlaying(false);
      });
  }, []);

  const play = useCallback(
    (track: RamadanTrack) => {
      const element = elementFor(track);
      if (!element) return;
      if (currentRef.current?.id === track.id && element.src) {
        void element.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
        return;
      }
      currentRef.current = track;
      setCurrent(track);
      load(track, 0);
    },
    [load],
  );

  const toggle = useCallback(() => {
    const track = currentRef.current;
    if (!track) return;
    const element = elementFor(track);
    if (!element) return;
    if (element.paused) {
      void element.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
    } else {
      element.pause();
      setPlaying(false);
    }
  }, []);

  const stop = useCallback(() => {
    for (const element of [audioRef.current, videoRef.current]) {
      if (!element) continue;
      element.pause();
      element.removeAttribute("src");
    }
    currentRef.current = null;
    setCurrent(null);
    setPlaying(false);
    setLoading(false);
  }, []);

  const toggleMuted = useCallback(() => {
    const element = audioRef.current ?? videoRef.current;
    if (!element) return;
    const next = !element.muted;
    for (const target of [audioRef.current, videoRef.current]) {
      if (target) target.muted = next;
    }
    setMuted(next);
  }, []);

  useEffect(() => {
    return () => {
      for (const element of [audioRef.current, videoRef.current]) {
        if (!element) continue;
        element.pause();
        element.removeAttribute("src");
      }
    };
  }, []);

  return (
    <RamadanAudioContext.Provider value={{ current, playing, loading, error, muted, play, toggle, stop, toggleMuted }}>
      {children}
      <audio
        ref={audioRef}
        preload="none"
        onError={() => {
          const track = currentRef.current;
          if (!track) return;
          const next = attemptRef.current + 1;
          if (next < track.urls.length) load(track, next);
          else {
            setLoading(false);
            setPlaying(false);
            setError("تعذّر تشغيل المحطة دلوقتي. جرّب محطة تانية.");
          }
        }}
        onPause={() => setPlaying(false)}
        onPlaying={() => { setPlaying(true); setLoading(false); }}
        onWaiting={() => setLoading(true)}
      />
      <video
        ref={videoRef}
        preload="none"
        playsInline
        className="hidden"
        aria-hidden="true"
        onError={() => {
          const track = currentRef.current;
          if (!track) return;
          const next = attemptRef.current + 1;
          if (next < track.urls.length) load(track, next);
          else {
            setLoading(false);
            setPlaying(false);
            setError("المحطة دي مش بتشتغل في المتصفح ده. جرّب محطة تانية من القائمة.");
          }
        }}
        onPause={() => setPlaying(false)}
        onPlaying={() => { setPlaying(true); setLoading(false); }}
        onWaiting={() => setLoading(true)}
      />
    </RamadanAudioContext.Provider>
  );
}

/**
 * The bar that stays with the reader. It is sticky inside the section rather than
 * fixed to the viewport, so it never sits on top of the site's own navigation.
 */
export function RamadanAudioBar({ idleLabel }: { idleLabel: string }) {
  const { current, playing, loading, error, muted, toggle, stop, toggleMuted } = useRamadanAudio();
  if (!current && !error) return null;

  return (
    <div className="sticky bottom-3 z-20 mt-6">
      <div className="flex items-center gap-3 rounded-2xl border border-line-strong bg-paper-raised/95 px-4 py-3 shadow-lg backdrop-blur">
        <button
          type="button"
          onClick={toggle}
          aria-label={playing ? "إيقاف مؤقت" : "تشغيل"}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-emerald text-brand-cream"
        >
          {playing ? <Pause className="h-5 w-5" aria-hidden="true" /> : <Play className="h-5 w-5" aria-hidden="true" />}
        </button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-ink">{current?.title ?? idleLabel}</p>
          <p className="truncate text-xs text-ink-faint">
            {error ?? (loading ? "بيحمّل..." : current?.sourceLabel ?? "")}
          </p>
        </div>
        {current?.sourceUrl ? (
          <a href={current.sourceUrl} target="_blank" rel="noreferrer" className="hidden text-xs text-gold underline sm:block">
            المصدر
          </a>
        ) : null}
        <button type="button" onClick={toggleMuted} aria-label={muted ? "إلغاء كتم الصوت" : "كتم الصوت"} className="text-ink-soft">
          {muted ? <VolumeX className="h-5 w-5" aria-hidden="true" /> : <Volume2 className="h-5 w-5" aria-hidden="true" />}
        </button>
        <button type="button" onClick={stop} className="text-xs text-ink-faint underline">
          إغلاق
        </button>
      </div>
    </div>
  );
}
