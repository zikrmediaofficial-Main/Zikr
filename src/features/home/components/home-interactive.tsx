'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { convertTo12Hour, getPrayerTimes, getPrayerTimesByCity, getMinutesOfDayInTimeZone } from '@/features/prayer/services/prayer-times';
import type { PrayerTimes } from '@/lib/types/prayer';
import { resolveLocationLabel } from '@/lib/location/reverse-geocode';
import { OpenStreetMapAttribution } from '@/components/location/openstreetmap-attribution';
import { getSavedPrayerLocation, persistPrayerLocation, type SavedPrayerLocation } from '@/features/prayer/services/saved-prayer-location';
import { resolveIcon } from '@/components/ui/icon-registry';
import { LocaleLink } from '@/components/layout/locale-link';

type Locale = 'ar' | 'en';
type Props = { locale: Locale; showPrayerTimes?: boolean; compact?: boolean };

const prayerNames = [
  { key: 'Fajr', ar: 'الفجر', en: 'Fajr' },
  { key: 'Sunrise', ar: 'الشروق', en: 'Sunrise' },
  { key: 'Dhuhr', ar: 'الظهر', en: 'Dhuhr' },
  { key: 'Asr', ar: 'العصر', en: 'Asr' },
  { key: 'Maghrib', ar: 'المغرب', en: 'Maghrib' },
  { key: 'Isha', ar: 'العشاء', en: 'Isha' },
] as const;
type PrayerKey = (typeof prayerNames)[number]['key'];
type MainPrayerKey = Exclude<PrayerKey, 'Sunrise'>;


function toMinutes(value: string): number {
  const match = value.match(/^(\d{1,2}):(\d{2})/);
  return match ? Number(match[1]) * 60 + Number(match[2]) : 0;
}

function getPrayerState(
  timings: PrayerTimes,
  now: Date,
  timeZone?: string,
): { active: MainPrayerKey | null; next: MainPrayerKey } {
  const currentMinutes = getMinutesOfDayInTimeZone(now, timeZone);
  const keys: MainPrayerKey[] = ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];

  let active: MainPrayerKey | null = null;
  for (let index = keys.length - 1; index >= 0; index -= 1) {
    if (currentMinutes >= toMinutes(timings[keys[index]])) {
      active = keys[index];
      break;
    }
  }

  const activeIndex = active === null ? -1 : keys.indexOf(active);
  return {
    active,
    next: keys[(activeIndex + 1) % keys.length],
  };
}

function Clock({ locale }: { locale: Locale }) {
  // Start as null so the server and the initial client render both emit the
  // same placeholder; the real (locale/timezone-dependent) time is only
  // rendered after mount to avoid a server/client hydration mismatch.
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    setNow(new Date());
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const time = now
    ? now.toLocaleTimeString('en-GB', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      })
    : '--:--:--';
  const date = now
    ? now.toLocaleDateString(locale === 'en' ? 'en-US' : 'ar-EG', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    : '';

  return (
    <div className="mt-4 flex min-h-[68px] flex-col items-center gap-1.5 pt-1" aria-live="polite">
      <div className="inline-flex items-center gap-3 rounded-full border border-brand-gold/20 bg-black/25 px-5 py-2.5">
        <span className="h-2 w-2 shrink-0 rounded-full bg-brand-gold" aria-hidden="true" />
        <time className="font-mono text-2xl font-bold tracking-wider text-brand-gold tabular-nums">{time}</time>
      </div>
      <span className="text-xs text-brand-cream/45" dir={locale === 'en' ? 'ltr' : 'rtl'}>
        {date}
      </span>
    </div>
  );
}

