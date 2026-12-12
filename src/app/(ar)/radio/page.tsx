'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Container } from '@/components/ui/container';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { getRadioChannels, type RadioCategory, type RadioChannel } from '@/features/audio/services/radio';
import { useLanguage } from '@/components/layout/language-provider';

const stations = getRadioChannels();
const STORAGE_KEYS = {
  current: 'zikr_radio_current_station_v1',
  volume: 'zikr_radio_volume_v1',
  recent: 'zikr_radio_recent_v1',
} as const;

// Station names, descriptions and tags are the stations' own words and stay Arabic; the
// chrome around them follows the page language.
const copy = {
  ar: {
    filterAll: 'كل الإذاعات',
    filterQuran: 'إذاعة القرآن',
    filterReciter: 'إذاعات القرّاء',
    heading: 'إذاعة ذِكرٌ',
    intro:
      'بثوث القرآن الكريم وإذاعات القرّاء، مع بحث وتصنيفات صحيحة وتحكم بالصوت. تُحفظ المحطة الأخيرة ومستوى الصوت على هذا الجهاز، ويمكنك استئنافها بضغطة واحدة.',
    stationCount: (count: number) => `${count} محطة متاحة`,
    searchPlaceholder: 'ابحث باسم القارئ أو نوع التلاوة...',
    liveNow: 'مباشر الآن',
    readyToResume: 'جاهز للاستئناف',
    stopRadio: 'إيقاف الإذاعة',
    resumeRadio: 'استئناف الإذاعة',
    volumeLabel: 'مستوى الصوت',
    recentTitle: 'استمعت إليها مؤخرًا',
    liveTag: '● مباشر',
    stop: 'إيقاف',
    listenNow: 'استماع الآن',
    noMatchTitle: 'لم نجد محطة مطابقة',
    noMatchBody: 'جرّب اسم قارئ آخر أو أعد الفلتر إلى كل الإذاعات.',
    notesTitle: 'ملاحظات حول البث',
    notesBody:
      'الإذاعات تعتمد على بثوث خارجية. قد يتوقف المصدر مؤقتًا أو يمنع البث في بعض الشبكات والمتصفحات؛ لا يبدأ الصوت تلقائيًا بعد فتح الصفحة، ويمكنك استئناف آخر محطة محفوظة يدويًا.',
    errFallback: 'المحطة الأساسية مش متاحة، بنجرب رابط بديل لنفس المحطة.',
    errSwitched: (from: string, to: string) => `محطة "${from}" مش متاحة حاليًا، نقلناك تلقائيًا إلى "${to}".`,
    errPlay: 'تعذر تشغيل هذه المحطة. قد يكون البث الخارجي متوقفًا أو غير متاح من المتصفح؛ جرّب محطة أخرى.',
    errStalled: 'توقف وصول بيانات البث مؤقتًا. انتظر قليلًا أو اختر محطة أخرى.',
    errBlocked: 'لم يسمح الجهاز بتشغيل البث أو تعذر الوصول إلى المصدر. اضغط استماع مرة أخرى أو اختر محطة أخرى.',
    errResume: 'تعذر استئناف التشغيل. تحقق من اتصال الإنترنت ثم حاول مجددًا.',
  },
  en: {
    filterAll: 'All stations',
    filterQuran: 'Quran radio',
    filterReciter: 'Reciter stations',
    heading: 'ZIKR Radio',
    intro:
      'Quran and reciter streams, with search, categories and volume control. The last station and the volume level are kept on this device, and you can pick up where you left off with one tap.',
    stationCount: (count: number) => `${count} stations available`,
    searchPlaceholder: 'Search by reciter name or kind of recitation...',
    liveNow: 'Live now',
    readyToResume: 'Ready to resume',
    stopRadio: 'Stop the radio',
    resumeRadio: 'Resume the radio',
    volumeLabel: 'Volume',
    recentTitle: 'Recently played',
    liveTag: '● Live',
    stop: 'Stop',
    listenNow: 'Listen now',
    noMatchTitle: 'No station matches that',
    noMatchBody: 'Try another reciter name, or set the filter back to all stations.',
    notesTitle: 'About the streams',
    notesBody:
      'The stations are external streams. A source can pause, or block playback on some networks and browsers. Audio never starts by itself when the page opens, and you can resume the last saved station by hand.',
    errFallback: 'The main station is unreachable, so we are trying its backup link.',
    errSwitched: (from: string, to: string) => `"${from}" is not available right now, so we moved you to "${to}".`,
    errPlay: 'This station would not play. The external stream may be down or blocked by the browser; try another station.',
    errStalled: 'The stream data stopped arriving for a moment. Wait a little, or pick another station.',
    errBlocked: 'The device did not allow playback, or the source could not be reached. Press listen again, or pick another station.',
    errResume: 'Playback could not resume. Check your internet connection and try again.',
  },
} as const;

