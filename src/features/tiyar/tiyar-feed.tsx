"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FeedFamily, FeedItem } from "./types";

const FAMILIES: { id: FeedFamily | "all"; label: string }[] = [
  { id: "all", label: "الكل" },
  { id: "word", label: "كلمة" },
  { id: "tale", label: "حكاية" },
  { id: "voice", label: "صوت وصورة" },
  { id: "question", label: "سؤال" },
];

const KIND_LABEL: Record<string, string> = {
  ayah: "آية",
  hadith: "حديث",
  dua: "دعاء",
  story: "حكاية",
  battle: "غزوة",
  recitation: "تلاوة",
  question: "سؤال",
  teaser: "مقطع",
};

const arDigits = (n: number) => n.toLocaleString("ar-EG", { useGrouping: false });
const clock = (seconds: number) => `${arDigits(Math.floor(seconds / 60))}:${arDigits(seconds % 60).padStart(2, "٠")}`;

export function TiyarFeed({ name, items }: { name: string; items: FeedItem[] }) {
  const [family, setFamily] = useState<FeedFamily | "all">("all");
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [playingId, setPlayingId] = useState<string | null>(null);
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
          {FAMILIES.map((option) => (
            <button
              key={option.id}
              type="button"
              className="tiyar__chip"
              aria-pressed={family === option.id}
              onClick={() => pickFamily(option.id)}
            >
              {option.label}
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
                item.kind === "story" || item.kind === "battle" ? "card--scene" : "",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              {(item.kind === "story" || item.kind === "battle") && (
                <>
                  {inView[item.id] ? (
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
                      />
                    </picture>
                  ) : null}
                  <div className="card__scrim" />
                </>
              )}

              {item.kind === "teaser" && (
                <>
                  {inView[item.id] ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      className="card__poster"
                      src={item.poster}
                      alt=""
                      aria-hidden="true"
                      width={780}
                      height={1387}
                      decoding="async"
                    />
                  ) : null}
                  <div className="card__scrim" />
                  <div className="card__badges">
                    <span className="card__badge">{clock(item.teaserSeconds)}</span>
                    <span className="card__badge">
                      <svg width="14" height="13" viewBox="0 0 14 13" aria-hidden="true">
                        <path d="M1 4.4h2.3L6.9 1.8v9.4L3.3 8.6H1z" fill="#f4efe2" />
                        <path d="M2.2 1.4l9.6 10.2" stroke="#f4efe2" strokeWidth="1.3" strokeLinecap="round" />
                      </svg>
                      بدون صوت
                    </span>
                  </div>
                </>
              )}

              {item.kind === "recitation" && (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img className="card__pose" src={item.pose} alt="" aria-hidden="true" />
              )}

              <div className="card__ribbon">
                <span className="card__dot" aria-hidden="true" />
                {item.kind === "hadith" && item.isnadKept ? "حديث بسنده" : (KIND_LABEL[item.kind] ?? item.kind)}
              </div>

              <div className="card__body">
                {item.kind === "question" ? (
                  <>
                    <p className="card__question">{item.text}</p>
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
                        <strong>{chosen === item.correctAnswer ? "صح" : "مش دقيق"}</strong>
                        <span>{item.reason}</span>
                        <span className="card__chip-source">{item.source}</span>
                      </div>
                    )}
                  </>
                ) : item.kind === "story" || item.kind === "battle" ? (
                  <div>
                    <h2 className="card__title-scene">{item.title}</h2>
                    <p className="card__script">{item.text}</p>
                  </div>
                ) : item.kind === "recitation" ? (
                  <div>
                    <p className="card__script">{item.text}</p>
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
                          {playingId === item.id ? "شغّالة" : "تلاوة"}
                        </span>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="card__script">{item.text}</p>
                )}
              </div>

              <div className="card__band">
                <div className="card__meta">
                  <span>{item.kind === "teaser" ? item.title : item.source}</span>
                  {item.kind === "teaser" && <span>حلقة كاملة</span>}
                  {item.kind === "question" && <span>اختر إجابة</span>}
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
                      كمّل على يوتيوب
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
                      {item.kind === "hadith" ? "النص كامل" : item.kind === "recitation" ? "افتح المصحف" : "اقرأ أكثر"}
                    </span>
                    <span className="tiyar-r">↗</span>
                  </a>
                ) : null}
              </div>
            </article>
          );
        })}
      </div>

      <audio ref={audioRef} preload="none" onEnded={() => setPlayingId(null)} />
    </div>
  );
}
