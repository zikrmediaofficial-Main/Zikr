'use client';

import { ListeningLinks } from "@/components/layout/listening-links";
import { useEffect, useMemo, useRef, useState } from 'react';
import { Container } from '@/components/ui/container';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/components/layout/language-provider';
import { t, type MessageKey } from '@/lib/i18n/messages';
import {
  getRadioChannels,
  radioChannelText,
  radioShortName,
  type RadioCategory,
  type RadioChannel,
} from '@/features/audio/services/radio';

const stations = getRadioChannels();
const STORAGE_KEYS = {
  current: 'zikr_radio_current_station_v1',
  volume: 'zikr_radio_volume_v1',
  recent: 'zikr_radio_recent_v1',
} as const;

const FILTERS: Array<{ id: 'all' | RadioCategory; labelKey: MessageKey }> = [
  { id: 'all', labelKey: "radio.filter.all" },
  { id: 'quran', labelKey: "radio.filter.quran" },
  { id: 'reciter', labelKey: "radio.filter.reciter" },
];

function readRadioPreferences() {
  if (typeof window === 'undefined') return null;
  try {
    const storedVolume = window.localStorage.getItem(STORAGE_KEYS.volume);
    const rawVolume = storedVolume === null ? Number.NaN : Number(storedVolume);
    const volume = Number.isFinite(rawVolume) ? Math.max(0, Math.min(1, rawVolume)) : 0.8;
    const recentValue = JSON.parse(window.localStorage.getItem(STORAGE_KEYS.recent) || '[]') as unknown;
    const validIds = new Set(stations.map((station) => station.id));
    const recentIds = Array.isArray(recentValue)
      ? recentValue.filter((id): id is string => typeof id === 'string' && validIds.has(id)).slice(0, 5)
      : [];
    const selectedId = window.localStorage.getItem(STORAGE_KEYS.current);
    const current = stations.find((station) => station.id === selectedId) ?? null;
    return { volume, recentIds, current };
  } catch {
    return { volume: 0.8, recentIds: [] as string[], current: null };
  }
}

function storeRadioPreference(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Device storage can be unavailable or full; radio playback must still work.
  }
}

function releaseAudio(audio: HTMLAudioElement | null) {
  if (!audio) return;
  audio.pause();
  audio.removeAttribute('src');
  audio.load();
}

