"use client";

import { t } from "@/lib/i18n/messages";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";

import type { MushafPage } from "@/lib/content/mushaf";
import { MarkSurahRead } from "./mark-surah-read";
import { useLanguage } from "@/components/layout/language-provider";
import { MUSHAF_RECITER_NAME_EN } from "@/lib/content/mushaf-reciters-en";
import { downloadQuranAudio, isQuranAudioDownloaded } from "@/features/quran/services/offline-audio";
import { ayahAtMs, hasAyahTimings, loadAyahTimings, type AyahTiming } from "@/features/quran/services/recitation-timings";
import { bundledRecitationUrl, BUNDLED_RECITATION } from "@/lib/audio/bundled-library";
import pageLineLengths from "../../../../content/quran-page-lines.json";
import { buildLeafRows } from "./mushaf-leaf-rows";
import { quranAyahAudioUrl, resolveQuranVideoReciter } from "@/features/videos/services/quran-reciter";
import {
  READER_SCALE_MAX,
  READER_SCALE_MIN,
  READER_SCALE_STEP,
  clearBookmark,
  readBookmark,
  readPrefs,
  saveBookmark,
  savePosition,
  savePrefs,
  type ReaderPrefs,
} from "@/features/quran/services/reading-position";

type Reciter = { code: string; name: string; template: string; bundledOnly?: boolean };
type TafsirRow = { s: number; a: number; t: string };

type SurahMeta = { id: number; name: string; ayahs: number; slug?: string };

type ReaderProps = {
  initialPage: MushafPage;
  prevPage: MushafPage | null;
  nextPage: MushafPage | null;
  totalPages: number;
  reciters: Reciter[];
  surahsIndex: SurahMeta[];
};

const ARABIC_DIGITS = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];
const toArabicNumber = (value: number) =>
  String(value)
    .split("")
    .map((digit) => ARABIC_DIGITS[Number(digit)] ?? digit)
    .join("");

const englishName = (meta?: SurahMeta) =>
  meta?.slug
    ? meta.slug
        .split("-")
        .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : part))
        .join("-")
    : (meta?.name ?? "");

const formatClock = (seconds: number) => {
  if (!Number.isFinite(seconds) || seconds <= 0) return "0:00";
  const total = Math.floor(seconds);
  const minutes = Math.floor(total / 60);
  return `${minutes}:${String(total % 60).padStart(2, "0")}`;
};

type Pending = { page: MushafPage; direction: "next" | "prev" };

/** The smallest type a page may be set at: below this a fifteen-line page stops
 * being readable on a phone, and the leaf grows past the book's proportion
 * rather than the reading getting harder. */
const MUSHAF_MIN_TYPE_PX = 16;

/** A leaf is about 1.41 times as tall as it is wide, which is the shape of the
 * book in the reader's hand. */
const MUSHAF_LEAF_RATIO = 1.41;

/** The smallest gap left between the foot of the leaf and the bar below it. */
const MUSHAF_LEAF_GAP_PX = 16;

/** How many times the memorisation loop replays one ayah before it stops. */
const AYAH_REPEAT_OPTIONS = [1, 3, 5, 10] as const;

/**
 * Per-ayah files for the repeat loop. The mushaf player streams whole-surah
 * files, which cannot be seeked to a single ayah without timing data, so the
 * repeat uses the per-ayah CDN the teaching lessons already play (everyayah is
 * in the media-src policy; the quranicaudio mirror is not).
 */
const AYAH_REPEAT_RECITER = {
  ...resolveQuranVideoReciter("Husary"),
  baseUrl: "https://everyayah.com/data/Husary_64kbps",
};

