"use client";

import { useEffect, useMemo, useState } from "react";
import { Container } from "@/components/ui/container";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { useLanguage } from "@/components/layout/language-provider";
import {
  DEFAULT_GOVERNORATE_ID,
  RAMADAN_GOVERNORATES,
  RAMADAN_REGION_LABELS,
  findGovernorate,
  requireGovernorate,
  governorateName,
  type RamadanRegion,
} from "@/features/ramadan/data/governorates";
import { OFFICIAL_PLAYERS, PLAYABLE_STREAMS, QURAN_RADIO, stationForGovernorate } from "@/features/ramadan/data/ramadan-streams";
import { RamadanAudioBar, RamadanAudioProvider, useRamadanAudio } from "@/features/ramadan/components/ramadan-audio";
import { RamadanCountdown } from "@/features/ramadan/components/ramadan-countdown";
import { RamadanKhatmah } from "@/features/ramadan/components/ramadan-khatmah";
import { RamadanNights } from "@/features/ramadan/components/ramadan-nights";
import { RamadanClips } from "@/features/ramadan/components/ramadan-clips";
import { RamadanTawasheeh } from "@/features/ramadan/components/ramadan-tawasheeh";
import { RamadanNotificationsCard } from "@/features/ramadan/components/ramadan-notifications-card";
import {
  addDays,
  createKhatmah,
  daysBetween,
  localIsoDate,
  markTodayComplete,
  readStoredKhatmah,
  setJuzRead,
  summariseKhatmah,
  writeStoredKhatmah,
  type KhatmahState,
} from "@/features/ramadan/services/khatmah";
import { buildRamadanDayTimings, toArabicDigits, type RamadanDayTimings } from "@/features/ramadan/services/day-timings";
import { lastTenNights, ramadanSeason } from "@/features/ramadan/services/ramadan-season";
import {
  buildRamadanNotificationPlan,
  cancelRamadanNotifications,
  ramadanNotificationOutcome,
  ramadanNotificationsSupported,
  readRamadanNotificationPreference,
  scheduleRamadanNotifications,
  writeRamadanNotificationPreference,
  type RamadanNotificationOutcome,
} from "@/features/ramadan/services/ramadan-notifications";
import { getPrayerTimesByCity } from "@/features/prayer/services/prayer-times";
import "../ramadan-theme.css";

const GOVERNORATE_STORAGE_KEY = "zikr.ramadan.governorate.v1";
const REGION_ORDER: RamadanRegion[] = ["greater-cairo", "alexandria", "delta", "canal", "upper-egypt", "frontier"];

export interface RamadanSeasonRow {
  id: string;
  slug: string;
  titleAr: string;
  titleEn: string;
  date: string;
  daysAway: number;
  confidence: string;
  links: Array<{ label: string; href: string }>;
}

interface RamadanPageProps {
  /** 1 Ramadan as the occasions catalogue has it, when the catalogue answered. */
  ramadanStartDate: string | null;
  /** How sure 1 Ramadan is: a calculated Hijri date can move by a day. */
  ramadanStartConfidence: string | null;
  seasonRows: RamadanSeasonRow[];
  seasonError: boolean;
}

function Lanterns() {
  return (
    <div className="ramadan-lanterns" aria-hidden="true">
      {[0, 1, 2].map((index) => (
        <svg key={index} viewBox="0 0 24 34" fill="none" stroke="currentColor" strokeWidth="1.4">
          <path d="M12 1v4" />
          <path d="M8 5h8l1.5 4-1.5 15H8L6.5 9 8 5Z" />
          <path d="M9 12h6M9 17h6" />
          <path d="M10 29h4l-2 4-2-4Z" />
        </svg>
      ))}
    </div>
  );
}