export default function RadioPage() {
  const { locale, dir, isEnglish } = useLanguage();
  const [current, setCurrent] = useState<RadioChannel | null>(null);
  const [playing, setPlaying] = useState(false);
  const [volume, setVolume] = useState(0.8);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | RadioCategory>('all');
  const [recentIds, setRecentIds] = useState<string[]>([]);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const preferences = readRadioPreferences();
    if (!preferences) return;
    setVolume(preferences.volume);
    setRecentIds(preferences.recentIds);
    setCurrent(preferences.current);
    // The previous station is restored as a ready-to-resume selection.
    // Browsers require a user gesture before audible autoplay is allowed.
  }, []);

  useEffect(() => () => {
    const audio = audioRef.current;
    audioRef.current = null;
    releaseAudio(audio);
  }, []);

  const filteredStations = useMemo(() => {
    const q = query.trim().toLowerCase();
    return stations.filter((station) => {
      const text = radioChannelText(station, locale);
      const categoryMatch = filter === 'all' || station.category === filter;
      const haystack = [text.name, text.description, ...text.tags].join(' ').toLowerCase();
      return categoryMatch && (!q || haystack.includes(q));
    });
  }, [filter, query, locale]);

  const playRadioChannel = (station: RadioChannel) => {
    setError(null);
    setPlaying(false);
    setCurrent(station);
    storeRadioPreference(STORAGE_KEYS.current, station.id);

    const previous = audioRef.current;
    audioRef.current = null;
    releaseAudio(previous);

    const audio = new Audio(station.streamUrl);
    audio.preload = 'none';
    audio.volume = volume;
    audioRef.current = audio;

    audio.addEventListener('error', () => {
      if (audioRef.current !== audio) return;
      // A dead stream must never leave the player hanging: try the station's
      // second host, then the next verified station in the list.
      if (station.fallbackStreamUrl) {
        const retry = { ...station, streamUrl: station.fallbackStreamUrl, fallbackStreamUrl: undefined };
        setError(t(locale, "radio.error.trying-fallback"));
        playRadioChannel(retry);
        return;
      }
      const currentIndex = stations.findIndex((entry) => entry.id === station.id);
      const nextStation = currentIndex >= 0
        ? stations.slice(currentIndex + 1).concat(stations.slice(0, currentIndex)).find((entry) => entry.id !== station.id)
        : undefined;
      if (nextStation) {
        setError(
          t(locale, "radio.error.moved-to-next")
            .replace('{station}', radioChannelText(station, locale).name)
            .replace('{next}', radioChannelText(nextStation, locale).name),
        );
        playRadioChannel(nextStation);
        return;
      }
      setError(t(locale, "radio.error.cannot-play"));
      setPlaying(false);
    });

    audio.addEventListener('stalled', () => {
      if (audioRef.current !== audio) return;
      setError(t(locale, "radio.error.stalled"));
      setPlaying(false);
    });

    audio
      .play()
      .then(() => {
        if (audioRef.current !== audio) return;
        setError(null);
        setPlaying(true);
        setRecentIds((currentIds) => {
          const next = [station.id, ...currentIds.filter((id) => id !== station.id)].slice(0, 5);
          storeRadioPreference(STORAGE_KEYS.recent, JSON.stringify(next));
          return next;
        });
      })
      .catch(() => {
        if (audioRef.current !== audio) return;
        setError(t(locale, "radio.error.blocked"));
        setPlaying(false);
      });
  };

  const togglePlay = () => {
    if (!current) return;
    const audio = audioRef.current;
    if (!audio) {
      playRadioChannel(current);
      return;
    }
    if (playing) {
      audio.pause();
      setPlaying(false);
    } else {
      setError(null);
      audio.play()
        .then(() => {
          if (audioRef.current === audio) setPlaying(true);
        })
        .catch(() => {
          if (audioRef.current === audio) {
            setError(t(locale, "radio.error.resume"));
            setPlaying(false);
          }
        });
    }
  };

  const changeVolume = (value: number) => {
    const next = Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0.8;
    setVolume(next);
    storeRadioPreference(STORAGE_KEYS.volume, String(next));
    if (audioRef.current) audioRef.current.volume = next;
  };

  const recentStations = recentIds
    .map((id) => stations.find((station) => station.id === id))
    .filter((station): station is RadioChannel => Boolean(station));

  return (
    <Container className='space-y-8 py-10' dir={dir}>
      <section className='space-y-4'>
        <div className='flex flex-col gap-3 md:flex-row md:items-end md:justify-between'>
          <div>
            <p className='text-xs uppercase tracking-[0.25em] text-brand-cream/40'>ZIKR LIVE RADIO</p>
            <h1 className='text-4xl font-bold text-brand-gold'>{t(locale, "radio.page.title")}</h1>
            <p className='mt-2 max-w-3xl leading-8 arabic-muted'>{t(locale, "radio.page.intro")}</p>
          </div>
          <div className='rounded-full border border-brand-gold/15 bg-brand-gold/5 px-4 py-2 text-sm text-brand-gold'>
            {isEnglish ? `${stations.length} stations available` : `${stations.length} محطة متاحة`}
          </div>
        </div>

      <ListeningLinks current="/radio" />
        <div className='grid gap-3 md:grid-cols-[1fr_auto]'>
          <input
            type='search'
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t(locale, "radio.page.search")}
            className='w-full rounded-xl border border-brand-gold/20 bg-black/20 px-4 py-3 text-brand-cream placeholder:text-brand-cream/35 focus:border-brand-gold/50 focus:outline-none'
          />
          <div className='flex flex-wrap gap-2'>
            {FILTERS.map((item) => (
              <Button
                key={item.id}
                variant={filter === item.id ? 'primary' : 'outline'}
                onClick={() => setFilter(item.id)}
              >
                {t(locale, item.labelKey)}
              </Button>
            ))}
          </div>
        </div>
      </section>

      {error && (
        <div role='alert' aria-live='polite' className='rounded-xl border border-red-400/20 bg-red-400/10 px-4 py-3 text-sm leading-7 text-red-100'>
          {error}
        </div>
      )}

      {current && (
        <Card className='space-y-5 border-brand-gold/20 bg-brand-gold/5 p-6'>
          <div className='flex flex-col gap-4 md:flex-row md:items-center md:justify-between'>
            <div>
              <span className='inline-flex items-center gap-2 text-xs text-emerald-300'>
                <span className='h-2 w-2 rounded-full bg-emerald-400' />
                {playing ? t(locale, "radio.page.live") : t(locale, "radio.page.ready")}
              </span>
              <h2 className='mt-2 text-2xl font-bold text-brand-gold'>{radioChannelText(current, locale).name}</h2>
              <p className='mt-1 text-sm arabic-muted'>{radioChannelText(current, locale).description}</p>
            </div>
            <button
              onClick={togglePlay}
              aria-label={playing ? t(locale, "radio.page.pause-aria") : t(locale, "radio.page.resume-aria")}
              className='flex h-16 w-16 items-center justify-center rounded-full bg-brand-gold text-2xl text-brand-emeraldDeep transition-transform hover:scale-105'
            >
              {playing ? '⏸' : '▶'}
            </button>
          </div>

          <div className='flex w-full max-w-xl items-center gap-3'>
            <span className='text-sm arabic-muted'>🔊</span>
            <input
              type='range'
              min={0}
              max={1}
              step={0.05}
              value={volume}
              onChange={(event) => changeVolume(parseFloat(event.target.value))}
              className='flex-1 accent-brand-gold'
              aria-label={t(locale, "radio.page.volume")}
            />
          </div>
        </Card>
      )}

      {recentStations.length > 0 && (
        <section className='space-y-3'>
          <h2 className='text-xl font-bold text-brand-gold'>{t(locale, "radio.page.recent")}</h2>
          <div className='flex flex-wrap gap-2'>
            {recentStations.map((station) => (
              <Button key={station.id} variant='outline' onClick={() => playRadioChannel(station)}>
                {radioShortName(station, locale)}
              </Button>
            ))}
          </div>
        </section>
      )}

      <section className='grid gap-4 md:grid-cols-2 lg:grid-cols-3'>
        {filteredStations.map((station) => {
          const text = radioChannelText(station, locale);
          return (
            <Card key={station.id} className='space-y-4 border-brand-gold/10'>
              <div className='flex items-start justify-between gap-3'>
                <div>
                  <h2 className='text-lg font-bold text-brand-gold'>{text.name}</h2>
                  <p className='mt-1 text-sm leading-6 arabic-muted'>{text.description}</p>
                </div>
                {current?.streamUrl === station.streamUrl && playing && (
                  <span className='shrink-0 text-xs text-emerald-300'>● {t(locale, "radio.page.live-dot")}</span>
                )}
              </div>

              <div className='flex flex-wrap gap-2'>
                {text.tags.slice(0, 3).map((tag) => (
                  <span key={tag} className='rounded-full border border-brand-gold/10 px-2.5 py-1 text-xs text-brand-cream/55'>
                    {tag}
                  </span>
                ))}
              </div>

              <Button
                onClick={() => current?.id === station.id && playing ? togglePlay() : playRadioChannel(station)}
                variant={current?.streamUrl === station.streamUrl && playing ? 'secondary' : 'primary'}
                className='w-full'
              >
                {current?.streamUrl === station.streamUrl && playing
                  ? t(locale, "radio.page.stop")
                  : t(locale, "radio.page.listen")}
              </Button>
            </Card>
          );
        })}
      </section>

      {filteredStations.length === 0 && (
        <Card className='p-8 text-center'>
          <h2 className='text-xl font-bold text-brand-gold'>{t(locale, "radio.page.no-match")}</h2>
          <p className='mt-2 arabic-muted'>{t(locale, "radio.page.no-match-hint")}</p>
        </Card>
      )}

      <Card className='border-brand-gold/10 bg-black/10 p-5'>
        <h2 className='text-lg font-bold text-brand-gold'>{t(locale, "radio.page.notes-title")}</h2>
        <p className='mt-2 text-sm leading-7 arabic-muted'>{t(locale, "radio.page.notes")}</p>
      </Card>
    </Container>
  );
}