export function MushafReader({ initialPage, prevPage, nextPage, totalPages, reciters, surahsIndex }: ReaderProps) {
  const { isEnglish } = useLanguage();
  const [page, setPage] = useState<MushafPage>(initialPage);
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [tafsir, setTafsir] = useState<Record<string, string> | null>(null);
  const [selected, setSelected] = useState<{ s: number; a: number; text: string } | null>(null);
  const [reciter, setReciter] = useState(reciters[0]?.code ?? "");
  const [playing, setPlaying] = useState(false);
  const [audioTime, setAudioTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  // Verse segments for the surah being recited, and which verse is sounding right now.
  const [timings, setTimings] = useState<AyahTiming[] | null>(null);
  const [activeAyah, setActiveAyah] = useState<number | null>(null);
  const [repeatVerse, setRepeatVerse] = useState(false);
  const [favorite, setFavorite] = useState<"unknown" | "saved" | "not-saved">("unknown");
  const [offline, setOffline] = useState<"unknown" | "saved" | "not-saved">("unknown");
  // The leaf draws as the mushaf's own lines: the rows come from the printed
  // line map, so a line breaks where it breaks on paper instead of wherever the
  // viewport happens to end. ?layout=flow keeps the old flowing block for
  // anyone who needs one continuous run of text.
  const [lineMode, setLineMode] = useState(true);
  const [saving, setSaving] = useState<number | null>(null);

  useEffect(() => {
    const update = () => {
      try {
        setLineMode(new URLSearchParams(window.location.search).get("layout") !== "flow");
      } catch {
        setLineMode(true);
      }
    };
    update();
    window.addEventListener("popstate", update);
    return () => window.removeEventListener("popstate", update);
  }, []);
  const [prefs, setPrefs] = useState<ReaderPrefs>({ scale: 1, night: false });
  const [bookmark, setBookmark] = useState<number | null>(null);
  const cache = useRef(new Map<number, MushafPage>());
  const stageRef = useRef<HTMLDivElement | null>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);

  /** The player sheet sits on the bar rather than under it, so it is read here. */
  const [barHeight, setBarHeight] = useState(0);

  /** The player is closed until the reader asks for it; open, it covers the page. */
  const [playerOpen, setPlayerOpen] = useState(false);

  useEffect(() => {
    const read = () => setBarHeight(bottomBarHeight());
    read();
    window.addEventListener("resize", read);
    return () => window.removeEventListener("resize", read);
  }, []);
  const ayahAudio = useRef<HTMLAudioElement | null>(null);
  const repeatLeftRef = useRef(0);
  const [repeatTarget, setRepeatTarget] = useState<number>(3);
  const [repeatLeft, setRepeatLeft] = useState(0);
  const pageSurah = page.ayahs[0]?.s ?? 1;
  // The page files carry the quarter (1-240); a hizb is four of them.
  const hizbNumber = page.hizb ? Math.ceil(page.hizb / 4) : null;
  const pageSurahMeta = surahsIndex.find((row) => row.id === pageSurah);
  const surahForAudio = selected?.s ?? pageSurah;

  // The bundled reciter is listed after the CDN reciters so the default stays
  // the same. Choosing it plays files shipped with the app: Al-Fatiha and the
  // short surahs of Juz 30 need no network at all.
  const reciterOptions = useMemo<Reciter[]>(() => [
    ...reciters,
    {
      code: BUNDLED_RECITATION.code,
      name: BUNDLED_RECITATION.nameAr,
      template: BUNDLED_RECITATION.template,
      bundledOnly: true,
    },
  ], [reciters]);

  const currentReciter = useMemo(() => reciterOptions.find((row) => row.code === reciter) ?? reciterOptions[0], [reciter, reciterOptions]);

  useEffect(() => {
    cache.current.set(initialPage.page, initialPage);
    if (prevPage) cache.current.set(prevPage.page, prevPage);
    if (nextPage) cache.current.set(nextPage.page, nextPage);
  }, [initialPage, prevPage, nextPage]);

  const fetchPage = useCallback(async (number: number): Promise<MushafPage | null> => {
    if (number < 1 || number > totalPages) return null;
    const cached = cache.current.get(number);
    if (cached) return cached;
    try {
      const response = await fetch(`/mushaf/pages/${String(number).padStart(3, "0")}.json`, { cache: "force-cache" });
      if (!response.ok) return null;
      const data = (await response.json()) as MushafPage;
      cache.current.set(number, data);
      return data;
    } catch {
      return null;
    }
  }, [totalPages]);

  const loadTafsir = useCallback(async (number: number) => {
    try {
      const response = await fetch(`/mushaf/tafsir/${String(number).padStart(3, "0")}.json`, { cache: "force-cache" });
      if (!response.ok) return;
      const rows = (await response.json()) as TafsirRow[];
      setTafsir(Object.fromEntries(rows.map((row) => [`${row.s}:${row.a}`, row.t])));
    } catch {
      setTafsir({});
    }
  }, []);

  useEffect(() => {
    setTafsir(null);
    setSelected(null);
  }, [page.page]);

  const goTo = useCallback(
    async (target: number, direction: "next" | "prev") => {
      if (busy || target < 1 || target > totalPages) return;
      const data = await fetchPage(target);
      if (!data) return;
      setBusy(true);
      setPending({ page: data, direction });
      window.setTimeout(() => {
        setPage(data);
        setPending(null);
        setBusy(false);
        window.history.replaceState(null, "", `/mushaf/${data.page}`);
        void fetchPage(data.page + 1);
        void fetchPage(data.page - 1);
        window.scrollTo({ top: 0, behavior: "smooth" });
      }, 460);
    },
    [busy, fetchPage, totalPages],
  );

  useEffect(() => {
    void fetchPage(page.page + 1);
    void fetchPage(page.page - 1);
  }, [page.page, fetchPage]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "ArrowLeft") void goTo(page.page + 1, "next");
      if (event.key === "ArrowRight") void goTo(page.page - 1, "prev");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [goTo, page.page]);

  useEffect(() => {
    // Deep link: /mushaf/2?ayah=2:255 opens that ayah's tafsir.
    const param = new URLSearchParams(window.location.search).get("ayah");
    if (!param) return;
    const [surah, ayah] = param.split(":").map(Number);
    const row = initialPage.ayahs.find((item) => item.s === surah && item.a === ayah);
    if (row) void openAyah(row.s, row.a, row.t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openAyah = async (surah: number, ayah: number, text: string) => {
    setSelected({ s: surah, a: ayah, text });
    if (!tafsir) await loadTafsir(page.page);
  };

  // Display preferences and the saved bookmark are device-local, so they load
  // after hydration; the first paint is always the default paper.
  useEffect(() => {
    setPrefs(readPrefs());
    setBookmark(readBookmark()?.page ?? null);
  }, []);

  const place = useMemo(
    () => ({ page: page.page, juz: page.juz ?? undefined, surah: page.surahs[0]?.name }),
    [page.page, page.juz, page.surahs],
  );

  useEffect(() => {
    savePosition(place);
  }, [place]);

  const nudgeScale = (direction: 1 | -1) => {
    setPrefs((current) => {
      const scale = Math.min(
        READER_SCALE_MAX,
        Math.max(READER_SCALE_MIN, Number((current.scale + direction * READER_SCALE_STEP).toFixed(2))),
      );
      const next = { ...current, scale };
      savePrefs(next);
      return next;
    });
  };

  const toggleNight = () => {
    setPrefs((current) => {
      const next = { ...current, night: !current.night };
      savePrefs(next);
      return next;
    });
  };

  const toggleBookmark = () => {
    if (bookmark === page.page) {
      setBookmark(null);
      clearBookmark();
      return;
    }
    saveBookmark(place);
    setBookmark(page.page);
  };

  useEffect(() => {
    let active = true;
    const ref = `surah:${pageSurah}`;
    void fetch(`/api/user/favorites?item_type=quran&item_ref=${encodeURIComponent(ref)}`, {
      headers: { Accept: "application/json" },
      cache: "no-store",
    })
      .then(async (response) => {
        if (!response.ok || !active) return;
        const rows = (await response.json()) as Array<{ item_ref?: string }>;
        setFavorite(rows.some((row) => row.item_ref === ref) ? "saved" : "not-saved");
      })
      .catch(() => {
        if (active) setFavorite("not-saved");
      });
    return () => {
      active = false;
    };
  }, [pageSurah]);

  useEffect(() => {
    let active = true;
    setOffline("unknown");
    if (currentReciter?.bundledOnly) {
      setOffline(bundledRecitationUrl(surahForAudio) ? "saved" : "not-saved");
      return () => {
        active = false;
      };
    }
    void isQuranAudioDownloaded(surahForAudio, currentReciter?.code ?? "")
      .then((value) => {
        if (active) setOffline(value ? "saved" : "not-saved");
      })
      .catch(() => {
        if (active) setOffline("not-saved");
      });
    return () => {
      active = false;
    };
  }, [surahForAudio, currentReciter?.code, currentReciter?.bundledOnly]);

  const saveOffline = async () => {
    // A bundled surah is already inside the app; there is nothing to download.
    if (currentReciter?.bundledOnly) return;
    if (!audioUrl || !currentReciter) return;
    setSaving(null);
    try {
      await downloadQuranAudio(audioUrl, surahForAudio, currentReciter.code, (percent) => setSaving(percent));
      setOffline("saved");
    } catch {
      setOffline("not-saved");
    } finally {
      setSaving(null);
    }
  };

  const toggleFavorite = async () => {
    const ref = `surah:${pageSurah}`;
    const nextSaved = favorite !== "saved";
    try {
      const response = nextSaved
        ? await fetch("/api/user/favorites", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ item_type: "quran", item_ref: ref }),
          })
        : await fetch(`/api/user/favorites?item_type=quran&item_ref=${encodeURIComponent(ref)}`, {
            method: "DELETE",
          });
      if (!response.ok) throw new Error("favorite request failed");
      setFavorite(nextSaved ? "saved" : "not-saved");
    } catch {
      setFavorite(nextSaved ? "not-saved" : "saved");
    }
  };

  const toggleAudio = () => {
    const element = audio.current;
    if (!element) return;
    if (element.paused) {
      void element.play();
      setPlaying(true);
    } else {
      element.pause();
      setPlaying(false);
    }
  };

  const audioUrl = currentReciter?.bundledOnly
    ? bundledRecitationUrl(surahForAudio)
    : currentReciter
      ? `${currentReciter.template}/${String(surahForAudio).padStart(3, "0")}.mp3`
      : null;

  // Timings come from mp3quran's own API for the file we are already streaming, and are
  // cached on the device so a downloaded surah keeps its verse sync offline.
  useEffect(() => {
    let cancelled = false;
    setActiveAyah(null);
    if (!hasAyahTimings(reciter)) {
      setTimings(null);
      return () => {
        cancelled = true;
      };
    }
    void loadAyahTimings(surahForAudio, reciter).then((rows) => {
      if (!cancelled) setTimings(rows);
    });
    return () => {
      cancelled = true;
    };
  }, [surahForAudio, reciter]);

  const followAudioClock = (element: HTMLAudioElement) => {
    const seconds = element.currentTime;
    setAudioTime(seconds);
    const current = ayahAtMs(timings, seconds * 1000);
    const next = current ? current[0] : null;
    setActiveAyah((previous) => (previous === next ? previous : next));
    if (repeatVerse && current && seconds * 1000 > current[2] - 120) {
      element.currentTime = current[1] / 1000;
    }
  };

  // The metadata of a preloaded file can arrive before hydration attaches the
  // React handlers, so the clock stayed at 0:00 on a page nobody had played yet.
  useEffect(() => {
    const element = audio.current;
    if (!element) return;
    const sync = () => {
      const value = element.duration;
      if (Number.isFinite(value) && value > 0) setAudioDuration(value);
    };
    sync();
    element.addEventListener("loadedmetadata", sync);
    element.addEventListener("durationchange", sync);
    return () => {
      element.removeEventListener("loadedmetadata", sync);
      element.removeEventListener("durationchange", sync);
    };
  }, [audioUrl]);


  const ayahUrl = useMemo(() => {
    if (!selected) return null;
    try {
      return quranAyahAudioUrl(AYAH_REPEAT_RECITER, selected.s, selected.a);
    } catch {
      return null;
    }
  }, [selected]);

  const stopAyahRepeat = useCallback(() => {
    repeatLeftRef.current = 0;
    setRepeatLeft(0);
    const element = ayahAudio.current;
    if (element) {
      element.pause();
      element.currentTime = 0;
    }
  }, []);

  const startAyahRepeat = useCallback(() => {
    const element = ayahAudio.current;
    if (!element) return;
    repeatLeftRef.current = repeatTarget;
    setRepeatLeft(repeatTarget);
    element.currentTime = 0;
    void element.play();
  }, [repeatTarget]);

  const onAyahRepeatEnded = useCallback(() => {
    const left = Math.max(0, repeatLeftRef.current - 1);
    repeatLeftRef.current = left;
    setRepeatLeft(left);
    if (left === 0) return;
    const element = ayahAudio.current;
    if (!element) return;
    element.currentTime = 0;
    void element.play();
  }, []);

  useEffect(() => {
    repeatLeftRef.current = 0;
    setRepeatLeft(0);
    const element = ayahAudio.current;
    if (element) {
      element.pause();
      element.currentTime = 0;
    }
  }, [selected?.s, selected?.a]);

  const onTouchStart = (event: React.TouchEvent) => {
    const touch = event.touches[0];
    touchStart.current = { x: touch.clientX, y: touch.clientY };
  };

  const onTouchEnd = (event: React.TouchEvent) => {
    const start = touchStart.current;
    touchStart.current = null;
    if (!start) return;
    const touch = event.changedTouches[0];
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) < 60 || Math.abs(dy) > Math.abs(dx)) return;
    // A leaf wider than the column (the أ+ control) pans sideways; that drag is
    // the reader moving across the page, not a page turn.
    const stage = stageRef.current;
    if (stage && stage.scrollWidth > stage.clientWidth + 2) return;
    if (dx < 0) void goTo(page.page + 1, "next");
    else void goTo(page.page - 1, "prev");
  };

  return (
    <div className="mx-auto max-w-3xl px-3 pt-4">
      <div className="mb-3 flex items-center justify-between gap-2 text-[11px] text-brand-cream/60">
        <Link href={isEnglish ? "/en/mushaf" : "/mushaf"} aria-label={t(isEnglish ? "en" : "ar", "features.quran.components.mushaf-reader.mushaf-index")} className="shrink-0 rounded-full border border-brand-gold/25 px-3 py-1.5 text-brand-gold transition-colors hover:border-brand-gold/60">
          {t(isEnglish ? "en" : "ar", "features.quran.components.mushaf-reader.index")}
        </Link>
        <span className="min-w-0 truncate text-center tabular-nums">
          {isEnglish
            ? `${page.surahs
                .map((row) => englishName(surahsIndex.find((item) => item.id === row.id)))
                .join(" · ")} — Juz ${page.juz ?? 0}${hizbNumber ? ` · Hizb ${hizbNumber}` : ""} · Page ${page.page} / ${totalPages}`
            : `${page.surahs.map((row) => row.name).join(" · ")} — جزء ${toArabicNumber(page.juz ?? 0)}${hizbNumber ? ` · حزب ${toArabicNumber(hizbNumber)}` : ""} · صفحة ${toArabicNumber(page.page)} / ${toArabicNumber(totalPages)}`}
        </span>
        <span className="w-9 shrink-0" aria-hidden="true" />
      </div>

      {/* The reader is a page of the mushaf, so its heading is the surah it opens on. It is
          visually hidden because the printed page already carries the surah band, but a page
          without an h1 has no heading for a screen reader or a crawler. */}
      <h1 className="sr-only">
        {isEnglish
          ? `Surah ${englishName(pageSurahMeta)}`
          : `سورة ${pageSurahMeta?.name ?? ""}`}
      </h1>

      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => nudgeScale(-1)}
            disabled={prefs.scale <= READER_SCALE_MIN}
            aria-label={t(isEnglish ? "en" : "ar", "features.quran.components.mushaf-reader.smaller-text")}
            className="min-h-9 min-w-9 rounded-full border border-brand-gold/25 text-sm font-bold text-brand-gold transition-colors hover:border-brand-gold/60 disabled:opacity-30"
          >
            أ−
          </button>
          <button
            type="button"
            onClick={() => nudgeScale(1)}
            disabled={prefs.scale >= READER_SCALE_MAX}
            aria-label={t(isEnglish ? "en" : "ar", "features.quran.components.mushaf-reader.larger-text")}
            className="min-h-9 min-w-9 rounded-full border border-brand-gold/25 text-base font-bold text-brand-gold transition-colors hover:border-brand-gold/60 disabled:opacity-30"
          >
            أ+
          </button>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={toggleNight}
            aria-pressed={prefs.night}
            className={`min-h-9 rounded-full border px-3 text-xs transition-colors ${prefs.night ? "border-brand-gold bg-brand-gold/15 text-brand-gold" : "border-brand-gold/25 text-brand-cream/70 hover:border-brand-gold/60"}`}
          >
            {prefs.night ? (t(isEnglish ? "en" : "ar", "features.quran.components.mushaf-reader.night-on")) : (t(isEnglish ? "en" : "ar", "features.quran.components.mushaf-reader.night"))}
          </button>
          <button
            type="button"
            onClick={toggleBookmark}
            aria-pressed={bookmark === page.page}
            className={`min-h-9 rounded-full border px-3 text-xs transition-colors ${bookmark === page.page ? "border-brand-gold bg-brand-gold/15 text-brand-gold" : "border-brand-gold/25 text-brand-cream/70 hover:border-brand-gold/60"}`}
          >
            {bookmark === page.page
              ? t(isEnglish ? "en" : "ar", "features.quran.components.mushaf-reader.marked")
              : t(isEnglish ? "en" : "ar", "features.quran.components.mushaf-reader.mark-page")}
          </button>
        </div>
      </div>

      <div
        ref={stageRef}
        className={`mushaf-stage${lineMode ? " mushaf-stage-lines" : ""}${prefs.night ? " mushaf-night" : ""}`}
        style={{ "--mushaf-scale": prefs.scale } as CSSProperties}
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
      >
        <article key={page.page} className={`mushaf-leaf mushaf-paper ${pending ? `mushaf-leaf-${pending.direction === "next" ? "out-next" : "out-prev"}` : ""}`}>
          <MushafLeaf page={page} onAyah={openAyah} isEnglish={isEnglish} surahsIndex={surahsIndex} lines={lineMode ? pageLinesFor(page.page) : undefined} activeSurah={surahForAudio} activeAyah={activeAyah} />
        </article>
        {pending ? (
          <article className={`mushaf-leaf mushaf-paper mushaf-leaf-overlay mushaf-leaf-${pending.direction === "next" ? "in-next" : "in-prev"}`}>
            <MushafLeaf page={pending.page} onAyah={() => {}} isEnglish={isEnglish} surahsIndex={surahsIndex} lines={lineMode ? pageLinesFor(pending.page.page) : undefined} />
          </article>
        ) : null}
      </div>
      <div className="mt-4 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => void goTo(page.page - 1, "prev")}
          disabled={page.page <= 1 || busy}
          className="rounded-full border border-brand-gold/25 px-4 py-2 text-sm text-brand-gold transition-colors hover:border-brand-gold/60 disabled:cursor-not-allowed disabled:border-brand-gold/20 disabled:text-[#6f6a5c]"
        >
          {t(isEnglish ? "en" : "ar", "features.quran.components.mushaf-reader.previous-page")}
        </button>
        <button
          type="button"
          onClick={() => setPlayerOpen((open) => !open)}
          aria-expanded={playerOpen}
          className="rounded-full border border-brand-gold/25 px-3 py-2 text-sm text-brand-gold transition-colors hover:border-brand-gold/60"
        >
          {playing
            ? t(isEnglish ? "en" : "ar", "features.quran.components.mushaf-reader.pause")
            : t(isEnglish ? "en" : "ar", "features.quran.components.mushaf-reader.play")}
        </button>
        {/* The hint keeps its place where the row has room for it; on a phone the
            play control takes that place, because the row has to stay one line. */}
        <span className="hidden text-xs text-brand-cream/40 sm:inline">
          {t(isEnglish ? "en" : "ar", "features.quran.components.mushaf-reader.tap-an-ayah-for-its-tafsir")}
        </span>
        <button
          type="button"
          onClick={() => void goTo(page.page + 1, "next")}
          disabled={page.page >= totalPages || busy}
          className="rounded-full border border-brand-gold/25 px-4 py-2 text-sm text-brand-gold transition-colors hover:border-brand-gold/60 disabled:cursor-not-allowed disabled:border-brand-gold/20 disabled:text-[#6f6a5c]"
        >
          {t(isEnglish ? "en" : "ar", "features.quran.components.mushaf-reader.next-page")}
        </button>
      </div>

      {playerOpen ? (
        /* The player is a sheet over the page rather than a row under it: as a
           row it cost about 134px of the column, which on a phone is the height
           the leaf needs to hold a fifteen-line page legibly. It opens on the
           play control in the page-turn row and closes without moving the page. */
        <div
          className="fixed inset-x-0 z-40 max-h-[70vh] space-y-3 overflow-y-auto rounded-t-3xl border-t border-brand-gold/30 bg-white p-4 text-sm shadow-[0_-16px_40px_rgba(14,75,69,0.16)]"
          style={{ bottom: barHeight }}
        >
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleAudio}
            className="shrink-0 rounded-full bg-brand-gold/15 px-4 py-2 text-brand-gold transition-colors hover:bg-brand-gold/25"
          >
            {playing ? (t(isEnglish ? "en" : "ar", "features.quran.components.mushaf-reader.pause")) : (t(isEnglish ? "en" : "ar", "features.quran.components.mushaf-reader.play"))}
          </button>
          <select
            value={reciter}
            onChange={(event) => {
              setReciter(event.target.value);
              setPlaying(false);
              setAudioTime(0);
              setAudioDuration(0);
              audio.current?.pause();
            }}
            className="min-w-0 flex-1 rounded-full border border-[#0e4b45]/20 bg-transparent px-3 py-2 text-brand-cream/80"
          >
            {reciterOptions.map((row) => (
              <option key={row.code} value={row.code} className="bg-white">
                {isEnglish ? MUSHAF_RECITER_NAME_EN[row.code] ?? row.name : row.name}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-2 text-[11px] text-brand-cream/50">
          <span className="w-10 shrink-0 tabular-nums">{formatClock(audioTime)}</span>
          <input
            type="range"
            min={0}
            max={audioDuration || 100}
            value={Math.min(audioTime, audioDuration || 100)}
            onChange={(event) => {
              const element = audio.current;
              if (!element) return;
              element.currentTime = Number(event.target.value);
              setAudioTime(Number(event.target.value));
            }}
            aria-label={t(isEnglish ? "en" : "ar", "features.quran.components.mushaf-reader.recitation-position")}
            className="h-1.5 min-w-0 flex-1 cursor-pointer appearance-none rounded-full bg-brand-gold/20 accent-[#c7a86b]"
          />
          <span className="w-10 shrink-0 text-start tabular-nums">{formatClock(audioDuration)}</span>
        </div>
        <p className="truncate text-[11px] text-brand-cream/45">
          {isEnglish
            ? `Recitation of ${englishName(surahsIndex.find((row) => row.id === surahForAudio))}`
            : `تلاوة سورة ${surahsIndex.find((row) => row.id === surahForAudio)?.name ?? ""}`}
        </p>
        <p className="text-[11px] text-brand-cream/35">
          {isEnglish ? "Recitations from " : "التلاوات من "}
          <a
            href="https://mp3quran.net"
            target="_blank"
            rel="noopener noreferrer"
            className="underline decoration-dotted underline-offset-2 transition-colors hover:text-brand-gold"
          >
            mp3quran.net
          </a>
        </p>
        {timings ? (
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="rounded-full border border-brand-gold/30 px-2 py-0.5 tabular-nums text-brand-gold">
              {activeAyah ? `الآية ${toArabicNumber(activeAyah)}` : "الآية —"}
            </span>
            <button
              type="button"
              onClick={() => setRepeatVerse((value) => !value)}
              aria-pressed={repeatVerse}
              className={
                repeatVerse
                  ? "rounded-full border border-brand-gold/60 bg-brand-gold/15 px-2 py-0.5 text-brand-gold"
                  : "rounded-full border border-[#0e4b45]/20 px-2 py-0.5 text-brand-cream/60 transition-colors hover:border-brand-gold/40 hover:text-brand-gold"
              }
            >
              {repeatVerse ? "تكرار الآية: مفعّل" : "تكرار الآية"}
            </button>
            <span className="text-brand-cream/35">
              {isEnglish ? "Verse timings from mp3quran.net" : "توقيت الآيات من mp3quran.net"}
            </span>
          </div>
        ) : null}
        {audioUrl ? (
          <audio
            ref={audio}
            src={audioUrl}
            preload="none"
            onEnded={() => {
              setPlaying(false);
              setAudioTime(0);
            }}
            onPause={() => setPlaying(false)}
            onPlay={() => setPlaying(true)}
            onTimeUpdate={(event) => followAudioClock(event.currentTarget)}
            onLoadedMetadata={(event) => {
              const value = event.currentTarget.duration;
              if (Number.isFinite(value) && value > 0) setAudioDuration(value);
            }}
            onDurationChange={(event) => {
              const value = event.currentTarget.duration;
              if (Number.isFinite(value) && value > 0) setAudioDuration(value);
            }}
            className="hidden"
          />
        ) : null}

        <div className="flex flex-wrap items-center gap-2 border-t border-[#0e4b45]/15 pt-3 text-xs">
          <MarkSurahRead surahId={pageSurah} lastAyah={pageSurahMeta?.ayahs ?? 1} />
          <Link href="/wird" className="rounded-full border border-[#0e4b45]/20 px-3 py-1.5 text-brand-cream/70 transition-colors hover:border-brand-gold/40 hover:text-brand-gold">
            {t(isEnglish ? "en" : "ar", "features.quran.components.mushaf-reader.my-daily-wird")}
          </Link>
          <button
            type="button"
            onClick={() => void toggleFavorite()}
            className="rounded-full border border-[#0e4b45]/20 px-3 py-1.5 text-brand-cream/70 transition-colors hover:border-brand-gold/40 hover:text-brand-gold"
          >
            {favorite === "saved"
              ? t(isEnglish ? "en" : "ar", "features.quran.components.mushaf-reader.favourite")
              : t(isEnglish ? "en" : "ar", "features.quran.components.mushaf-reader.favourite-2")}
          </button>
          <button
            type="button"
            onClick={() => void saveOffline()}
            disabled={saving !== null || offline === "saved"}
            className="rounded-full border border-[#0e4b45]/20 px-3 py-1.5 text-brand-cream/70 transition-colors hover:border-brand-gold/40 hover:text-brand-gold disabled:opacity-60"
          >
            {offline === "saved"
              ? t(isEnglish ? "en" : "ar", "features.quran.components.mushaf-reader.saved-offline")
              : saving !== null
                ? isEnglish ? `Saving ${saving}%` : `جاري الحفظ ${saving}%`
                : t(isEnglish ? "en" : "ar", "features.quran.components.mushaf-reader.save-offline")}
          </button>
        </div>
        </div>
      ) : null}

      {selected ? (
        <div className="fixed inset-x-0 bottom-0 z-50 max-h-[70vh] overflow-y-auto rounded-t-3xl border-t border-brand-gold/30 bg-white p-5 shadow-[0_-16px_40px_rgba(14,75,69,0.16)]">
          <div className="mx-auto max-w-2xl space-y-3">
            <div className="flex items-center justify-between text-xs text-brand-cream/50">
              <span>
                {isEnglish
                  ? `${englishName(surahsIndex.find((row) => row.id === selected.s))} · Ayah ${selected.a}`
                  : `سورة ${page.surahs.find((row) => row.id === selected.s)?.name ?? ""} · آية ${toArabicNumber(selected.a)}`}
              </span>
              <button type="button" onClick={() => setSelected(null)} className="rounded-full border border-[#0e4b45]/25 px-3 py-1 text-brand-cream/70">
                {t(isEnglish ? "en" : "ar", "features.quran.components.mushaf-reader.close")}
              </button>
            </div>
            <p className="font-arabic text-lg leading-9 text-brand-gold">{selected.text}</p>
            <p className="text-sm leading-8 text-brand-cream/75">
              {tafsir
                ? tafsir[`${selected.s}:${selected.a}`] ??
                  (t(isEnglish ? "en" : "ar", "features.quran.components.mushaf-reader.no-tafsir-is-recorded-for-this-ayah-yet"))
                : t(isEnglish ? "en" : "ar", "features.quran.components.mushaf-reader.loading-the-tafsir")}
            </p>
            <div className="rounded-2xl border border-[#0e4b45]/15 bg-[#fbf7ee] p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-[#8a6828]">
                  {t(isEnglish ? "en" : "ar", "features.quran.components.mushaf-reader.repeat-this-ayah")}
                </span>
                <span className="text-[11px] tabular-nums text-brand-cream/55">
                  {repeatLeft > 0
                    ? isEnglish
                      ? `${repeatLeft} of ${repeatTarget} left`
                      : `باقي ${toArabicNumber(repeatLeft)} من ${toArabicNumber(repeatTarget)}`
                    : t(isEnglish ? "en" : "ar", "features.quran.components.mushaf-reader.al-husary")}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {AYAH_REPEAT_OPTIONS.map((count) => (
                  <button
                    key={count}
                    type="button"
                    onClick={() => {
                      repeatLeftRef.current = 0;
                      setRepeatLeft(0);
                      setRepeatTarget(count);
                    }}
                    aria-pressed={repeatTarget === count}
                    className={`min-h-9 rounded-full border px-3 text-xs transition-colors ${
                      repeatTarget === count
                        ? "border-brand-gold bg-brand-gold/15 text-[#8a6828]"
                        : "border-[#0e4b45]/20 text-brand-cream/70 hover:border-brand-gold/40"
                    }`}
                  >
                    {count === 1
                      ? t(isEnglish ? "en" : "ar", "features.quran.components.mushaf-reader.once")
                      : isEnglish ? `${count}×` : `${toArabicNumber(count)} مرات`}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={startAyahRepeat}
                  disabled={!ayahUrl}
                  className="min-h-9 rounded-full bg-brand-gold/20 px-4 text-xs font-bold text-[#8a6828] transition-colors hover:bg-brand-gold/30 disabled:opacity-40"
                >
                  {t(isEnglish ? "en" : "ar", "features.quran.components.mushaf-reader.play-and-repeat")}
                </button>
                {repeatLeft > 0 ? (
                  <button
                    type="button"
                    onClick={stopAyahRepeat}
                    className="min-h-9 rounded-full border border-[#0e4b45]/20 px-3 text-xs text-brand-cream/70"
                  >
                    {t(isEnglish ? "en" : "ar", "features.quran.components.mushaf-reader.stop")}
                  </button>
                ) : null}
              </div>
              {ayahUrl ? (
                <audio
                  ref={ayahAudio}
                  src={ayahUrl}
                  preload="none"
                  onEnded={onAyahRepeatEnded}
                  className="hidden"
                />
              ) : null}
              <p className="mt-2 text-[11px] leading-6 text-brand-cream/45">
                {t(isEnglish ? "en" : "ar", "features.quran.components.mushaf-reader.al-husary-one-ayah-at-a-time-so-the-loop-r")}
              </p>
            </div>
            <p className="text-[11px] text-brand-cream/40">
              {t(isEnglish ? "en" : "ar", "features.quran.components.mushaf-reader.tafsir-al-muyassar-king-fahd-complex-for-t")}
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** Line lengths for one page, or undefined when the page has no line map. */
function pageLinesFor(page: number): number[] | undefined {
  const map = pageLineLengths as Record<string, number[]>;
  const lengths = map[String(page)];
  return Array.isArray(lengths) && lengths.length > 0 ? lengths : undefined;
}

/**
 * The height of a bar pinned to the bottom of the window, or 0 when there is
 * none. Read from the page rather than assumed: the phone has a tab bar and the
 * desktop does not, and a leaf sized to ignore it runs under it.
 */
function bottomBarHeight(): number {
  if (typeof window === "undefined") return 0;
  let node = document.elementFromPoint(Math.round(window.innerWidth / 2), window.innerHeight - 2) as HTMLElement | null;
  while (node && node !== document.body) {
    const position = getComputedStyle(node).position;
    if (position === "fixed" || position === "sticky") {
      const rect = node.getBoundingClientRect();
      return rect.bottom >= window.innerHeight - 1 ? Math.max(0, window.innerHeight - rect.top) : 0;
    }
    node = node.parentElement;
  }
  return 0;
}

/**
 * The foot of the leaf: the page number, as a printed page carries it, and the
 * credit beside it. A printed page puts its folio and its marginalia on the same
 * line at the foot, which is why the credit lives here rather than in a row of
 * its own below the leaf: a row of its own is 28px the page cannot spare on a
 * phone, and it is what pushed the page-turn row under the tab bar.
 */
function MushafFooter({ page, credit }: { page: number; credit?: string }) {
  return (
    <div className="mushaf-footer">
      {credit ? <span className="mushaf-credit">{credit}</span> : null}
      <span className="mushaf-page-number">{toArabicNumber(page)}</span>
    </div>
  );
}

/**
 * The leaf as the printed page draws it: one row per printed line. The type is
 * set from the leaf's own width (see .mushaf-lines), and the guard below only
 * shrinks a row that would otherwise wrap, because a wrapped row is no longer a
 * printed line.
 */
function MushafLineLeaf({
  page,
  onAyah,
  isEnglish,
  surahsIndex,
  lines,
}: {
  page: MushafPage;
  onAyah: (surah: number, ayah: number, text: string) => void;
  isEnglish: boolean;
  surahsIndex: SurahMeta[];
  lines: number[];
}) {
  const linesRef = useRef<HTMLDivElement | null>(null);
  const rows = useMemo(() => buildLeafRows(page, lines, isEnglish, surahsIndex), [page, lines, isEnglish, surahsIndex]);
  // The lines of scripture on this leaf, without the surah band or the basmala
  // row: a printed page holds fifteen of them, and this leaf's own count is what
  // says how far its type may grow before the page stops being a page.
  const printedRows = useMemo(() => rows.filter((row) => row.kind === "words").length, [rows]);
  // The opening leaf is the book's frontispiece: seven short lines under an
  // ornamental band. Print sets that leaf centred and un-justified instead of
  // spreading it to the margins, because a line of four or five words justified
  // across the measure is scattered words rather than a line. Every body leaf
  // justifies: its own longest line is within a quarter of the measure, and the
  // sparsest of them (page 604) is at 0.79 of it, so this treatment cannot leak
  // onto them.
  const displayLeaf = page.page === 1;

  useEffect(() => {
    const element = linesRef.current;
    if (!element) return;
    let frame = 0;
    let lastWidth = 0;
    const fit = () => {
      frame = 0;
      const available = element.clientWidth;
      if (available <= 0) return;
      const leaf = element.closest<HTMLElement>(".mushaf-leaf");
      const stage = leaf?.parentElement ?? null;
      // Back to the book's own proportion before anything is measured, so the
      // measurements below are taken against the page shape and not against a
      // height a previous pass had to grow.
      leaf?.style.removeProperty("height");
      // The leaf takes the largest page the screen can hold whole: its width is
      // whatever the height the screen offers allows at the book's proportion,
      // measured from where the leaf actually starts and from the bar that is
      // actually pinned to the bottom of the window. The old rule guessed the
      // chrome around the leaf at 266px, which left a third of the screen empty
      // on a desktop.
      if (leaf && stage) {
        const leafTop = leaf.getBoundingClientRect().top + window.scrollY;
        const bar = bottomBarHeight();
        // Whatever sits below the leaf on the page takes its height off the leaf
        // too - the page-turn row is 52px the old rule left unaccounted for, and
        // it is what pushed that row under the bar on a phone. The player is a
        // sheet over the page when open, so it is not counted here.
        let below = 0;
        for (
          let node = stage.nextElementSibling as HTMLElement | null;
          node;
          node = node.nextElementSibling as HTMLElement | null
        ) {
          const box = node.getBoundingClientRect();
          if (box.height > 0) below += box.height + (parseFloat(getComputedStyle(node).marginTop) || 0);
        }
        const availableHeight = Math.max(240, window.innerHeight - leafTop - bar - MUSHAF_LEAF_GAP_PX - below);
        const width = Math.max(180, Math.min(stage.clientWidth, 620, availableHeight / MUSHAF_LEAF_RATIO));
        leaf.style.width = `${Math.floor(width)}px`;
        leaf.dataset.mushafAvailableHeight = String(Math.round(availableHeight));
      }
      element.style.setProperty("--mushaf-fit", "1");
      // Rows are justified, so their boxes always span the leaf: measure them
      // un-justified, where a row's width is the width of its own words.
      element.classList.add("mushaf-lines-measuring");
      const widths: { row: HTMLElement; width: number }[] = [];
      let widest = 0;
      for (const row of Array.from(element.querySelectorAll<HTMLElement>(".mushaf-line"))) {
        if (row.classList.contains("mushaf-line-band") || row.classList.contains("mushaf-line-basmala")) continue;
        let left = Number.POSITIVE_INFINITY;
        let right = Number.NEGATIVE_INFINITY;
        for (const item of Array.from(row.children)) {
          const box = item.getBoundingClientRect();
          if (box.left < left) left = box.left;
          if (box.right > right) right = box.right;
        }
        if (!(right > left)) continue;
        widths.push({ row, width: right - left });
        if (right - left > widest) widest = right - left;
      }
      element.classList.remove("mushaf-lines-measuring");
      if (widest <= 0) return;
      // Two bounds, both read off this leaf: its longest line has to hold
      // inside the measure, and its own rows have to fit inside the height the
      // leaf gives them. The leaf's height no longer comes from the text - it is
      // the book's proportion - so the type is what gives way, which is the way
      // a printed page is set. Nothing else caps it.
      const widthFit = (available - 6) / widest;
      const style = getComputedStyle(element);
      const lineHeight = parseFloat(style.lineHeight) || 0;
      const gap = parseFloat(style.rowGap || "0") || 0;
      const baseFont = parseFloat(style.fontSize) || 0;
      const totalRows = element.querySelectorAll(".mushaf-line").length;
      const rowsHeight = totalRows * lineHeight + Math.max(0, totalRows - 1) * gap;
      // The leaf holds the book's proportion while the type inside it stays
      // readable. Where it cannot - fifteen lines on a phone - the type wins and
      // the leaf grows, because a page you cannot read is not a page. The chrome
      // is everything in the leaf that is not lines: the frame, the page number,
      // the credit line.
      if (leaf && baseFont > 0) {
        // How much height the rows still need at the smallest legible type. The
        // shortfall is added to the leaf rather than recomputed from its parts,
        // so this does not depend on knowing how the frame, the footer and the
        // credit line divide the page between them. It is capped by the space
        // the screen gave, so the leaf never runs under the bar below it.
        const room = Number(leaf.dataset.mushafAvailableHeight ?? "0") || Number.POSITIVE_INFINITY;
        const rowsAtMin = (rowsHeight * MUSHAF_MIN_TYPE_PX) / baseFont;
        const shortfall = rowsAtMin + 4 - element.clientHeight;
        if (shortfall > 0.5) leaf.style.height = `${Math.ceil(Math.min(leaf.clientHeight + shortfall, room))}px`;
      }
      const heightFit = rowsHeight > 0 ? (element.clientHeight - 4) / rowsHeight : Number.POSITIVE_INFINITY;
      const fit = Math.max(0.6, Math.min(widthFit, heightFit));
      element.style.setProperty("--mushaf-fit", String(fit));
      // The display leaf centres its lines in CSS (see .mushaf-lines-display).
      // Every other leaf justifies, so nothing here may move a body page's rows.
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(fit);
    };
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width ?? 0;
      if (Math.abs(width - lastWidth) < 0.5) return;
      lastWidth = width;
      schedule();
    });
    schedule();
    observer.observe(element);
    void document.fonts?.ready.then(schedule);
    window.addEventListener("resize", schedule);
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", schedule);
    };
  }, [page.page, lines, printedRows]);

  return (
    <div className="mushaf-paper">
      <div className="mushaf-frame">
        <div className={displayLeaf ? "mushaf-lines mushaf-lines-display" : "mushaf-lines"} ref={linesRef}>
          {rows.map((row, index) => {
              if (row.kind === "band") {
                return (
                  <div className="mushaf-line mushaf-line-band" key={`b-${index}`}>
                    <span className="mushaf-surah-name">{row.label}</span>
                  </div>
                );
              }
              if (row.kind === "basmala") {
                return (
                  <div className="mushaf-line mushaf-line-basmala" key={`m-${index}`}>
                    <span className="mushaf-basmala">بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ</span>
                  </div>
                );
              }
              return (
                <div className="mushaf-line" key={`w-${index}`}>
                  {row.items.map((item, itemIndex) =>
                    item.number ? (
                      <span
                        className="mushaf-ayah-number"
                        key={`n-${itemIndex}`}
                        role="button"
                        tabIndex={0}
                        onClick={() => onAyah(item.s, item.a, item.ayahText)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") onAyah(item.s, item.a, item.ayahText);
                        }}
                      >
                        {toArabicNumber(item.number)}
                        {item.sajda === 1 ? <span className="mushaf-sajda">۩</span> : null}
                      </span>
                    ) : (
                      <span className="mushaf-word" key={`w-${itemIndex}`} onClick={() => onAyah(item.s, item.a, item.ayahText)}>
                        {item.text}
                      </span>
                    ),
                  )}
                </div>
              );
            })}
        </div>
        <MushafFooter
          page={page.page}
          credit={t(isEnglish ? "en" : "ar", "features.quran.components.mushaf-reader.page-line-layout-quran-foundation")}
        />
      </div>
    </div>
  );
}

function MushafLeaf({
  page,
  onAyah,
  isEnglish,
  surahsIndex,
  lines,
  activeSurah,
  activeAyah,
}: {
  page: MushafPage;
  onAyah: (surah: number, ayah: number, text: string) => void;
  isEnglish: boolean;
  surahsIndex: SurahMeta[];
  lines?: number[];
  activeSurah?: number;
  activeAyah?: number | null;
}) {
  let previousSurah = 0;
  if (lines) {
    return (
      <MushafLineLeaf page={page} onAyah={onAyah} isEnglish={isEnglish} surahsIndex={surahsIndex} lines={lines} />
    );
  }
  return (
    <div className="mushaf-paper">
      <div className="mushaf-frame">
        <div className="mushaf-text">
          {page.ayahs.map((ayah) => {
            const startsSurah = ayah.s !== previousSurah;
            const surah = page.surahs.find((row) => row.id === ayah.s);
            previousSurah = ayah.s;
            return (
              <span key={`${ayah.s}-${ayah.a}`}>
                {startsSurah ? (
                  <>
                    <span className="mushaf-surah-band">
                      <span className="mushaf-surah-name">
                        {isEnglish
                          ? englishName(surahsIndex.find((row) => row.id === ayah.s))
                          : `سورة ${surah?.name ?? ""}`}
                      </span>
                    </span>
                    {ayah.b === 1 ? <span className="mushaf-basmala">بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ</span> : null}
                  </>
                ) : null}
                <span
                  className={
                    activeAyah && ayah.s === activeSurah && ayah.a === activeAyah
                      ? "mushaf-ayah mushaf-ayah-active"
                      : "mushaf-ayah"
                  }
                  role="button"
                  tabIndex={0}
                  onClick={() => onAyah(ayah.s, ayah.a, ayah.t)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") onAyah(ayah.s, ayah.a, ayah.t);
                  }}
                >
                  {ayah.t}
                  <span className="mushaf-ayah-number">{toArabicNumber(ayah.a)}</span>
                  {ayah.sajda === 1 ? (
                    <span className="mushaf-sajda" title={t(isEnglish ? "en" : "ar", "features.quran.components.mushaf-reader.prostration-verse")}>
                      ۩
                    </span>
                  ) : null}
                </span>{" "}
              </span>
            );
          })}
        </div>
        <MushafFooter page={page.page} />
      </div>
    </div>
  );
}
