"use client";

import { ARABIC_MARKS } from "@/lib/search/arabic-marks";
import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FEED_STRINGS, type FeedLocale } from "./strings";
import type { FeedFamily, FeedItem } from "./types";

const FAMILY_ORDER: (FeedFamily | "all")[] = ["all", "word", "tale", "voice", "question"];

const arDigits = (n: number) => n.toLocaleString("ar-EG", { useGrouping: false });
const clock = (seconds: number) => `${arDigits(Math.floor(seconds / 60))}:${arDigits(seconds % 60).padStart(2, "٠")}`;

export function TiyarFeed({
  name,
  items,
  locale = "ar",
}: {
  name: string;
  items: FeedItem[];
  locale?: FeedLocale;
}) {
  const t = FEED_STRINGS[locale];
  /** The record's own English field when it has one; otherwise the Arabic, marked as such. */
  const bodyOf = (item: FeedItem) => (locale === "en" && item.textEn ? item.textEn : item.text);
  const bodyLang = (item: FeedItem) => (locale === "en" && item.textEn ? "en" : "ar");
  const titleOf = (item: FeedItem) => (locale === "en" && item.titleEn ? item.titleEn : item.title);
  const sourceOf = (item: FeedItem) => (locale === "en" && item.sourceEn ? item.sourceEn : item.source);
  /**
   * How much frame the text should take. A short verse at reading size floats in
   * two voids on a full-screen card, and a long record at display size overflows it,
   * so the size follows the text length instead of the card kind. Diacritics are
   * stripped before counting: they inflate Arabic length without taking up width.
   */
  const scaleOf = (item: FeedItem) => {
    const letters = (item.matn ?? bodyOf(item) ?? "").replace(ARABIC_MARKS, "").length;
    // Latin words are longer per unit of meaning than Arabic, so the same frame holds more
    // Arabic letters before the text has to step down.
    if (letters <= (bodyLang(item) === "en" ? 60 : 26)) return "card__script--short";
    if (letters <= 110) return "card__script--mid";
    return "";
  };
  const [family, setFamily] = useState<FeedFamily | "all">("all");
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [chainOpen, setChainOpen] = useState<string | null>(null);
  /** Cards whose content image failed. The scene art hides instead; these two need a stand-in. */
  const [imageFailed, setImageFailed] = useState<Record<string, true>>({});

  /**
   * A chain that runs past the panel has to say so. Without the fade the last visible line
   * looks like the end of the isnad, which is the one thing this card must not suggest.
   */
  const chainOverflow = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const update = () => {
      const overflows = el.scrollHeight > el.clientHeight + 1;
      const atEnd = el.scrollTop + el.clientHeight >= el.scrollHeight - 2;
      el.dataset.overflow = overflows ? "true" : "false";
      el.dataset.atend = atEnd ? "true" : "false";
    };
    update();
    el.onscroll = update;
  }, []);
  /** Cards whose media may load. Empty until a card is actually on screen. */
  const [inView, setInView] = useState<Record<string, true>>({});

  const streamRef = useRef<HTMLDivElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const visible = useMemo(
    () => (family === "all" ? items : items.filter((item) => item.family === family)),
    [family, items],
  );

  /** One sound owner: leaving a card pauses it, and nothing plays from an unfocused card. */
  const stopSound = useCallback(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
    }
    setPlayingId(null);
  }, []);

  useEffect(() => {
    const root = streamRef.current;
    if (!root) return;
    const cards = Array.from(root.querySelectorAll<HTMLElement>("[data-card-id]"));
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.6) {
            setFocusedId(entry.target.getAttribute("data-card-id"));
          }
        }
      },
      { root, threshold: [0.6] },
    );
    cards.forEach((card) => observer.observe(card));

    /**
     * Media is not requested until its card is on screen. No rootMargin on purpose: the
     * point is that a reader who never reaches a card never pays for its image.
     */
    const media = new IntersectionObserver(
      (entries) => {
        const arrived = entries.filter((entry) => entry.isIntersecting).map((entry) => entry.target.getAttribute("data-card-id"));
        if (!arrived.length) return;
        setInView((prev) => {
          const next = { ...prev };
          for (const id of arrived) if (id) next[id] = true;
          return next;
        });
      },
      { root, threshold: 0.01 },
    );
    cards.forEach((card) => media.observe(card));

    return () => {
      observer.disconnect();
      media.disconnect();
    };
  }, [visible]);

  useEffect(() => {
    if (playingId && focusedId !== playingId) stopSound();
  }, [focusedId, playingId, stopSound]);

  /** A card is addressable: /tiyar#<card-id> opens on that card. */
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.replace("#", ""));
    if (!id) return;
    const stream = streamRef.current;
    const target = stream?.querySelector<HTMLElement>(`[data-card-id="${CSS.escape(id)}"]`);
    if (!stream || !target) return;
    // Every card is exactly one screen tall, so the position is index arithmetic: no
    // smooth scroll, and no chance of landing between two cards.
    const index = Array.from(stream.querySelectorAll<HTMLElement>("[data-card-id]")).indexOf(target);
    if (index < 0) return;
    stream.scrollTo({ top: index * stream.clientHeight, behavior: "instant" as ScrollBehavior });
  }, [visible]);

  const toggleSound = useCallback(
    (item: FeedItem & { audio: string }) => {
      const audio = audioRef.current;
      if (!audio) return;
      if (playingId === item.id) {
        stopSound();
        return;
      }
      audio.src = item.audio;
      void audio.play().then(() => setPlayingId(item.id)).catch(() => setPlayingId(null));
    },
    [playingId, stopSound],
  );

  const pickFamily = (next: FeedFamily | "all") => {
    stopSound();
    setFamily(next);
    streamRef.current?.scrollTo({ top: 0 });
  };

  const answer = (item: FeedItem & { correctAnswer: number }, index: number) => {
    setAnswers((prev) => (prev[item.id] !== undefined ? prev : { ...prev, [item.id]: index }));
  };

  return (
    <div className="tiyar">
      <header className="tiyar__bar">
        <div className="tiyar__name">
          {name.split(" ")[0]}
          <small>{(name.split(" ").slice(1).join(" ") || "")}</small>
        </div>
        <div className="tiyar__chips" role="group" aria-label="تصفية">
          {FAMILY_ORDER.map((option) => (
            <button
              key={option}
              type="button"
              className="tiyar__chip"
              aria-pressed={family === option}
              onClick={() => pickFamily(option)}
            >
              {t.families[option] ?? option}
            </button>
          ))}
        </div>
      </header>

      <div className="tiyar__stream" ref={streamRef}>
        {visible.map((item) => {
          const focused = focusedId === item.id;
          const chosen = item.kind === "question" ? answers[item.id] : undefined;
          const answered = chosen !== undefined;

          return (
            <article
              key={item.id}
              data-card-id={item.id}
              data-focused={focused ? "true" : "false"}
              className={[
                "card",
                `card--${item.kind}`,
                item.kind === "hadith" && item.isnadKept ? "card--hadith-chain" : "",
                item.kind === "story" ||
                item.kind === "battle" ||
                item.kind === "seerah" ||
                item.kind === "prophet"
                  ? "card--scene"
                  : "",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              {(item.kind === "story" ||
                item.kind === "battle" ||
                item.kind === "seerah" ||
                item.kind === "prophet") && (
                <>
                  {inView[item.id] ? (
                    /* Art direction: two formats and two widths, which next/image cannot
                       express. verify-adsense-readiness allows this shape and only this shape. */
                    <picture>
                      <source
                        type="image/avif"
                        srcSet={`${item.scene}-390.avif 390w, ${item.scene}-780.avif 780w`}
                        sizes="(min-width: 900px) 900px, 100vw"
                      />
                      <source
                        type="image/webp"
                        srcSet={`${item.scene}-390.webp 390w, ${item.scene}-780.webp 780w`}
                        sizes="(min-width: 900px) 900px, 100vw"
                      />
                      <img
                        className="card__bg"
                        src={`${item.scene}-390.webp`}
                        alt=""
                        aria-hidden="true"
                        width={390}
                        height={693}
                        decoding="async"
                        onError={(event) => {
                          event.currentTarget.style.display = "none";
                        }}
                      />
                    </picture>
                  ) : null}
                  <div className="card__scrim" />
                </>
              )}

              {item.kind === "teaser" && (
                <>
                  {inView[item.id] && !imageFailed[item.id] ? (
                    <Image
                      className="card__poster"
                      src={item.poster}
                      alt=""
                      aria-hidden="true"
                      fill
                      unoptimized
                      sizes="(min-width: 900px) 900px, 100vw"
                      onError={() => setImageFailed((prev) => ({ ...prev, [item.id]: true }))}
                    />
                  ) : null}
                  {imageFailed[item.id] && (
                    <div className="card__poster card__poster--failed" aria-hidden="true">
                      <span>{t.imageFailed}</span>
                    </div>
                  )}
                  <div className="card__scrim" />
                  <div className="card__badges">
                    <span className="card__badge">{clock(item.teaserSeconds)}</span>
                    <span className="card__badge">
                      <svg width="14" height="13" viewBox="0 0 14 13" aria-hidden="true">
                        <path d="M1 4.4h2.3L6.9 1.8v9.4L3.3 8.6H1z" fill="#f4efe2" />
                        <path d="M2.2 1.4l9.6 10.2" stroke="#f4efe2" strokeWidth="1.3" strokeLinecap="round" />
                      </svg>
                      {t.soundOff}
                    </span>
                  </div>
                </>
              )}

              {/* The figure is 200 KB and sits far down the feed, so it is not requested
                  until its own card is on screen, the same rule the scene art follows. */}
              {item.kind === "recitation" && inView[item.id] && !imageFailed[item.id] && (
                /* The figure is one 512 still in three formats: AVIF at about 13 KB, WebP at
                   about 26, and the PNG it was drawn as as the fallback. next/image cannot
                   negotiate formats, so this is the picture shape verify-adsense-readiness
                   allows and the one the scene art already uses. Same dimensions, no resizing. */
                <picture className="card__pose-picture">
                  <source type="image/avif" srcSet={item.pose.replace(/\.png$/, ".avif")} />
                  <source type="image/webp" srcSet={item.pose.replace(/\.png$/, ".webp")} />
                  <img
                    className="card__pose"
                    src={item.pose}
                    alt=""
                    aria-hidden="true"
                    width={512}
                    height={512}
                    loading="lazy"
                    decoding="async"
                    onError={() => setImageFailed((prev) => ({ ...prev, [item.id]: true }))}
                  />
                </picture>
              )}
              {item.kind === "recitation" && imageFailed[item.id] && (
                <div className="card__pose card__pose--failed" aria-hidden="true">
                  <span>{t.imageFailed}</span>
                </div>
              )}

              <div className="card__ribbon">
                <span className="card__dot" aria-hidden="true" />
                {item.kind === "hadith" && item.isnadKept
                ? locale === "en"
                  ? "Hadith, with chain"
                  : "حديث بسنده"
                : (t.kinds[item.kind] ?? item.kind)}
              </div>

              <div className="card__body">
                {item.kind === "question" ? (
                  <>
                    <p className="card__question" lang={bodyLang(item)}>
                      {bodyOf(item)}
                    </p>
                    <div className="card__options">
                      {item.options.map((option, index) => {
                        const state = !answered
                          ? undefined
                          : index === item.correctAnswer
                            ? "right"
                            : index === chosen
                              ? "wrong"
                              : undefined;
                        return (
                          <button
                            key={option}
                            type="button"
                            className="card__option"
                            data-state={state}
                            disabled={answered}
                            onClick={() => answer(item, index)}
                          >
                            <span>{option}</span>
                            {state === "right" && <span aria-hidden="true">✓</span>}
                            {state === "wrong" && <span aria-hidden="true">✕</span>}
                          </button>
                        );
                      })}
                    </div>
                    {answered && (
                      <div className="card__verdict">
                        <strong>{chosen === item.correctAnswer ? t.right : t.notQuite}</strong>
                        <span>{item.reason}</span>
                        <span className="card__chip-source">{item.source}</span>
                      </div>
                    )}
                  </>
                ) : item.kind === "story" ||
                  item.kind === "battle" ||
                  item.kind === "seerah" ||
                  item.kind === "prophet" ? (
                  <div>
                    <h2 className="card__title-scene" lang={bodyLang(item)}>
                      {titleOf(item)}
                    </h2>
                    <p className="card__script" lang={bodyLang(item)}>
                      {bodyOf(item)}
                    </p>
                  </div>
                ) : item.kind === "recitation" ? (
                  <div>
                    <p className={`card__script ${scaleOf(item)}`} lang="ar">
                      {item.text}
                    </p>
                    {focused && (
                      <div className="card__sound">
                        <button
                          type="button"
                          className="card__play"
                          onClick={() => toggleSound(item)}
                          aria-label={playingId === item.id ? "أوقف التلاوة" : "شغّل التلاوة"}
                        >
                          {playingId === item.id ? (
                            <svg viewBox="0 0 18 18" aria-hidden="true">
                              <rect x="4" y="3" width="3.6" height="12" fill="currentColor" />
                              <rect x="10.4" y="3" width="3.6" height="12" fill="currentColor" />
                            </svg>
                          ) : (
                            <svg viewBox="0 0 18 18" aria-hidden="true">
                              <path d="M5 3l9 6-9 6z" fill="currentColor" />
                            </svg>
                          )}
                        </button>
                        <span className="card__sound-label">
                          {playingId === item.id ? t.playing : t.listen}
                        </span>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className={`card__script ${scaleOf(item)}`} lang={bodyLang(item)}>
                    {item.matn ?? bodyOf(item)}
                    {item.kind === "ayah" && item.ayahNumber !== undefined && (
                      /* The mushaf marks the end of an ayah with a rosette carrying its
                         number. Without it a wrapped ayah reads like two verses. The number
                         comes from the record; a card without one shows no rosette rather
                         than a number parsed out of its id. */
                      <span className="card__ayah-end" aria-hidden="true">
                        {`\u06DD${arDigits(item.ayahNumber)}`}
                      </span>
                    )}
                  </p>
                )}
              </div>

              <div className="card__band">
                <div className="card__meta">
                  <span lang={locale === "en" && !item.sourceEn ? "ar" : undefined}>
                    {item.kind === "teaser" ? titleOf(item) : sourceOf(item)}
                  </span>
                  {item.kind === "teaser" && <span>{t.fullEpisode}</span>}
                  {item.kind === "question" && <span>{t.pickAnswer}</span>}
                  {item.isnadKept && item.isnad && (
                    <button
                      type="button"
                      className="card__chain-toggle"
                      aria-expanded={chainOpen === item.id}
                      onClick={() => setChainOpen(chainOpen === item.id ? null : item.id)}
                    >
                      {t.chain}
                    </button>
                  )}
                </div>
                {item.kind === "teaser" ? (
                  <a
                    className="card__action"
                    href={item.href}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <span className="tiyar-l">
                      <span className="yt-mark" aria-hidden="true" />
                      {t.keepOnYoutube}
                    </span>
                    <span className="tiyar-r">
                      {clock(item.episodeSeconds)} ↗
                    </span>
                  </a>
                ) : item.href ? (
                  <a
                    className="card__action card__action--ghost"
                    href={item.href}
                    {...(item.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                  >
                    <span className="tiyar-l">
                      {item.kind === "hadith" ? t.fullText : item.kind === "recitation" ? t.openMushaf : t.readMore}
                    </span>
                    <span className="tiyar-r">↗</span>
                  </a>
                ) : null}
              </div>
              {chainOpen === item.id && item.isnad && (
                <div className="card__chain-wrap">
                <div className="card__chain" role="dialog" aria-label={t.chain} ref={chainOverflow}>
                  <div className="card__chain-head">
                    <span>{t.chain}</span>
                    <button
                      type="button"
                      className="card__chain-close"
                      onClick={() => setChainOpen(null)}
                    >
                      {t.close}
                    </button>
                  </div>
                  <p className="card__chain-hint">{t.chainHint}</p>
                  <p className="card__chain-text" lang="ar">
                    {item.isnad}
                  </p>
                </div>
                <div className="card__chain-fade" aria-hidden="true" />
                </div>
              )}
            </article>
          );
        })}
      </div>

      <audio ref={audioRef} preload="none" onEnded={() => setPlayingId(null)} />
    </div>
  );
}