type RadioCopy = (typeof copy)['ar'] | (typeof copy)['en'];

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
  const { isEnglish } = useLanguage();
  const text: RadioCopy = copy[isEnglish ? 'en' : 'ar'];
  const FILTERS: Array<{ id: 'all' | RadioCategory; label: string }> = [
    { id: 'all', label: text.filterAll },
    { id: 'quran', label: text.filterQuran },
    { id: 'reciter', label: text.filterReciter },
  ];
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
      const categoryMatch = filter === 'all' || station.category === filter;
      const haystack = [station.name, station.description, ...station.tags].join(' ').toLowerCase();
      return categoryMatch && (!q || haystack.includes(q));
    });
  }, [filter, query]);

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
        setError(text.errFallback);
        playRadioChannel(retry);
        return;
      }
      const currentIndex = stations.findIndex((entry) => entry.id === station.id);
      const nextStation = currentIndex >= 0
        ? stations.slice(currentIndex + 1).concat(stations.slice(0, currentIndex)).find((entry) => entry.id !== station.id)
        : undefined;
      if (nextStation) {
        setError(text.errSwitched(station.name, nextStation.name));
        playRadioChannel(nextStation);
        return;
      }
      setError(text.errPlay);
      setPlaying(false);
    });

    audio.addEventListener('stalled', () => {
      if (audioRef.current !== audio) return;
      setError(text.errStalled);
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
        setError(text.errBlocked);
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
            setError(text.errResume);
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
    <Container className={`space-y-8 py-10 ${isEnglish ? 'text-left' : 'text-right'}`} dir={isEnglish ? 'ltr' : 'rtl'}>
      <section className='space-y-4'>
        <div className='flex flex-col gap-3 md:flex-row md:items-end md:justify-between'>
          <div>
            <p className='text-xs uppercase tracking-[0.25em] text-brand-cream/40'>ZIKR LIVE RADIO</p>
            <h1 className='text-4xl font-bold text-brand-gold'>{text.heading}</h1>
            <p className='mt-2 max-w-3xl leading-8 arabic-muted'>{text.intro}</p>
          </div>
          <div className='rounded-full border border-brand-gold/15 bg-brand-gold/5 px-4 py-2 text-sm text-brand-gold'>
            {text.stationCount(stations.length)}
          </div>
        </div>

        <div className='grid gap-3 md:grid-cols-[1fr_auto]'>
          <input
            type='search'
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={text.searchPlaceholder}
            className='w-full rounded-xl border border-brand-gold/20 bg-black/20 px-4 py-3 text-brand-cream placeholder:text-brand-cream/35 focus:border-brand-gold/50 focus:outline-none'
          />
          <div className='flex flex-wrap gap-2'>
            {FILTERS.map((item) => (
              <Button
                key={item.id}
                variant={filter === item.id ? 'primary' : 'outline'}
                onClick={() => setFilter(item.id)}
              >
                {item.label}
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
                {playing ? text.liveNow : text.readyToResume}
              </span>
              <h2 className='mt-2 text-2xl font-bold text-brand-gold'>{current.name}</h2>
              <p className='mt-1 text-sm arabic-muted'>{current.description}</p>
            </div>
            <button
              onClick={togglePlay}
              aria-label={playing ? text.stopRadio : text.resumeRadio}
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
              aria-label={text.volumeLabel}
            />
          </div>
        </Card>
      )}

      {recentStations.length > 0 && (
        <section className='space-y-3'>
          <h2 className='text-xl font-bold text-brand-gold'>{text.recentTitle}</h2>
          <div className='flex flex-wrap gap-2'>
            {recentStations.map((station) => (
              <Button key={station.id} variant='outline' onClick={() => playRadioChannel(station)}>
                {station.name.replace('إذاعة القرآن - ', '').replace('إذاعة القرآن الكريم - ', '')}
              </Button>
            ))}
          </div>
        </section>
      )}

      <section className='grid gap-4 md:grid-cols-2 lg:grid-cols-3'>
        {filteredStations.map((station) => (
          <Card key={station.id} className='space-y-4 border-brand-gold/10'>
            <div className='flex items-start justify-between gap-3'>
              <div>
                <h2 className='text-lg font-bold text-brand-gold'>{station.name}</h2>
                <p className='mt-1 text-sm leading-6 arabic-muted'>{station.description}</p>
              </div>
              {current?.streamUrl === station.streamUrl && playing && (
                <span className='shrink-0 text-xs text-emerald-300'>{text.liveTag}</span>
              )}
            </div>

            <div className='flex flex-wrap gap-2'>
              {station.tags.slice(0, 3).map((tag) => (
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
              {current?.streamUrl === station.streamUrl && playing ? text.stop : text.listenNow}
            </Button>
          </Card>
        ))}
      </section>

      {filteredStations.length === 0 && (
        <Card className='p-8 text-center'>
          <h2 className='text-xl font-bold text-brand-gold'>{text.noMatchTitle}</h2>
          <p className='mt-2 arabic-muted'>{text.noMatchBody}</p>
        </Card>
      )}

      <Card className='border-brand-gold/10 bg-black/10 p-5'>
        <h2 className='text-lg font-bold text-brand-gold'>{text.notesTitle}</h2>
        <p className='mt-2 text-sm leading-7 arabic-muted'>{text.notesBody}</p>
      </Card>
    </Container>
  );
}