function PrayerTimesPanel({ locale, compact = false }: { locale: Locale; compact?: boolean }) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const [prayerTimes, setPrayerTimes] = useState<PrayerTimes | null>(null);
  const [savedLocation, setSavedLocation] = useState<SavedPrayerLocation | null>(null);
  const [cityInput, setCityInput] = useState('');
  const [now, setNow] = useState<Date | null>(null);
  const [loading, setLoading] = useState(false);
  const [visible, setVisible] = useState(false);
  const [ready, setReady] = useState(false);
  const isEnglish = locale === 'en';

  useEffect(() => {
    setNow(new Date());
    const id = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const node = sectionRef.current;
    if (!node || !('IntersectionObserver' in window)) {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        setVisible(true);
        observer.disconnect();
      }
    }, { rootMargin: '500px 0px' });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const applyLocation = useCallback(async (location: SavedPrayerLocation, timings: PrayerTimes) => {
    setSavedLocation(location);
    setPrayerTimes(timings);
    await persistPrayerLocation(location);
  }, []);

  const loadSavedLocation = useCallback(async () => {
    const location = await getSavedPrayerLocation();
    if (!location) {
      setReady(true);
      return false;
    }

    setSavedLocation(location);
    try {
      const response = await getPrayerTimes(location.latitude, location.longitude);
      if (response?.data?.timings) {
        setPrayerTimes(response.data.timings as PrayerTimes);
        const timezone = response.data.meta.timezone || location.timezone;
        if (timezone !== location.timezone) {
          await persistPrayerLocation({ ...location, timezone, updatedAt: new Date().toISOString() });
        }
      }
    } catch {
      // The saved location remains authoritative even if fetching today's schedule fails.
    }

    setReady(true);
    return true;
  }, []);

  const chooseCurrentLocation = useCallback(() => {
    if (!navigator.geolocation) {
      setReady(true);
      return;
    }
    setLoading(true);
    navigator.geolocation.getCurrentPosition(
      async ({ coords: { latitude, longitude } }) => {
        try {
          const response = await getPrayerTimes(latitude, longitude);
          if (!response?.data?.timings) return;
          const label = await resolveLocationLabel(latitude, longitude);
          const location: SavedPrayerLocation = {
            city: label ?? (isEnglish ? 'Current location' : 'موقعك الحالي'),
            latitude,
            longitude,
            timezone: response.data.meta.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone,
            isDefault: true,
            updatedAt: new Date().toISOString(),
          };
          await applyLocation(location, response.data.timings as PrayerTimes);
        } finally {
          setLoading(false);
          setReady(true);
        }
      },
      () => {
        setLoading(false);
        setReady(true);
      },
      { timeout: 6000, maximumAge: 300000 },
    );
  }, [applyLocation, isEnglish]);


  const loadCity = useCallback(async (city: string) => {
    setLoading(true);
    try {
      const response = await getPrayerTimesByCity(city);
      if (!response?.data?.timings) return;
      const location: SavedPrayerLocation = {
        city,
        country: null,
        latitude: response.data.meta.latitude,
        longitude: response.data.meta.longitude,
        timezone: response.data.meta.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone,
        isDefault: true,
        updatedAt: new Date().toISOString(),
      };
      await applyLocation(location, response.data.timings as PrayerTimes);
      setCityInput('');
    } finally {
      setLoading(false);
      setReady(true);
    }
  }, [applyLocation]);

  useEffect(() => {
    if (!visible) return;
    let disposed = false;
    void (async () => {
      try {
        const found = await loadSavedLocation();
        if (!found && !disposed) chooseCurrentLocation();
      } catch {
        // A storage or network failure must not leave the grid in a loading
        // state for ever; the panel falls back to its honest empty message.
      } finally {
        if (!disposed) setReady(true);
      }
    })();
    return () => { disposed = true; };
  }, [chooseCurrentLocation, loadSavedLocation, visible]);

  const submitCity = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const city = cityInput.trim();
    if (!city) return;
    void loadCity(city);
  };

  const prayerState = prayerTimes && now
    ? getPrayerState(prayerTimes, now, savedLocation?.timezone)
    : { active: null as MainPrayerKey | null, next: 'Fajr' as MainPrayerKey };

  return (
    <section
      ref={sectionRef}
      className={compact ? 'text-left' : 'mt-8 border-t border-brand-gold/10 pt-8 text-left'}
      aria-labelledby="prayer-times-heading"
    >
      <div className="mx-auto w-full max-w-7xl">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div dir={isEnglish ? 'ltr' : 'rtl'}>
            <p className="mb-2 text-xs font-semibold uppercase tracking-[0.2em] text-brand-gold/45">{isEnglish ? 'Prayer Times' : 'مواقيت الصلاة'}</p>
            <h2 id="prayer-times-heading" className="text-2xl font-bold text-brand-gold">{isEnglish ? "Today's Prayer Times" : 'أوقات الصلاة اليوم'}</h2>
            <p className="mt-1 text-sm text-brand-cream/40">
              {savedLocation ? (
                <>{savedLocation.city} · {isEnglish ? 'Saved for you' : 'محفوظة لموقعك'}</>
              ) : ready ? (
                isEnglish ? 'Choose your city or location' : 'اختر مدينتك أو موقعك'
              ) : loading ? (
                isEnglish ? 'Loading…' : 'جاري التحميل…'
              ) : null}
            </p>
            {savedLocation && !prayerTimes && ready ? (
              <p className="mt-1 text-xs text-warn">
                {isEnglish
                  ? "The times did not load. Try a city, or your location."
                  : 'تعذر تحميل المواقيت الآن. جرّب اسم مدينتك أو موقعك.'}
              </p>
            ) : null}
            {savedLocation && prayerTimes && (
              <OpenStreetMapAttribution
                locale={locale}
                className="mt-1 text-[11px] text-brand-cream/35"
              />
            )}
          </div>
          <form onSubmit={submitCity} className="flex w-full gap-2 sm:w-auto" dir={isEnglish ? 'ltr' : 'rtl'}>
            <input value={cityInput} onChange={event => setCityInput(event.target.value)} placeholder={isEnglish ? 'City name' : 'اسم المدينة'} aria-label={isEnglish ? 'City name' : 'اسم المدينة'} className="min-w-0 flex-1 rounded-xl border border-brand-gold/15 bg-black/20 px-3 py-2 text-sm text-brand-cream outline-none focus:border-brand-gold/45 sm:w-36 sm:flex-none" />
            <button type="submit" disabled={loading} className="rounded-xl border border-brand-gold/25 px-4 py-2 text-sm font-semibold text-brand-gold">{isEnglish ? 'Save city' : 'حفظ المدينة'}</button>
            <button type="button" onClick={chooseCurrentLocation} disabled={loading} className="rounded-xl border border-brand-gold/15 px-3 py-2 text-sm text-brand-cream/60">{isEnglish ? 'Use my location' : 'استخدم موقعي'}</button>
          </form>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-2 min-[360px]:grid-cols-3 md:grid-cols-6 md:gap-3">
          {prayerNames.map(({ key, ar, en }) => {
            const active = prayerState.active === key;
            const next = prayerState.next === key;
            const value = prayerTimes?.[key]
              ? convertTo12Hour(prayerTimes[key], !isEnglish)
              : (ready ? '--:--' : '···');
            return (
              <div key={key} className={active ? 'min-h-[90px] rounded-2xl border border-brand-gold/60 bg-brand-gold/10 p-3 text-center' : next ? 'min-h-[90px] rounded-2xl border border-brand-gold/30 bg-brand-gold/5 p-3 text-center' : 'min-h-[90px] rounded-2xl border border-brand-gold/10 bg-black/15 p-3 text-center'}>
                <p className="text-xs text-brand-gold/60" dir={isEnglish ? 'ltr' : 'rtl'}>{isEnglish ? en : ar}</p>
                <p className="mt-2 text-lg font-bold text-brand-cream tabular-nums">{value}</p>
                {active && <span className="mt-1 inline-block rounded-full bg-brand-gold/10 px-2 py-0.5 text-[10px] font-bold text-brand-gold">{isEnglish ? 'Now' : 'الآن'}</span>}
                {!active && next && <span className="mt-1 inline-block text-[10px] font-semibold text-brand-gold/45">{isEnglish ? 'Next' : 'التالية'}</span>}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export function HomeInteractive({ locale, showPrayerTimes = true, compact = false }: Props) {
  return (
    <>
      <Clock locale={locale} />
      {showPrayerTimes && <PrayerTimesPanel locale={locale} compact={compact} />}
    </>
  );
}


/**
 * The essentials strip: the four things a reader opens the site for, in one row.
 *
 * Every number here is real or absent. The next prayer and its countdown come from
 * the same saved location and the same service the prayer panel uses; when there is
 * no saved location yet, or the lookup fails, the tile says so and links to the page
 * that fixes it rather than showing a plausible time.
 *
 * Nothing here starts in a loading state. This strip is prerendered, so the server
 * would print "Loading…" as the tile's value: a reader without JavaScript would read
 * it forever, in the same type as a real time. The tile starts on the empty state it
 * already had for a reader with no saved city, and the real time replaces it once the
 * location and the times resolve.
 */
export function HomeEssentials({ locale }: { locale: Locale }) {
  const isEnglish = locale === 'en';
  const [timings, setTimings] = useState<PrayerTimes | null>(null);
  const [city, setCity] = useState<string | null>(null);
  const [state, setState] = useState<'ready' | 'nolocation' | 'failed'>('nolocation');
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    setNow(new Date());
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const location = await getSavedPrayerLocation();
      if (cancelled) return;
      if (!location) {
        setState('nolocation');
        return;
      }
      setCity(location.city);
      // A lookup that never answers must not sit on "Loading…" forever: after eight
      // seconds the tile says the times did not load and links to the page that can.
      const timeout = new Promise<'timeout'>(resolve => setTimeout(() => resolve('timeout'), 8000));
      try {
        const response = await Promise.race([getPrayerTimes(location.latitude, location.longitude), timeout]);
        if (response === 'timeout') {
          if (!cancelled) setState('failed');
          return;
        }
        if (cancelled) return;
        if (response?.data?.timings) {
          setTimings(response.data.timings as PrayerTimes);
          setState('ready');
        } else {
          setState('failed');
        }
      } catch {
        if (!cancelled) setState('failed');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const next = timings && now ? getPrayerState(timings, now) : null;
  const nextKey = next?.next ?? null;
  const nextLabel = nextKey ? prayerNames.find(p => p.key === nextKey) : null;
  const nextTime = timings && nextKey ? timings[nextKey] : null;
  const countdown = (() => {
    if (!timings || !now || !nextKey) return null;
    const minutesNow = getMinutesOfDayInTimeZone(now, Intl.DateTimeFormat().resolvedOptions().timeZone);
    let delta = toMinutes(timings[nextKey]) - minutesNow;
    if (delta <= 0) delta += 24 * 60;
    const h = Math.floor(delta / 60);
    const m = delta % 60;
    return h > 0 ? `${h}:${String(m).padStart(2, '0')}` : `${m}`;
  })();

  const tiles = [
    {
      key: 'prayer',
      icon: 'MoonStar',
      title: isEnglish ? 'Next prayer' : 'الصلاة القادمة',
      value:
        state === 'ready' && nextLabel && nextTime
          ? `${isEnglish ? nextLabel.en : nextLabel.ar} · ${convertTo12Hour(nextTime, !isEnglish)}`
          : state === 'failed'
            ? (isEnglish ? 'Times did not load' : 'تعذر تحميل المواقيت')
            : (isEnglish ? 'Choose your city' : 'اختر مدينتك'),
      meta:
        state === 'ready' && countdown
          ? (isEnglish ? `in ${countdown}` : `بعد ${countdown}`)
          : city
            ? city
            : (isEnglish ? 'Prayer times' : 'مواقيت الصلاة'),
      href: '/prayer-times',
    },
    {
      key: 'wird',
      icon: 'BookOpen',
      title: isEnglish ? 'Your daily wird' : 'وردك اليومي',
      value: isEnglish ? 'Start or continue' : 'ابدأ أو تابع',
      meta: isEnglish ? 'A short daily portion' : 'جزء يومي قصير',
      href: '/wird',
    },
    {
      key: 'tasbeeh',
      icon: 'CircleDot',
      title: isEnglish ? 'Tasbih' : 'التسبيح',
      value: isEnglish ? 'Count' : 'عدّ',
      meta: isEnglish ? 'Kept on this device' : 'محفوظ على جهازك',
      href: '/tasbeeh',
    },
    {
      key: 'qibla',
      icon: 'Navigation',
      title: isEnglish ? 'Qibla' : 'القبلة',
      value: isEnglish ? 'Find direction' : 'حدد الاتجاه',
      meta: isEnglish ? 'From your device' : 'من جهازك',
      href: '/qibla',
    },
  ] as const;

  return (
    <section aria-label={isEnglish ? 'The essentials' : 'الأساسيات'} className="border-b border-brand-gold/15 px-3 py-6 sm:px-4 sm:py-7">
      <div className="mx-auto grid w-full max-w-6xl grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
        {tiles.map(tile => {
          const Icon = resolveIcon(tile.icon);
          return (
            <LocaleLink
              key={tile.key}
              href={tile.href}
              className="group flex min-h-[92px] flex-col justify-between rounded-2xl border border-brand-gold/20 bg-white/70 p-3.5 text-start shadow-[0_1px_0_rgba(255,255,255,.7)_inset,0_10px_28px_-22px_rgba(7,46,42,.35)] transition duration-200 hover:-translate-y-0.5 hover:border-brand-gold/45 motion-reduce:transform-none motion-reduce:transition-none"
            >
              <span className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#74551a]">
                <Icon className="h-4 w-4 shrink-0 text-[#8a6828]" aria-hidden="true" />
                {tile.title}
              </span>
              <span className="mt-2 block text-sm font-bold text-[#12211c] tabular-nums">{tile.value}</span>
              <span className="mt-1 block text-[11px] text-[#3d4a45]">{tile.meta}</span>
            </LocaleLink>
          );
        })}
      </div>
    </section>
  );
}