function dateLabel(isoDate: string, isEnglish: boolean): string {
  return new Date(`${isoDate}T00:00:00Z`).toLocaleDateString(isEnglish ? "en-GB" : "ar-EG", {
    timeZone: "UTC",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function RamadanInner({ ramadanStartDate, ramadanStartConfidence, seasonRows, seasonError }: RamadanPageProps) {
  const { isEnglish } = useLanguage();
  const t = (ar: string, en: string) => (isEnglish ? en : ar);
  const { play, current, playing } = useRamadanAudio();

  const [todayIso, setTodayIso] = useState<string | null>(null);
  const [governorateId, setGovernorateId] = useState<string>(DEFAULT_GOVERNORATE_ID);
  const [timingsToday, setTimingsToday] = useState<RamadanDayTimings | null>(null);
  const [timingsTomorrow, setTimingsTomorrow] = useState<RamadanDayTimings | null>(null);
  const [timingsLoading, setTimingsLoading] = useState(false);
  const [timingsError, setTimingsError] = useState<string | null>(null);
  const [khatmah, setKhatmah] = useState<KhatmahState | null>(null);
  // `requested` is the reader's wish; the card shows it, but nothing says the
  // reminders are set until the device has answered. See the effect below.
  const [notificationsRequested, setNotificationsRequested] = useState(false);
  const [notificationOutcome, setNotificationOutcome] = useState<RamadanNotificationOutcome>({ status: "idle" });
  const [notificationsSupported, setNotificationsSupported] = useState(false);

  // The date and the saved choices are read after mount: the server renders this
  // page too, and a governorate or a calendar day taken from the server's clock
  // would mismatch the reader's own.
  useEffect(() => {
    setTodayIso(localIsoDate());
    setNotificationsSupported(ramadanNotificationsSupported());
    setNotificationsRequested(readRamadanNotificationPreference(window.localStorage));
    try {
      const stored = window.localStorage.getItem(GOVERNORATE_STORAGE_KEY);
      if (stored && findGovernorate(stored)) setGovernorateId(stored);
    } catch {
      // Storage blocked: Cairo stays the default.
    }
  }, []);

  const governorate = requireGovernorate(governorateId);

  const season = useMemo(() => {
    if (!todayIso) return null;
    return ramadanSeason(todayIso, ramadanStartDate);
  }, [todayIso, ramadanStartDate]);

  const summary = useMemo(() => {
    if (!khatmah || !todayIso || !season) return null;
    return summariseKhatmah(khatmah, todayIso, season.days);
  }, [khatmah, todayIso, season]);

  useEffect(() => {
    if (!season) return;
    setKhatmah(readStoredKhatmah(season.startDate, typeof window === "undefined" ? null : window.localStorage));
  }, [season]);

  useEffect(() => {
    if (!khatmah) return;
    writeStoredKhatmah(khatmah, typeof window === "undefined" ? null : window.localStorage);
  }, [khatmah]);

  useEffect(() => {
    if (!todayIso) return;
    let cancelled = false;
    setTimingsLoading(true);
    setTimingsError(null);
    void (async () => {
      const [todayData, tomorrowData] = await Promise.all([
        getPrayerTimesByCity(governorate.prayerCity, "Egypt", todayIso),
        getPrayerTimesByCity(governorate.prayerCity, "Egypt", addDays(todayIso, 1)),
      ]);
      if (cancelled) return;
      setTimingsToday(buildRamadanDayTimings(todayData));
      setTimingsTomorrow(buildRamadanDayTimings(tomorrowData));
      setTimingsLoading(false);
      if (!todayData) {
        setTimingsError(
          t(
            "تعذّر جلب مواقيت المحافظة دلوقتي. المواقيت اللي فاتت مش بتتعرض مكانها، جرّب تاني بعد شوية.",
            "The governorate's times could not be loaded just now. Nothing older is shown in their place; try again in a moment.",
          ),
        );
      }
    })();
    return () => {
      cancelled = true;
    };
    // t() is a render-time helper; the effect depends on the governorate and the day only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [governorate.prayerCity, todayIso, isEnglish]);

  const changeGovernorate = (id: string) => {
    setGovernorateId(id);
    try {
      window.localStorage.setItem(GOVERNORATE_STORAGE_KEY, id);
    } catch {
      // Not fatal: the choice simply will not be remembered.
    }
  };

  const station = stationForGovernorate(governorate.stationId);
  const nights = season ? lastTenNights(season.startDate, season.days) : [];
  const insideLastTen = Boolean(summary && summary.dayIndex !== null && summary.dayIndex >= 21);
  const daysToStart = season && todayIso ? daysBetween(todayIso, season.startDate) : 0;
  const governorateLabel = governorateName(governorate, isEnglish);

  const notificationPlan = useMemo(() => {
    if (!todayIso || !season || !timingsToday) return [];
    return buildRamadanNotificationPlan({
      now: new Date(),
      timeZone: timingsToday.timeZone,
      todayIso,
      tomorrowIso: addDays(todayIso, 1),
      dayIndex: summary?.dayIndex ?? null,
      seasonDays: season.days,
      timingsToday,
      timingsTomorrow,
    });
  }, [todayIso, season, timingsToday, timingsTomorrow, summary?.dayIndex]);

  const notificationSignature = notificationPlan.map((entry) => `${entry.kind}@${entry.at.toISOString()}`).join("|");

  // The plan is rebuilt from the governorate's timings, so a moved iftar moves the
  // reminder with it. The signature keeps an unchanged plan from being rewritten on
  // every render.
  useEffect(() => {
    if (!notificationsRequested) {
      setNotificationOutcome({ status: "idle" });
      void cancelRamadanNotifications();
      return;
    }
    if (notificationPlan.length === 0) return;
    let cancelled = false;
    setNotificationOutcome({ status: "scheduling" });
    void scheduleRamadanNotifications(notificationPlan)
      .then((result) => {
        if (cancelled) return;
        const outcome = ramadanNotificationOutcome(result.scheduled, notificationPlan.length);
        setNotificationOutcome(outcome);
        // The stored preference follows the device, not the tap: "on" only when a
        // reminder is actually on it, so the next visit does not read a wish as a fact.
        const set = outcome.status === "on" || outcome.status === "partial";
        writeRamadanNotificationPreference(set, window.localStorage);
        if (!set) setNotificationsRequested(false);
      })
      .catch((error) => {
        if (cancelled) return;
        setNotificationOutcome({ status: "failed", scheduled: 0, planned: notificationPlan.length });
        writeRamadanNotificationPreference(false, window.localStorage);
        setNotificationsRequested(false);
        console.warn("[ramadan] Could not schedule reminders", error);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notificationsRequested, notificationSignature]);

  const toggleNotifications = () => {
    if (notificationsRequested) {
      setNotificationsRequested(false);
      setNotificationOutcome({ status: "idle" });
      writeRamadanNotificationPreference(false, window.localStorage);
      void cancelRamadanNotifications();
      return;
    }
    // Nothing claims "on" here: the switch waits for the device to answer.
    setNotificationsRequested(true);
    setNotificationOutcome({ status: "scheduling" });
  };

  return (
    <Container className="ramadan-season max-w-4xl space-y-6 py-10">
      <header className="space-y-3 text-center">
        <Lanterns />
        <h1 className="text-4xl font-bold text-brand-emerald">{t("رمضان", "Ramadan")}</h1>
        <p className="ramadan-arabic mx-auto max-w-2xl text-ink-soft">
          {t(
            "صفحة بتعيش فيها الشهر: عدّاد مواقيت محافظتك، خطة ختم القرآن وتقدّمها، إذاعة شغالة وإنت بتقرأ، والعشر الأواخر.",
            "A page you live inside for the month: your governorate's countdown, a khatmah plan that keeps its own progress, radio that plays while you read, and the last ten nights.",
          )}
        </p>
        {season ? (
          <p className="text-sm text-ink-faint">
            {t("يبدأ رمضان في ", "Ramadan begins on ")}
            {dateLabel(season.startDate, isEnglish)}
            {season.source === "umalqura"
              ? t(" (تقويم أم القرى، وقد يتغير بالرؤية)", " (Umm al-Qura calendar; the sighting may move it)")
              : t(" (مواعيد الموقع المنشورة)", " (the site's published dates)")}
          </p>
        ) : null}
      </header>

      <Card className="space-y-3">
        <label htmlFor="ramadan-governorate" className="block text-sm font-semibold text-ink">
          {t("محافظتك", "Your governorate")}
        </label>
        <select
          id="ramadan-governorate"
          value={governorateId}
          onChange={(event) => changeGovernorate(event.target.value)}
          className="w-full rounded-xl border border-line-strong bg-paper-raised px-3 py-2.5 text-sm text-ink focus:border-brand-emerald focus:outline-none"
        >
          {REGION_ORDER.map((region) => (
            <optgroup key={region} label={isEnglish ? RAMADAN_REGION_LABELS[region].en : RAMADAN_REGION_LABELS[region].ar}>
              {RAMADAN_GOVERNORATES.filter((entry) => entry.region === region).map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {governorateName(entry, isEnglish)}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        <p className="text-xs leading-6 text-ink-faint">
          {t(
            "المواقيت بتتحسب لمحافظتك انت، مش للقاهرة. الاختيار محفوظ على جهازك.",
            "The times are calculated for your governorate, not for Cairo. The choice is saved on this device.",
          )}
        </p>
      </Card>

      {season && todayIso ? (
        <RamadanCountdown
          isEnglish={isEnglish}
          governorateName={governorateLabel}
          phase={summary?.phase ?? (daysToStart > 0 ? "before" : "during")}
          dayIndex={summary?.dayIndex ?? null}
          totalDays={season.days}
          daysToStart={daysToStart}
          startConfidence={ramadanStartConfidence}
          today={timingsToday}
          tomorrow={timingsTomorrow}
          loading={timingsLoading}
          error={timingsError}
        />
      ) : null}

      {khatmah && summary ? (
        <RamadanKhatmah
          isEnglish={isEnglish}
          state={khatmah}
          summary={summary}
          onToggleJuz={(juz) => setKhatmah((prev) => (prev ? setJuzRead(prev, juz, !prev.readJuz.includes(juz)) : prev))}
          onCompleteToday={() => setKhatmah((prev) => (prev && todayIso ? markTodayComplete(prev, todayIso, season?.days ?? 30) : prev))}
          onReset={() => setKhatmah(createKhatmah(season?.startDate ?? (todayIso ?? localIsoDate())))}
        />
      ) : null}

      <Card className="space-y-4">
        <div>
          <h2 className="text-xl font-bold text-ink">{t("الإذاعة", "Radio")}</h2>
          <p className="text-sm text-ink-soft">
            {t(
              "مشغل واحد بس، بيفضل شغال وإنت بتقرأ. القرآن الكريم أول اختيار دايمًا.",
              "One player, and it keeps playing while you read. Quran radio is always the first choice.",
            )}
          </p>
        </div>

        <div className="rounded-2xl border border-brand-gold/40 bg-brand-gold/10 p-4">
          <p className="text-sm font-semibold text-ink">
            {t("إذاعة محافظة ", "The station for ")}
            {governorateLabel}
          </p>
          <p className="mt-1 text-sm text-ink-soft">
            {governorate.stationId
              ? t("بث عام متحقَّق منه.", "A verified public stream.")
              : t(
                  "مفيش بث عام موثّق لإذاعة المحافظة، فبنشغّل إذاعة القرآن الكريم بدالها بدل ما نحط زر ميت.",
                  "No public stream for this governorate's station is documented, so Quran radio plays in its place rather than a dead button.",
                )}
          </p>
          <Button
            className="mt-3"
            size="sm"
            onClick={() =>
              play({
                id: station.id,
                title: isEnglish ? station.nameEn : station.nameAr,
                urls: [station.url, station.fallbackUrl].filter((url): url is string => Boolean(url)),
                media: station.delivery === "hls" ? "hls" : "audio",
                sourceLabel: isEnglish ? station.sourceEn : station.sourceAr,
              })
            }
          >
            {current?.id === station.id && playing ? t("شغالة دلوقتي", "Playing now") : t("شغّل إذاعة المحافظة", "Play the governorate station")}
          </Button>
        </div>

        <ul className="flex flex-wrap gap-2">
          {PLAYABLE_STREAMS.map((stream) => {
            const active = current?.id === stream.id;
            return (
              <li key={stream.id}>
                <button
                  type="button"
                  onClick={() =>
                    play({
                      id: stream.id,
                      title: isEnglish ? stream.nameEn : stream.nameAr,
                      urls: [stream.url, stream.fallbackUrl].filter((url): url is string => Boolean(url)),
                      media: stream.delivery === "hls" ? "hls" : "audio",
                      sourceLabel: isEnglish ? stream.sourceEn : stream.sourceAr,
                    })
                  }
                  aria-pressed={active}
                  className={`rounded-full border px-3 py-1.5 text-xs transition-colors ${
                    active
                      ? "border-brand-emerald bg-brand-emerald text-brand-cream"
                      : "border-line-strong bg-paper-raised text-ink hover:border-brand-gold"
                  }`}
                >
                  {isEnglish ? stream.nameEn : stream.nameAr}
                </button>
              </li>
            );
          })}
        </ul>

        <div className="rounded-2xl bg-paper-sunk p-4">
          <p className="text-sm font-semibold text-ink">{t("مشغلات الهيئة الوطنية للإعلام", "National Media Authority players")}</p>
          <p className="mt-1 text-xs leading-6 text-ink-faint">
            {t(
              "الإذاعات والقنوات الوطنية بتتسمع من مشغل الهيئة نفسها. الرابط بيوصلك للصفحة الرسمية، مش لبث منسوخ عندنا.",
              "The national stations and channels play from the Authority's own player. The link takes you to the official page, not to a copy we host.",
            )}
          </p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {OFFICIAL_PLAYERS.map((stream) => (
              <li key={stream.id}>
                <a
                  href={stream.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-block rounded-full border border-line-strong bg-paper-raised px-3 py-1.5 text-xs text-ink hover:border-brand-gold"
                >
                  {isEnglish ? stream.nameEn : stream.nameAr}
                </a>
              </li>
            ))}
          </ul>
        </div>
      </Card>

      {season ? <RamadanNights isEnglish={isEnglish} nights={nights} active={insideLastTen} /> : null}


      <RamadanTawasheeh isEnglish={isEnglish} />

      {summary ? <RamadanClips isEnglish={isEnglish} dayIndex={summary.dayIndex} /> : null}

      {season ? (
        <RamadanNotificationsCard
          isEnglish={isEnglish}
          enabled={notificationsRequested}
          supported={notificationsSupported}
          plan={notificationPlan}
          outcome={notificationOutcome}
          onToggle={toggleNotifications}
          timeZone={timingsToday?.timeZone ?? "Africa/Cairo"}
        />
      ) : null}

      <Card className="space-y-3">
        <h2 className="text-xl font-bold text-ink">{t("مواعيد الموسم", "Season dates")}</h2>
        {seasonError ? (
          <p className="text-sm text-ink-soft">
            {t(
              "تعذّر تحميل جدول الموسم دلوقتي. مفيش حاجة اتغيرت أو اتشالت، جرّب تاني بعد شوية.",
              "The season schedule could not be loaded just now. Nothing has been changed or removed; try again in a moment.",
            )}
          </p>
        ) : seasonRows.length === 0 ? (
          <p className="text-sm text-ink-soft">{t("لا يوجد شيء مجدول بعد.", "Nothing is scheduled yet.")}</p>
        ) : (
          <ul className="space-y-2">
            {seasonRows.map((row) => (
              <li key={row.id} id={row.slug} className="scroll-mt-24 rounded-xl border border-line bg-paper-raised p-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="font-semibold text-ink">{isEnglish ? row.titleEn || row.titleAr : row.titleAr}</p>
                  <p className="text-xs text-ink-faint">
                    {dateLabel(row.date, isEnglish)}
                    {" · "}
                    {row.daysAway === 0
                      ? t("اليوم", "Today")
                      : row.daysAway === 1
                        ? t("غدًا", "Tomorrow")
                        : isEnglish
                          ? `In ${row.daysAway} days`
                          : `بعد ${toArabicDigits(row.daysAway)} يوم`}
                    {row.confidence === "calculated" ? t(" · تقديري", " · provisional") : null}
                  </p>
                </div>
                {row.links.length > 0 ? (
                  <ul className="mt-2 flex flex-wrap gap-2">
                    {row.links.map((link) => (
                      <li key={link.href}>
                        <Link href={link.href} className="rounded-full border border-line-strong px-3 py-1 text-xs text-ink hover:border-brand-gold">
                          {link.label}
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-ink-faint">
          <Link className="text-gold underline" href="/occasions">
            {t("كل المناسبات والأعياد", "All occasions and holidays")}
          </Link>
        </p>
      </Card>

      <RamadanAudioBar idleLabel={isEnglish ? QURAN_RADIO.nameEn : QURAN_RADIO.nameAr} />
    </Container>
  );
}

export function RamadanPage(props: RamadanPageProps) {
  return (
    <RamadanAudioProvider>
      <RamadanInner {...props} />
    </RamadanAudioProvider>
  );
}
