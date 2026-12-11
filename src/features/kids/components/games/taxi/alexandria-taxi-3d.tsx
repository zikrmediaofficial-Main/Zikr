"use client";

import { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/components/layout/language-provider";
import type { GameDifficulty } from "@/lib/games/registry";
import type { GameSoundEvent } from "@/lib/games/tone-feedback";
import type { WorldHud } from "@/features/kids/components/games/world-game-stage";
import { getRidePlan } from "@/lib/games/taxi-ride";
import { getApprovedRoadQuestions, type VerifiedQuizQuestion } from "@/lib/games/verified-content";
import { getKidsLevelMeta } from "@/lib/games/kids-level-system";
import {
  KidsGameHeader,
  KidsGameHud,
  KidsGameStage,
  KidsProgress,
  TouchArrows,
  formatGameNumber,
} from "@/features/kids/components/games/kids-game-kit";
import type { TaxiRideEngine } from "@/features/kids/components/games/taxi/taxi-ride-engine";

export type TaxiGameProps = {
  difficulty: GameDifficulty;
  restartToken: number;
  paused: boolean;
  onHud: (hud: WorldHud) => void;
  onResult: (result: WorldHud) => void;
  onSound: (event: GameSoundEvent) => void;
};

/**
 * Alexandria Taxi, 3D.
 *
 * The canvas and the engine are loaded on demand, so a child who opens a
 * different game never downloads three.js. Everything the scene draws is built
 * from code in `taxi-art.ts` and laid out in `taxi-scenery.ts`; the rules that
 * decide the ride are pure functions in `src/lib/games/taxi-ride.ts`.
 */
export function AlexandriaTaxiGame({ difficulty, restartToken, paused, onHud, onResult, onSound }: TaxiGameProps) {
  const { isEnglish } = useLanguage();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<TaxiRideEngine | null>(null);
  const callbacksRef = useRef({ onHud, onResult, onSound });
  const firstRun = useRef(true);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const [question, setQuestion] = useState<VerifiedQuizQuestion | null>(null);
  const [answer, setAnswer] = useState<number | null>(null);
  const [hearts, setHearts] = useState(getRidePlan(difficulty).hearts);
  const [district, setDistrict] = useState(() => {
    const meta = getKidsLevelMeta("alexandria-taxi", difficulty, 0);
    return { label: isEnglish ? meta.titleEn : meta.titleAr, index: 0 };
  });
  const [hud, setHud] = useState({ score: 0, delivered: 0, distance: 0, mistakes: 0 });
  const [feedback, setFeedback] = useState(
    isEnglish ? "Drive the Corniche and pick up passengers from the kerb." : "سُق في الكورنيش والتقط الركاب من الرصيف.",
  );

  const plan = getRidePlan(difficulty);
  const num = (value: number) => (isEnglish ? String(value) : formatGameNumber(value));

  useEffect(() => {
    callbacksRef.current = { onHud, onResult, onSound };
  }, [onHud, onResult, onSound]);

  useEffect(() => {
    let cancelled = false;
    let engine: TaxiRideEngine | null = null;
    setStatus("loading");
    setQuestion(null);
    setAnswer(null);
    setHearts(plan.hearts);
    setHud({ score: 0, delivered: 0, distance: 0, mistakes: 0 });
    (async () => {
      try {
        const module = await import("@/features/kids/components/games/taxi/taxi-ride-engine");
        if (cancelled || !canvasRef.current) return;
        engine = new module.TaxiRideEngine({
          canvas: canvasRef.current,
          difficulty,
          isEnglish,
          questions: getApprovedRoadQuestions(),
          callbacks: {
            onHud: value => {
              setHud({ score: value.score, delivered: value.collectibles, distance: value.distance, mistakes: value.mistakes ?? 0 });
              callbacksRef.current.onHud(value);
            },
            onFeedback: setFeedback,
            onQuestion: value => {
              setQuestion(value);
              setAnswer(null);
            },
            onResult: value => callbacksRef.current.onResult(value),
            onSound: value => callbacksRef.current.onSound(value),
            onDistrict: (label, index) => setDistrict({ label, index }),
            onLives: value => setHearts(value),
            onReady: () => setStatus("ready"),
            onError: message => {
              setError(message);
              setStatus("error");
            },
          },
        });
        engineRef.current = engine;
        engine.start();
      } catch (cause) {
        if (cancelled) return;
        setError(cause instanceof Error ? cause.message : "unknown");
        setStatus("error");
      }
    })();
    return () => {
      cancelled = true;
      engine?.dispose();
      engineRef.current = null;
    };
    // The engine is rebuilt for a new difficulty only; restarts reuse it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [difficulty, isEnglish]);

  useEffect(() => {
    engineRef.current?.setPaused(paused);
  }, [paused]);

  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      return;
    }
    engineRef.current?.restart();
  }, [restartToken]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const key = event.key;
      const isLeft = key === "ArrowLeft" || key === "a" || key === "A";
      const isRight = key === "ArrowRight" || key === "d" || key === "D";
      if (!isLeft && !isRight) return;
      event.preventDefault();
      engineRef.current?.steer(isLeft ? -1 : 1);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  // A swipe across the stage steers too, which is how children hold a phone.
  const touchStart = useRef<number | null>(null);
  const onPointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    touchStart.current = event.clientX;
  };
  const onPointerUp = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (touchStart.current === null) return;
    const delta = event.clientX - touchStart.current;
    touchStart.current = null;
    if (Math.abs(delta) < 24) return;
    engineRef.current?.steer(delta > 0 ? 1 : -1);
  };

  const answerQuestion = (index: number) => {
    if (!question || answer !== null) return;
    setAnswer(index);
    engineRef.current?.answer(index);
    window.setTimeout(() => {
      setAnswer(null);
      setQuestion(null);
    }, 900);
  };

  return (
    <KidsGameStage theme="oasis" ariaLabel={isEnglish ? "Alexandria Taxi" : "تاكسي الإسكندرية"}>
      <KidsGameHeader
        eyebrow="ALEXANDRIA TAXI · 3D"
        title={isEnglish ? "Alexandria Taxi" : "تاكسي الإسكندرية"}
        description={
          isEnglish
            ? "Drive the Corniche in 3D, pick up passengers at the kerb, and answer one road question per ride."
            : "سُق في كورنيش الإسكندرية بمشهد ثلاثي الأبعاد، والتقط الركاب من الرصيف، وأجب عن سؤال طريق مع كل راكب."
        }
        right={
          <div className="hidden w-52 sm:block">
            <KidsProgress
              value={(hud.distance / plan.goalDistance) * 100}
              label={isEnglish ? `Stage ${district.index + 1}` : district.label}
            />
          </div>
        }
      />
      <div className="px-4 sm:px-6">
        <KidsGameHud
          items={[
            { label: isEnglish ? "Fare" : "الأجرة", value: hud.score, tone: "text-brand-gold" },
            { label: isEnglish ? "Passengers" : "الركاب", value: `${num(hud.delivered)}/${num(plan.targetPassengers)}`, tone: "text-brand-emerald" },
            { label: isEnglish ? "Tries" : "المحاولات", value: num(Math.max(0, hearts)), tone: "text-rose-100" },
            { label: isEnglish ? "Distance" : "المسافة", value: hud.distance, tone: "text-sky-200" },
            { label: isEnglish ? "Stage" : "المرحلة", value: `${num(district.index + 1)}/${num(30)}`, tone: "text-violet-200" },
          ]}
        />
      </div>

      <div className="relative mx-4 mt-4 h-[520px] overflow-hidden rounded-[2rem] border border-white/10 bg-[#0b2a34] sm:mx-6 sm:h-[600px]">
        <canvas
          ref={canvasRef}
          className="absolute inset-0 h-full w-full touch-none"
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
          aria-label={isEnglish ? "The 3D Corniche, seen from behind the taxi" : "كورنيش الإسكندرية ثلاثي الأبعاد من خلف التاكسي"}
        />

        {status !== "ready" && (
          <div className="absolute inset-0 grid place-items-center bg-[#071b24]/85 p-6 text-center">
            {status === "loading" ? (
              <div>
                <div className="mx-auto h-10 w-10 animate-spin rounded-full border-2 border-brand-gold/30 border-t-brand-gold" />
                <p className="mt-4 text-sm font-bold text-brand-cream/80">
                  {isEnglish ? "Building the Corniche…" : "بنجهّز الكورنيش…"}
                </p>
              </div>
            ) : (
              <div className="max-w-sm">
                <p className="text-3xl" aria-hidden="true">🚕</p>
                <p className="mt-3 text-base font-black text-brand-gold">
                  {isEnglish ? "This device could not open the 3D view" : "الجهاز لم يستطع فتح العرض ثلاثي الأبعاد"}
                </p>
                <p className="mt-2 text-xs leading-6 text-brand-cream/60">
                  {isEnglish
                    ? "Turn on hardware acceleration or open the game in Chrome, and it will run."
                    : "شغّل تسريع الرسوم أو افتح اللعبة في كروم وستعمل."}
                </p>
                {error && <p className="mt-2 break-words text-[10px] text-brand-cream/30">{error}</p>}
              </div>
            )}
          </div>
        )}

        <div className="pointer-events-none absolute left-4 top-4 flex items-center gap-2">
          <div className="rounded-full border border-white/15 bg-black/35 px-3 py-1.5 text-sm font-black text-brand-cream backdrop-blur-sm">
            {Array.from({ length: plan.hearts }, (_, index) => (
              <span key={index} className={index < hearts ? "text-rose-300" : "text-white/20"}>
                ♥
              </span>
            ))}
          </div>
          <div className="rounded-full border border-white/15 bg-black/35 px-3 py-1.5 text-xs font-bold text-brand-cream/90 backdrop-blur-sm">
            {district.label}
          </div>
        </div>

        <div className="absolute inset-x-0 bottom-0 border-t border-white/10 bg-black/25 px-4 py-1.5 backdrop-blur-sm">
          <TouchArrows
            onLeft={() => engineRef.current?.steer(-1)}
            onRight={() => engineRef.current?.steer(1)}
            onAction={() => undefined}
            hideAction
          />
        </div>

        {question && (
          <div className="absolute inset-0 z-50 grid place-items-center bg-[#041017]/88 p-4 backdrop-blur-md">
            <div className="taxi-dark-panel on-dark w-full max-w-2xl rounded-[2rem] border border-brand-gold/25 bg-[#0a1b26] p-5 sm:p-7">
              <p className="taxi-eyebrow text-xs font-black tracking-[0.18em] text-brand-emerald">
                {isEnglish ? "ROAD QUESTION" : "سؤال الطريق"}
              </p>
              {isEnglish && (
                <p className="taxi-note mt-2 text-xs leading-6 text-brand-cream/55">
                  The question and choices use the approved Arabic source content.
                </p>
              )}
              <h4 className="taxi-question mt-3 text-2xl font-black text-brand-cream">{question.text}</h4>
              <div className="mt-5 grid gap-3">
                {question.options.map((option, index) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => answerQuestion(index)}
                    disabled={answer !== null}
                    className={[
                      "taxi-option min-h-12 rounded-2xl border p-4 text-right transition",
                      answer === index
                        ? index === question.correctAnswer
                          ? "border-brand-emerald bg-brand-emerald/15 text-brand-emerald"
                          : "border-rose-300/30 bg-rose-300/10 text-rose-100"
                        : answer !== null && index === question.correctAnswer
                          ? "border-brand-emerald/60 bg-brand-emerald/10 text-brand-emerald"
                          : "border-white/10 bg-white/[0.03] text-brand-cream hover:border-brand-gold/40",
                    ].join(" ")}
                  >
                    {option}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      <div
        role="status"
        aria-live="polite"
        className="taxi-status on-dark relative z-30 mx-4 mt-4 rounded-2xl border border-brand-gold/30 bg-[#0b1f28] px-4 py-3 text-sm leading-7 text-brand-cream"
      >
        {feedback}
      </div>
    </KidsGameStage>
  );
}
