"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useLanguage } from "@/components/layout/language-provider";
import { useManagedTimeouts } from "@/features/kids/components/games/use-managed-timeouts";
import type { GameDifficulty } from "@/lib/games/registry";
import type { GameSoundEvent } from "@/lib/games/tone-feedback";
import type { WorldHud } from "@/features/kids/components/games/world-game-stage";
import { KidsGameWorld } from "@/features/kids/components/games/kids-game-visuals";
import {
  KidsGameHeader,
  KidsGameHud,
  KidsGameStage,
  KidsProgress,
  TouchArrows,
  formatGameNumber,
} from "@/features/kids/components/games/kids-game-kit";
import { RoadScene, getRoadTheme, roadLaneLeft, roadScale } from "@/features/kids/components/games/road-scene";
import { getKidsLevelMeta } from "@/lib/games/kids-level-system";
import { getApprovedRoadQuestions, type VerifiedQuizQuestion } from "@/lib/games/verified-content";
import { gameKeyAction } from "@/lib/games/gameplay-helpers";
import {
  TAXI_LANE_COUNT,
  getAlexandriaTaxiRules,
  taxiFareFor,
  taxiLaneAfterMove,
  taxiLevelAt,
  taxiSpeedAt,
  taxiTrackFor,
  type TaxiLane,
  type TaxiTrackObject,
} from "@/lib/games/taxi";

export type TaxiGameProps = {
  difficulty: GameDifficulty;
  restartToken: number;
  paused: boolean;
  onHud: (hud: WorldHud) => void;
  onResult: (result: WorldHud) => void;
  onSound: (event: GameSoundEvent) => void;
};

/** How far ahead of the bumper the road is drawn, in the same units as `at`. */
const TAXI_VIEW_AHEAD = 900;
// The touch arrows sit in the stage's bottom band, so the taxi rides above them
// instead of disappearing behind the controls at 82%.
const TAXI_PLAYER_POSITION = 74;
const TAXI_TRACK_LENGTH = 64;

type TaxiModel = {
  lane: TaxiLane;
  distance: number;
  score: number;
  served: number;
  mistakes: number;
  trackIndex: number;
  questionOpen: boolean;
  completed: boolean;
};

function TaxiCar({ moving }: { moving: boolean }) {
  return (
    <svg width="72" height="86" viewBox="0 0 72 86" role="img" aria-label="سيارة تاكسي">
      <ellipse cx="36" cy="80" rx="26" ry="5" fill="rgba(0,0,0,.28)" />
      <rect x="10" y="30" width="52" height="42" rx="12" fill="#f2c14e" stroke="#a8791f" strokeWidth="2" />
      <rect x="16" y="38" width="40" height="16" rx="6" fill="#9fd8f2" stroke="#5b93ad" strokeWidth="1.5" />
      <rect x="22" y="18" width="28" height="12" rx="5" fill="#2a6f8f" />
      <rect x="26" y="10" width="20" height="9" rx="3" fill="#f7f3e3" stroke="#a8791f" strokeWidth="1.5" />
      <circle cx="22" cy="74" r="7" fill="#2b2b2b" />
      <circle cx="50" cy="74" r="7" fill="#2b2b2b" />
      {moving && (
        <>
          <rect x="12" y="66" width="6" height="4" rx="2" fill="#e5533d" />
          <rect x="54" y="66" width="6" height="4" rx="2" fill="#e5533d" />
        </>
      )}
    </svg>
  );
}

function PassengerMark() {
  return (
    <svg width="40" height="52" viewBox="0 0 40 52" role="img" aria-label="راكب ينتظر">
      <ellipse cx="20" cy="48" rx="14" ry="3" fill="rgba(0,0,0,.25)" />
      <circle cx="20" cy="12" r="8" fill="#f0c9a0" stroke="#b98a5f" strokeWidth="1.5" />
      <path d="M8 46V28a12 12 0 0 1 24 0v18z" fill="#2f8f7a" stroke="#1f6355" strokeWidth="1.5" />
      <rect x="30" y="20" width="4" height="18" rx="2" fill="#b98a5f" />
    </svg>
  );
}

