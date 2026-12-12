"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Pause, Play, Volume2, VolumeX } from "lucide-react";
import type Hls from "hls.js";

/**
 * One player for the whole section.
 *
 * The radio, the tawasheeh and anything else that makes sound go through this
 * provider, so two things can never play at once and the audio keeps going while
 * the reader scrolls from the countdown to the khatmah.
 *
 * Two kinds of source:
 *
 * - A plain MP3 stream plays in an audio element. A stream that fails is retried on
 *   its second host before the reader is told anything; ten of the stream URLs the
 *   audio feature shipped with answered 500 on 2026-12-12, so a player that trusted
 *   its first URL would have shown a dead button.
 * - An HLS stream (the Cairo station's own feed) needs an element that speaks HLS.
 *   iOS and Android do it natively. Chrome and Firefox do not, so hls.js is loaded
 *   then and only then: a dynamic import of the light build, which is 105 KB gzipped
 *   and never part of the first page load. That is the price of the station the
 *   reader asked for, paid by the desktop listener who taps it and nobody else.
 */

export interface RamadanTrack {
  id: string;
  title: string;
  /** Tried in order; the first host that answers is the one that plays. */
  urls: string[];
  /** `hls` routes the source through a video element and, if needed, hls.js. */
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

const HLS_MIME = "application/vnd.apple.mpegurl";
const PLAYBACK_ERROR = "تعذّر تشغيل المحطة دلوقتي. جرّب محطة تانية.";
const BROWSER_ERROR = "المحطة دي محتاجة مشغل HLS والمتصفح ده مش بيدعمه. جرّب محطة تانية من القائمة.";

export function RamadanAudioProvider({ children }: { children: React.ReactNode }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const attemptRef = useRef(0);
  const currentRef = useRef<RamadanTrack | null>(null);
  const loadRef = useRef<((track: RamadanTrack, attempt: number) => void) | null>(null);
  const [current, setCurrent] = useState<RamadanTrack | null>(null);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);

  const destroyHls = useCallback(() => {
    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }
  }, []);

  const load = useCallback(
    (track: RamadanTrack, attempt: number) => {
      const element = track.media === "hls" ? videoRef.current : audioRef.current;
      if (!element) return;

      // Only one element may carry a source, and only one HLS session may exist, so
      // two things can never play at once.
      const other = track.media === "hls" ? audioRef.current : videoRef.current;
      if (other) {
        other.pause();
        other.removeAttribute("src");
      }
      destroyHls();

      const url = track.urls[attempt];
      if (!url) {
        setLoading(false);
        setPlaying(false);
        setError(PLAYBACK_ERROR);
        return;
      }
      attemptRef.current = attempt;
      setError(null);
      setLoading(true);

      const startPlayback = () => {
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
      };

      const retry = () => {
        const next = attempt + 1;
        if (next < track.urls.length) loadRef.current?.(track, next);
        else {
          setLoading(false);
          setPlaying(false);
          setError(PLAYBACK_ERROR);
        }
      };

      if (track.media === "hls" && !element.canPlayType(HLS_MIME)) {
        void import("hls.js/light")
          .then(({ default: HlsPlayer }) => {
            if (!HlsPlayer.isSupported()) {
              setLoading(false);
              setPlaying(false);
              setError(BROWSER_ERROR);
              return;
            }
            const hls = new HlsPlayer({ enableWorker: true });
            hlsRef.current = hls;
            hls.on(HlsPlayer.Events.MANIFEST_PARSED, startPlayback);
            hls.on(HlsPlayer.Events.ERROR, (_event, data) => {
              if (!data.fatal) return;
              destroyHls();
              retry();
            });
            hls.loadSource(url);
            hls.attachMedia(element);
          })
          .catch(() => {
            setLoading(false);
            setPlaying(false);
            setError(BROWSER_ERROR);
          });
        return;
      }

      element.src = url;
      element.load();
      startPlayback();
    },
    [destroyHls],
  );

  useEffect(() => {
    loadRef.current = load;
  }, [load]);

  const play = useCallback(
    (track: RamadanTrack) => {
      const element = track.media === "hls" ? videoRef.current : audioRef.current;
      if (!element) return;
      if (currentRef.current?.id === track.id && (element.currentSrc || hlsRef.current)) {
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
    const element = track.media === "hls" ? videoRef.current : audioRef.current;
    if (!element) return;
    if (element.paused) {
      void element.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
    } else {
      element.pause();
      setPlaying(false);
    }
  }, []);

  const stop = useCallback(() => {
    destroyHls();
    for (const element of [audioRef.current, videoRef.current]) {
      if (!element) continue;
      element.pause();
      element.removeAttribute("src");
    }
    currentRef.current = null;
    setCurrent(null);
    setPlaying(false);
    setLoading(false);
  }, [destroyHls]);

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
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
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
          if (!track || track.media === "hls") return;
          const next = attemptRef.current + 1;
          if (next < track.urls.length) load(track, next);
          else {
            setLoading(false);
            setPlaying(false);
            setError(PLAYBACK_ERROR);
          }
        }}
        onPause={() => setPlaying(false)}
        onPlaying={() => {
          setPlaying(true);
          setLoading(false);
        }}
        onWaiting={() => setLoading(true)}
      />
      <video
        ref={videoRef}
        preload="none"
        playsInline
        className="hidden"
        aria-hidden="true"
        onError={() => {
          // An HLS stream reports its own errors through hls.js, so only a native
          // HLS element falls through to here.
          const track = currentRef.current;
          if (!track || track.media !== "hls" || hlsRef.current) return;
          const next = attemptRef.current + 1;
          if (next < track.urls.length) load(track, next);
          else {
            setLoading(false);
            setPlaying(false);
            setError(PLAYBACK_ERROR);
          }
        }}
        onPause={() => setPlaying(false)}
        onPlaying={() => {
          setPlaying(true);
          setLoading(false);
        }}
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