export function AlexandriaTaxiGame({ difficulty, restartToken, paused, onHud, onResult, onSound }: TaxiGameProps) {
  const { isEnglish } = useLanguage();
  const isEnglishRef = useRef(isEnglish);
  useEffect(() => {
    isEnglishRef.current = isEnglish;
  }, [isEnglish]);

  // Arabic copy carries Arabic-Indic digits; the English copy keeps Latin ones.
  const num = (value: number) => (isEnglish ? String(value) : formatGameNumber(value, "ar"));

  const rules = useMemo(() => getAlexandriaTaxiRules(difficulty), [difficulty]);
  const questions = useMemo(() => getApprovedRoadQuestions(), []);
  const track = useMemo(
    () => taxiTrackFor(rules, difficulty.length * 37 + 11, TAXI_TRACK_LENGTH),
    [difficulty, rules],
  );
  const createModel = (): TaxiModel => ({
    lane: 1,
    distance: 0,
    score: 0,
    served: 0,
    mistakes: 0,
    trackIndex: 0,
    questionOpen: false,
    completed: false,
  });
  const stateRef = useRef<TaxiModel>(createModel());
  const [state, setState] = useState<TaxiModel>(createModel);
  const [question, setQuestion] = useState<VerifiedQuizQuestion | null>(null);
  const [answer, setAnswer] = useState<number | null>(null);
  const [feedback, setFeedback] = useState(
    isEnglish ? "Drive, stop for a passenger, and answer the road question." : "سُق حتى تجد راكبًا، ثم أجب عن سؤال الطريق.",
  );
  const completionRef = useRef(false);
  const { scheduleTimeout } = useManagedTimeouts(`${difficulty}:${restartToken}`, paused);

  const reset = () => {
    const next = createModel();
    stateRef.current = next;
    setState({ ...next });
    setQuestion(null);
    setAnswer(null);
    completionRef.current = false;
    setFeedback(
      isEnglishRef.current
        ? "Drive, stop for a passenger, and answer the road question."
        : "سُق حتى تجد راكبًا، ثم أجب عن سؤال الطريق.",
    );
    onHud({ score: 0, collectibles: 0, distance: 0, combo: 0, level: 1, completed: false });
  };

  useEffect(() => {
    reset();
    // Reset is controlled by difficulty/restartToken only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [difficulty, restartToken, rules]);

  const move = (delta: -1 | 1) => {
    const current = stateRef.current;
    if (paused || current.questionOpen || current.completed) return;
    const nextLane = taxiLaneAfterMove(current.lane, delta);
    if (nextLane === current.lane) return;
    current.lane = nextLane;
    setState({ ...current });
    onSound("move");
  };

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const action = gameKeyAction(event);
      if (action === "left") {
        event.preventDefault();
        move(-1);
      }
      if (action === "right") {
        event.preventDefault();
        move(1);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
    // move reads refs and props intentionally.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paused]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      const current = stateRef.current;
      if (paused || current.questionOpen || current.completed) return;

      const dt = 0.05;
      const levelIndex = taxiLevelAt(current.distance, rules) - 1;
      const levelMeta = getKidsLevelMeta("alexandria-taxi", difficulty, levelIndex);
      const speed = taxiSpeedAt(rules, levelIndex) * levelMeta.pace;
      const previousDistance = current.distance;
      current.distance = Math.min(rules.goalDistance, current.distance + speed * dt);
      // The fare is earned only by answering a passenger's question. Distance is
      // tracked separately, so the two tiles must never show the same number.

      // Walk the seeded track: anything the bumper just passed either waits in
      // another lane, becomes a passenger, or is a hazard in this one.
      let openedQuestion = false;
      while (current.trackIndex < track.length && track[current.trackIndex].at <= current.distance) {
        const object: TaxiTrackObject = track[current.trackIndex];
        current.trackIndex += 1;
        if (object.lane !== current.lane) continue;
        if (object.kind === "hazard") {
          current.mistakes += 1;
          onSound("miss");
          setFeedback(
            isEnglishRef.current
              ? "Careful! A hazard in your lane. Change lanes earlier next time."
              : "انتبه! عائق في مسارك. غيّر المسار أبكر في المرة القادمة.",
          );
          continue;
        }
        if (!openedQuestion && questions.length > 0) {
          openedQuestion = true;
          current.questionOpen = true;
          setQuestion(questions[current.served % questions.length]);
          setAnswer(null);
          setFeedback(
            isEnglishRef.current
              ? "A passenger is on board. Answer the road question to finish the ride."
              : "راكب معك الآن. أجب عن سؤال الطريق لإتمام المشوار.",
          );
        }
      }

      if (current.distance >= rules.goalDistance) {
        current.completed = true;
        const finalHud: WorldHud = {
          score: Math.max(0, Math.floor(current.score)),
          collectibles: current.served,
          distance: Math.floor(current.distance),
          combo: current.served,
          level: rules.levelCount,
          completed: true,
        };
        setState({ ...current });
        onHud(finalHud);
        if (!completionRef.current) {
          completionRef.current = true;
          onSound("success");
          onResult(finalHud);
        }
        return;
      }

      if (previousDistance !== current.distance) {
        const hud: WorldHud = {
          score: Math.max(0, Math.floor(current.score)),
          collectibles: current.served,
          distance: Math.floor(current.distance),
          combo: current.served,
          level: taxiLevelAt(current.distance, rules),
          completed: false,
        };
        setState({ ...current });
        onHud(hud);
      }
    }, 50);

    return () => window.clearInterval(interval);
  }, [difficulty, onHud, onResult, onSound, paused, questions, rules, track]);

  const answerQuestion = (index: number) => {
    if (paused || !question || answer !== null) return;
    const current = stateRef.current;
    const correct = index === question.correctAnswer;
    setAnswer(index);
    const fare = taxiFareFor(rules, correct);
    current.score = Math.max(0, current.score + fare.score);
    current.mistakes += fare.mistakes;
    current.served += correct ? 1 : 0;
    onSound(correct ? "success" : "miss");
    setFeedback(
      correct
        ? isEnglishRef.current
          ? "Right answer. The fare is paid and the passenger is on their way."
          : "إجابة صحيحة. تم دفع الأجرة ووصل الراكب."
        : isEnglishRef.current
          ? "Not this time. The answer is shown, and the road is still open."
          : "ليست هذه المرة. ظهرت الإجابة الصحيحة، والطريق ما زال مفتوحًا.",
    );
    scheduleTimeout(() => {
      current.questionOpen = false;
      setQuestion(null);
      setAnswer(null);
      setState({ ...current });
    }, 900);
  };

  const levelIndex = Math.max(0, taxiLevelAt(state.distance, rules) - 1);
  const levelMeta = getKidsLevelMeta("alexandria-taxi", difficulty, levelIndex);
  const visible = track.filter(
    object => object.at - state.distance <= TAXI_VIEW_AHEAD && object.at - state.distance >= -40,
  );

  return (
    <KidsGameStage theme="oasis" ariaLabel={isEnglish ? "Alexandria Taxi" : "تاكسي الإسكندرية"}>
      <KidsGameWorld gameId="alexandria-taxi" />
      <KidsGameHeader
        eyebrow="ALEXANDRIA TAXI"
        title={isEnglish ? "Alexandria Taxi" : "تاكسي الإسكندرية"}
        description={
          isEnglish
            ? "Drive the Corniche, pick up passengers, and answer one road question per ride."
            : "سُق في الكورنيش، والتقط الركاب، وأجب عن سؤال طريق مع كل مشوار."
        }
        right={
          <div className="hidden w-52 sm:block">
            <KidsProgress
              value={(state.distance / rules.goalDistance) * 100}
              label={isEnglish ? levelMeta.titleEn : levelMeta.titleAr}
            />
          </div>
        }
      />
      <div className="px-4 sm:px-6">
        <KidsGameHud
          items={[
            { label: isEnglish ? "Fare" : "الأجرة", value: state.score, tone: "text-brand-gold" },
            { label: isEnglish ? "Passengers" : "الركاب", value: state.served, tone: "text-brand-emerald" },
            { label: isEnglish ? "Mistakes" : "الأخطاء", value: state.mistakes, tone: "text-rose-100" },
            { label: isEnglish ? "Distance" : "المسافة", value: Math.floor(state.distance), tone: "text-sky-200" },
            { label: isEnglish ? "Level" : "المستوى", value: `${num(levelIndex + 1)}/${num(rules.levelCount)}`, tone: "text-violet-200" },
          ]}
        />
      </div>

      <div className="relative mx-4 mt-4 h-[580px] overflow-hidden rounded-[2rem] border border-white/10 bg-[#0b2a34] sm:mx-6">
        <RoadScene theme={getRoadTheme(levelIndex)} distance={state.distance} />

        <div className="absolute left-5 top-5 rounded-full border border-brand-emerald/20 bg-brand-emerald/10 px-4 py-2 text-sm font-bold text-brand-emerald">
          {isEnglish ? "Lane " : "المسار "}
          <span dir="ltr" className="inline-block">{num(state.lane + 1)}/{num(TAXI_LANE_COUNT)}</span>
        </div>

        {visible.map(object => {
          const ahead = object.at - state.distance;
          const position = TAXI_PLAYER_POSITION - (ahead / TAXI_VIEW_AHEAD) * TAXI_PLAYER_POSITION;
          return (
            <div
              key={object.id}
              className="absolute z-20"
              style={{
                left: `${roadLaneLeft(object.lane, position)}%`,
                top: `${position}%`,
                transform: `translate(-50%,-100%) scale(${Math.max(0.35, roadScale(position))})`,
                transformOrigin: "bottom center",
              }}
            >
              {object.kind === "passenger" ? <PassengerMark /> : <TaxiCone />}
            </div>
          );
        })}

        <div
          className="absolute z-30"
          style={{ left: `${16.5 + state.lane * 33.5}%`, top: `${TAXI_PLAYER_POSITION}%`, transform: "translate(-50%,-50%)" }}
        >
          <TaxiCar moving={!paused && !state.questionOpen && !state.completed} />
        </div>

        <div className="absolute inset-x-0 bottom-0 z-40 border-t border-white/10 bg-black/30 px-4 py-4 backdrop-blur-md">
          <TouchArrows onLeft={() => move(-1)} onRight={() => move(1)} onAction={() => undefined} hideAction />
        </div>

        {state.questionOpen && question && (
          <div className="absolute inset-0 z-50 grid place-items-center bg-[#041017]/85 p-4 backdrop-blur-md">
            <div className="w-full max-w-2xl rounded-[2rem] border border-brand-gold/25 bg-[#0a1b26] p-5 sm:p-7">
              <p className="text-xs font-black tracking-[0.18em] text-brand-emerald">
                {isEnglish ? "ROAD QUESTION" : "سؤال الطريق"}
              </p>
              {isEnglish && (
                <p className="mt-2 text-xs leading-6 text-brand-cream/55">
                  The question and choices use the approved Arabic source content.
                </p>
              )}
              <h4 className="mt-3 text-2xl font-black text-brand-cream">{question.text}</h4>
              <div className="mt-5 grid gap-3">
                {question.options.map((option, index) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => answerQuestion(index)}
                    disabled={paused || answer !== null}
                    className={[
                      "rounded-2xl border p-4 text-right transition",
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
      {/* The shared toast inherits the page's dark-on-light text colour, which
          disappears against the stage's dark band, so the taxi's own status line
          carries its own colours. */}
      <div
        role="status"
        aria-live="polite"
        className="relative z-30 mx-4 mt-4 rounded-2xl border border-brand-gold/30 bg-[#0b1f28] px-4 py-3 text-sm leading-7 text-brand-cream"
      >
        {feedback}
      </div>
    </KidsGameStage>
  );
}

function TaxiCone() {
  return (
    <svg width="46" height="52" viewBox="0 0 46 52" role="img" aria-label="حاجز طريق">
      <ellipse cx="23" cy="48" rx="18" ry="3" fill="rgba(0,0,0,.25)" />
      <path d="M23 6c4 0 8 18 18 38 0 4-5 5-18 5S5 48 5 44C15 24 19 6 23 6z" fill="#e56b3d" stroke="#a8431f" strokeWidth="2" />
      <path d="M15 24q8-3 16 0M11 36q12-4 24 0" stroke="rgba(255,255,255,.6)" strokeWidth="5" strokeLinecap="round" fill="none" />
    </svg>
  );
}
