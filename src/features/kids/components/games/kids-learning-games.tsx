"use client";

import { t } from "@/lib/i18n/messages";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLanguage } from "@/components/layout/language-provider";
import { useManagedTimeouts } from "@/features/kids/components/games/use-managed-timeouts";
import {
  kidsCream,
  kidsEmerald,
  kidsGold,
  kidsLine,
  kidsRose,
  kidsMotion,
  kidsRadius,
  kidsSurfaceStrong,
} from "@/lib/games/kids-visual-language";
import type { GameDifficulty } from "@/lib/games/registry";
import type { GameSoundEvent } from "@/lib/games/tone-feedback";
import type { WorldHud } from "@/features/kids/components/games/world-game-stage";
import {
  GameToast,
  KidsGameHeader,
  KidsGameHud,
  KidsGameStage,
  KidsProgress,
  KidCharacter,
  StarToken,
  formatGameNumber,
  formatSeconds,
} from "@/features/kids/components/games/kids-game-kit";
import {
  getVerifiedMemoryPairs,
  getVerifiedWuduContent,
  getVerifiedKidsQuizQuestions,
} from "@/lib/games/verified-content";
import { getVersePuzzleRules, getVersePuzzleLevelSeed } from "@/lib/games/verse-puzzle";
import { isVerseOrderComplete, seededShuffle, shuffleVerseTokens, type IndexedVerseToken } from "@/lib/games/gameplay-helpers";
import { quizLevelCountFor } from "@/lib/games/quiz-progression";
import { getKidsLevelMeta } from "@/lib/games/kids-level-system";
import { levelCountFor } from "@/lib/games/level-counts";
import { getLevelPressure } from "@/lib/games/level-pressure";
import { LevelDoneCard, LevelRetryCard } from "@/features/kids/components/games/level-retry-card";
import { ScarcityMeter } from "@/features/kids/components/games/scarcity-meter";
import { accumulateGameLevel, createGameRunTotals } from "@/lib/games/run-stats";
import { KidsGameWorld } from "@/features/kids/components/games/kids-game-visuals";

export type LearningGameProps = {
  difficulty: GameDifficulty;
  restartToken: number;
  paused: boolean;
  onHud: (hud: WorldHud) => void;
  onResult: (result: WorldHud) => void;
  onSound: (event: GameSoundEvent) => void;
};

// Each game's own authored count. The shared thirty-level constant used to stand in for all
// four of them here, so every game's progress label promised levels it could not produce.
const MEMORY_LEVELS = levelCountFor("zikr-memory");
const WUDU_LEVELS = levelCountFor("wudu-challenge");
const VERSE_LEVELS = levelCountFor("verse-puzzle");
const QUIZ_LEVELS = levelCountFor("zikr-quiz");

const levelLabel = (levelIndex: number, isEnglish = false, total = 1) => isEnglish ? "Level " + (levelIndex + 1) + "/" + total : "المستوى " + formatGameNumber(levelIndex + 1, "ar") + "/" + formatGameNumber(total, "ar");

function learningHud(score: number, collectibles: number, combo: number, levelIndex: number, completed = false): WorldHud {
  return {
    score: Math.max(0, Math.floor(score)),
    collectibles: Math.max(0, Math.floor(collectibles)),
    distance: 0,
    combo: Math.max(0, Math.floor(combo)),
    level: Math.max(1, levelIndex + 1),
    completed,
  };
}

type MemoryCard = {
  id: string;
  pairId: string;
  side: "situation" | "dhikr";
  text: string;
};

const MEMORY_SITUATIONS_EN: Record<string, string> = {
  "before-sleep": "Before sleeping",
  "before-food": "Before eating",
  "after-food": "After eating",
  "after-sneeze": "After sneezing",
  "enter-home": "When entering home",
  "wake-up": "When waking up",
  "leave-home": "When leaving home",
  "enter-mosque": "When entering the mosque",
  "leave-mosque": "When leaving the mosque",
  "feel-angry": "When feeling angry",
  "rain-falls": "When it rains",
};

type MemorySceneArt = { icon: string; tone: string };

const MEMORY_SCENE_ART: Record<string, MemorySceneArt> = {
  "before-sleep": { icon: "🌙", tone: "border-violet-200/30 bg-violet-200/10 text-violet-100" },
  "before-food": { icon: "🍽️", tone: "border-amber-200/30 bg-amber-200/10 text-amber-100" },
  "after-food": { icon: "🥣", tone: "border-emerald-200/30 bg-emerald-200/10 text-emerald-100" },
  "after-sneeze": { icon: "🤧", tone: "border-sky-200/30 bg-sky-200/10 text-sky-100" },
  "enter-home": { icon: "🏡", tone: "border-rose-200/30 bg-rose-200/10 text-rose-100" },
  "wake-up": { icon: "🌞", tone: "border-yellow-200/30 bg-yellow-200/10 text-yellow-100" },
  "leave-home": { icon: "🚪", tone: "border-teal-200/30 bg-teal-200/10 text-teal-100" },
  "enter-mosque": { icon: "🕌", tone: "border-brand-gold/30 bg-brand-gold/10 text-brand-gold" },
  "leave-mosque": { icon: "🧭", tone: "border-cyan-200/30 bg-cyan-200/10 text-cyan-100" },
  "feel-angry": { icon: "💗", tone: "border-pink-200/30 bg-pink-200/10 text-pink-100" },
  "rain-falls": { icon: "🌧️", tone: "border-blue-200/30 bg-blue-200/10 text-blue-100" },
};

import { WaterVessel, getWuduTheme } from "./wudu-scene";
import { VerseLightString, getVerseTheme } from "./verse-scene";
import { QuizPath, getQuizTheme } from "./quiz-scene";
import { getMemoryTheme, memoryCardBack, memoryColumns } from "./memory-scene";

// Game brand names are proper nouns: they stay in source rather than in the catalogue.
const BRAND_TITLES = {
  memory: "ZIKR Memory",
  wudu: "Wudu Challenge",
  verse: "Verse Puzzle",
  quiz: "ZIKR Quiz",
} as const;


export function ZikrMemoryGame({ difficulty, restartToken, paused, onHud, onResult, onSound }: LearningGameProps) {
  const { isEnglish } = useLanguage();
  const isEnglishRef = useRef(isEnglish);
  useEffect(() => { isEnglishRef.current = isEnglish; }, [isEnglish]);
  const pairs = useMemo(() => getVerifiedMemoryPairs(), []);
  const [levelIndex, setLevelIndex] = useState(0);
  const { scheduleTimeout, clearPendingTimeouts } = useManagedTimeouts(difficulty + ":" + restartToken + ":" + levelIndex, paused);
  const [flipped, setFlipped] = useState<string[]>([]);
  const [matched, setMatched] = useState<string[]>([]);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [locked, setLocked] = useState(false);
  const [hintId, setHintId] = useState<string | null>(null);
  const [chancesSpent, setChancesSpent] = useState(0);
  const [levelFailed, setLevelFailed] = useState(false);
  const [feedback, setFeedback] = useState(t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-learning-games.turn-over-two-cards-and-match-each-situati"));
  const completionRef = useRef(false);
  const advancingRef = useRef(false);
  const runTotalsRef = useRef(createGameRunTotals());
  const levelResetPendingRef = useRef(false);
  useEffect(() => {
    runTotalsRef.current = createGameRunTotals();
    setLevelIndex(0);
  }, [difficulty, restartToken]);

  const meta = getKidsLevelMeta("zikr-memory", difficulty, levelIndex);
  const pressure = getLevelPressure("zikr-memory", difficulty, levelIndex);
  const chanceBudget = pressure.allowance ?? 0;
  // The board grows with the level curve, so level 30 asks for more than level 1
  // at the same difficulty, and the number of chances tightens as it grows.
  const pairTarget = Math.max(2, Math.min(pairs.length, pressure.goal ?? 3));
  const chosenPairs = useMemo(() => {
    // Two different situations can share the same dhikr text (e.g. after food / after sneezing).
    // Keep only one of them per board so identical-looking cards never need different partners.
    const seenDhikr = new Set<string>();
    return seededShuffle(pairs, String(meta.seed))
      .filter(pair => {
        const key = pair.dhikr.trim();
        if (seenDhikr.has(key)) return false;
        seenDhikr.add(key);
        return true;
      })
      .slice(0, pairTarget);
  }, [meta.seed, pairTarget, pairs]);
  const cards = useMemo<MemoryCard[]>(() => {
    const base = chosenPairs.flatMap(pair => [
      { id: pair.id + ":s", pairId: pair.id, side: "situation" as const, text: pair.situation },
      { id: pair.id + ":d", pairId: pair.id, side: "dhikr" as const, text: pair.dhikr },
    ]);
    return seededShuffle(base, "memory-layout:" + meta.seed);
  }, [chosenPairs, meta.seed]);

  // A reset belongs to a board, not to a render. This effect used to depend on
  // `meta` (a fresh object every render) and on `onHud` (an inline function from the
  // shell), so it re-ran after every state change and cleared `flipped` one frame
  // after the child turned a card: the face was visible for well under 200 ms and the
  // measured result was a game of luck. The key below is the board's identity, and the
  // reset happens only when that changes.
  const boardKey = difficulty + ":" + restartToken + ":" + levelIndex;
  const resetBoardRef = useRef<string | null>(null);
  const onHudRef = useRef(onHud);
  useEffect(() => {
    onHudRef.current = onHud;
  }, [onHud]);
  useEffect(() => {
    if (resetBoardRef.current === boardKey) return;
    resetBoardRef.current = boardKey;
    clearPendingTimeouts();
    setFlipped([]);
    setMatched([]);
    setScore(0);
    setCombo(0);
    setLocked(false);
    setHintId(null);
    setChancesSpent(0);
    setLevelFailed(false);
    setFeedback(isEnglishRef.current ? meta.subtitleEn : meta.subtitleAr);
    levelResetPendingRef.current = true;
    completionRef.current = false;
    advancingRef.current = false;
    onHudRef.current(learningHud(0, 0, 0, levelIndex));
  }, [boardKey, clearPendingTimeouts, levelIndex, meta.subtitleAr, meta.subtitleEn]);

  useEffect(() => { setFeedback(t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-learning-games.turn-over-two-cards-and-match-each-situati")); }, [isEnglish]);

  const complete = matched.length === cards.length && cards.length > 0;

  const useHint = () => {
    if (paused || locked || complete || hintId || levelFailed) return;
    const unmatched = cards.find(card => !matched.includes(card.id));
    if (!unmatched) return;
    setHintId(unmatched.pairId);
    setScore(value => Math.max(0, value - 35));
    setFeedback(t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-learning-games.hint-the-highlighted-cards-belong-to-the-s"));
    onSound("move");
    scheduleTimeout(() => setHintId(null), difficulty === "hard" ? 900 : 1300);
  };

  // A spent board comes back exactly as it was: same seed, same pairs, no score
  // from the attempt that ran out. The run totals from earlier levels are kept.
  const retryLevel = () => {
    setFlipped([]);
    setMatched([]);
    setScore(0);
    setCombo(0);
    setChancesSpent(0);
    setLocked(false);
    setHintId(null);
    setLevelFailed(false);
    setFeedback(isEnglishRef.current ? meta.subtitleEn : meta.subtitleAr);
    onSound("move");
  };

  useEffect(() => {
    if (levelResetPendingRef.current) {
      levelResetPendingRef.current = false;
      return;
    }
    if (!complete || completionRef.current || advancingRef.current) return;
    completionRef.current = true;
    const finalScore = score + 500;
    const totals = accumulateGameLevel(runTotalsRef.current, { score: finalScore, collectibles: pairTarget, combo });
    runTotalsRef.current = totals;
    if (levelIndex + 1 < MEMORY_LEVELS) {
      advancingRef.current = true;
      setFeedback(isEnglishRef.current ? "Level " + (levelIndex + 1) + "/" + MEMORY_LEVELS + " complete. A new board is ready..." : "اكتمل المستوى " + (levelIndex + 1) + ". جهّزنا لك لوحة مختلفة...");
      onSound("success");
      scheduleTimeout(() => {
        setLevelIndex(value => value + 1);
      }, 650);
    } else {
      const hud = learningHud(totals.score, totals.collectibles, totals.bestCombo, levelIndex, true);
      onHud(hud);
      onSound("success");
      setFeedback(isEnglishRef.current ? "You completed every Memory level." : "أكملت جميع مستويات ذاكرة ذِكر.");
      onResult(hud);
    }
  }, [complete, combo, levelIndex, onHud, onResult, onSound, pairTarget, scheduleTimeout, score]);

  const choose = (id: string) => {
    if (paused || locked || flipped.includes(id) || matched.includes(id) || complete || levelFailed) return;
    const next = [...flipped, id];
    setFlipped(next);
    if (next.length !== 2) {
      onSound("move");
      return;
    }
    const first = cards.find(card => card.id === next[0]);
    const second = cards.find(card => card.id === next[1]);
    if (first && second && first.pairId === second.pairId && first.side !== second.side) {
      const nextCombo = combo + 1;
      setMatched(value => [...value, first.id, second.id]);
      setFlipped([]);
      setCombo(nextCombo);
      setScore(value => value + 180 + Math.min(100, nextCombo * 25));
      onSound("collect");
      setFeedback(isEnglish ? "Great match! " + (nextCombo > 1 ? "Your streak continues." : "You found your first pair.") : "تطابق جميل! " + (nextCombo > 1 ? "السلسلة مستمرة." : "اكتشفت الزوج الأول."));
      return;
    }
    setLocked(true);
    setCombo(0);
    onSound("miss");
    const spent = chancesSpent + 1;
    setChancesSpent(spent);
    const outOfChances = spent >= chanceBudget;
    if (outOfChances) setLevelFailed(true);
    setFeedback(outOfChances
      ? (isEnglish ? "That was the last chance on this board." : "كانت هذه آخر فرصة في هذه اللوحة.")
      : t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-learning-games.try-to-remember-where-each-card-is"));
    scheduleTimeout(() => {
      setFlipped([]);
      setLocked(false);
    }, difficulty === "hard" ? 700 : 520);
  };

  useEffect(() => {
    onHud(learningHud(score, matched.length / 2, combo, levelIndex, complete && levelIndex === MEMORY_LEVELS - 1));
  }, [combo, complete, levelIndex, matched.length, onHud, score]);

  return (
    <KidsGameStage theme="night" ariaLabel={(isEnglish ? BRAND_TITLES.memory : t("ar", "features.kids.components.games.kids-learning-games.zikr-memory"))}><KidsGameWorld gameId="zikr-memory" />
      <KidsGameHeader eyebrow="ZIKR MEMORY" title={(isEnglish ? BRAND_TITLES.memory : t("ar", "features.kids.components.games.kids-learning-games.zikr-memory"))} description={isEnglish ? "Match everyday situations to verified Arabic dhikr." : meta.subtitleAr} right={<div className="hidden w-52 sm:block"><KidsProgress value={(matched.length / Math.max(1, cards.length)) * 100} label={isEnglish ? "Pairs " + matched.length / 2 + "/" + pairTarget : "الأزواج " + matched.length / 2 + "/" + pairTarget} /></div>} />
      <div className="px-4 sm:px-6">
        {isEnglish && <p role="note" className="mb-3 text-xs leading-6 text-brand-cream/55">Dhikr phrases remain in their verified Arabic wording.</p>}
        <KidsGameHud items={[
          { label: t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-learning-games.score"), value: score, tone: "gold" },
          { label: t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-learning-games.pairs"), value: formatGameNumber(matched.length / 2, isEnglish ? "en" : "ar") + "/" + formatGameNumber(pairTarget, isEnglish ? "en" : "ar"), tone: "emerald" },
          { label: isEnglish ? "Chances" : "الفرص", value: Math.max(0, chanceBudget - chancesSpent), tone: "sky" },
          { label: t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-learning-games.streak"), value: combo, tone: "violet" },
          { label: t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-learning-games.level"), value: levelIndex + 1, tone: "amber" },
        ]} />
        <div className="mt-3"><ScarcityMeter kind="chance" total={chanceBudget} remaining={Math.max(0, chanceBudget - chancesSpent)} label={isEnglish ? "Chances on this board" : "فرص هذه اللوحة"}  isEnglish={isEnglish} /></div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-brand-cream/45">{t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-learning-games.the-hint-costs-35-points-and-briefly-highl")}</p>
          <button type="button" onClick={useHint} disabled={paused || locked || complete || Boolean(hintId)} className="min-h-11 rounded-xl border border-brand-gold/30 bg-brand-gold/5 px-4 py-2 text-xs font-black text-brand-gold disabled:opacity-40">💡 {t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-learning-games.hint")}</button>
        </div>
      </div>
      {levelFailed && (
        <LevelRetryCard
          title={isEnglish ? "The board waits for you" : "اللوحة في انتظارك"}
          message={isEnglish
            ? "You used every chance on this board. Take a breath and look again: the cards have not moved."
            : "استخدمت كل الفرص في هذه اللوحة. خذ نفسًا وانظر مرة أخرى: البطاقات لم تتحرك."}
          spent={isEnglish ? "Chances used: " + Math.min(chancesSpent, chanceBudget) + " of " + chanceBudget : "الفرص المستخدمة: " + formatGameNumber(Math.min(chancesSpent, chanceBudget), isEnglish ? "en" : "ar") + " من " + formatGameNumber(chanceBudget, isEnglish ? "en" : "ar")}
          retryLabel={isEnglish ? "Try the same board again" : "أعد المحاولة على نفس اللوحة"}
          onRetry={retryLevel}
          paused={paused}
        />
      )}
      <div className={"relative mx-4 mt-4 grid gap-3 p-1 sm:mx-6 sm:gap-4 " + (memoryColumns(levelIndex, cards.length) === 4 ? "grid-cols-2 sm:grid-cols-4" : memoryColumns(levelIndex, cards.length) === 2 ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-3")}>
        {cards.map((card, index) => {
          const visible = flipped.includes(card.id) || matched.includes(card.id);
          const cardText = isEnglish && card.side === "situation"
            ? (MEMORY_SITUATIONS_EN[card.pairId] ?? card.text)
            : card.text;
          const cardAccessibleLabel = visible
            ? card.side === "situation"
              ? (isEnglish ? "Situation: " + cardText : "موقف: " + cardText)
              : (isEnglish ? "Dhikr: " + cardText : "ذكر: " + cardText)
            : hintId === card.pairId
              ? (isEnglish ? "Card " + (index + 1) + ", hint: matching pair" : "البطاقة " + formatGameNumber(index + 1, isEnglish ? "en" : "ar") + "، تلميح: ضمن الزوج")
              : (isEnglish ? "Card " + (index + 1) + ", hidden" : "البطاقة " + formatGameNumber(index + 1, isEnglish ? "en" : "ar") + "، مخفية");
          const sceneArt = MEMORY_SCENE_ART[card.pairId] ?? MEMORY_SCENE_ART["before-sleep"];
          const isMatched = matched.includes(card.id);
          const isHint = hintId === card.pairId && !visible;
          // One card shape for the whole set: a face that reads at arm's length on a
          // phone, a back that looks like a card rather than a hole in the board, and a
          // matched pair that settles into the board instead of fading out of it.
          return (
            <button
              key={card.id}
              type="button"
              aria-label={cardAccessibleLabel}
              aria-pressed={visible}
              disabled={paused || locked || levelFailed || isMatched}
              onClick={() => choose(card.id)}
              className={[
                "group relative min-h-28 min-w-0 overflow-hidden p-3 text-right sm:min-h-36 sm:p-4",
                isEnglish ? "text-left" : "text-right",
                isMatched ? "cursor-default" : "hover:-translate-y-0.5",
              ].join(" ")}
              style={{
                borderRadius: kidsRadius.card,
                border: "1px solid " + (isMatched ? "rgba(95,209,166,0.45)" : visible ? "rgba(243,201,105,0.42)" : isHint ? kidsGold : kidsLine),
                background: visible
                  ? "linear-gradient(165deg, rgba(243,201,105,0.13), rgba(7,23,31,0.86))"
                  : "linear-gradient(165deg, rgba(255,255,255,0.07), rgba(7,23,31,0.92))",
                boxShadow: visible
                  ? "inset 0 1px 0 rgba(255,255,255,0.07), 0 14px 30px rgba(0,0,0,0.35)"
                  : "inset 0 1px 0 rgba(255,255,255,0.05), 0 8px 18px rgba(0,0,0,0.28)",
                transition: `transform ${kidsMotion.reveal} ${kidsMotion.easing}, border-color ${kidsMotion.reveal} ${kidsMotion.easing}, background ${kidsMotion.reveal} ${kidsMotion.easing}`,
                opacity: isMatched ? 0.82 : 1,
              }}
            >
              {visible ? (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="rounded-full px-2 py-0.5 text-[11px] font-black"
                      style={{
                        color: card.side === "situation" ? kidsGold : kidsEmerald,
                        background: card.side === "situation" ? "rgba(243,201,105,0.14)" : "rgba(95,209,166,0.14)",
                      }}
                    >
                      {card.side === "situation"
                        ? t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-learning-games.situation")
                        : t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-learning-games.dhikr")}
                    </span>
                    {isMatched ? <span aria-hidden="true" style={{ color: kidsEmerald }}>✓</span> : <StarToken size={22} />}
                  </div>
                  <div className="mt-3 flex justify-center">
                    <div
                      aria-hidden="true"
                      className="grid h-16 w-16 place-items-center text-3xl"
                      style={{
                        borderRadius: kidsRadius.tile,
                        border: "1px solid " + (card.side === "situation" ? "rgba(255,255,255,0.12)" : "rgba(243,201,105,0.28)"),
                        background: card.side === "situation" ? "rgba(255,255,255,0.05)" : "rgba(243,201,105,0.08)",
                        color: card.side === "situation" ? kidsCream : kidsGold,
                      }}
                    >
                      {card.side === "situation" ? sceneArt.icon : "۞"}
                    </div>
                  </div>
                  <p className="mt-3 text-[13px] leading-6 sm:text-sm sm:leading-7" style={{ color: kidsCream }}>
                    {cardText}
                  </p>
                </>
              ) : (
                <div className="grid h-full min-h-24 place-items-center">
                  <div
                    aria-hidden="true"
                    className="grid h-14 w-14 place-items-center text-2xl"
                    style={{
                      borderRadius: kidsRadius.tile,
                      border: "1px solid " + (isHint ? kidsGold : "rgba(255,255,255,0.10)"),
                      background: isHint ? "rgba(243,201,105,0.12)" : "rgba(255,255,255,0.03)",
                      color: isHint ? kidsGold : "rgba(246,239,221,0.30)",
                    }}
                  >
                    ۞
                  </div>
                </div>
              )}
            </button>
          );
        })}
      </div>
      <GameToast tone={complete && levelIndex === WUDU_LEVELS - 1 ? "emerald" : "gold"}>{feedback}</GameToast>
    </KidsGameStage>
  );
}

type WuduState = { order: number[]; score: number; mistakes: number; streak: number; stepIndex: number; completed: boolean };

export function WuduChallengeGame({ difficulty, restartToken, paused, onHud, onResult, onSound }: LearningGameProps) {
  const { isEnglish } = useLanguage();
  const isEnglishRef = useRef(isEnglish);
  useEffect(() => { isEnglishRef.current = isEnglish; }, [isEnglish]);
  const content = getVerifiedWuduContent();
  const [levelIndex, setLevelIndex] = useState(0);
  const [levelFailed, setLevelFailed] = useState(false);
  const { scheduleTimeout } = useManagedTimeouts(difficulty + ":" + restartToken + ":" + levelIndex, paused);
  const [state, setState] = useState<WuduState>({ order: [], score: 0, mistakes: 0, streak: 0, stepIndex: 0, completed: false });
  const [feedback, setFeedback] = useState(t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-learning-games.choose-the-next-correct-wudu-step"));
  const completionRef = useRef(false);
  const advancingRef = useRef(false);
  const runTotalsRef = useRef(createGameRunTotals());

  useEffect(() => {
    runTotalsRef.current = createGameRunTotals();
    setLevelIndex(0);
  }, [difficulty, restartToken]);
  const meta = getKidsLevelMeta("wudu-challenge", difficulty, levelIndex);
  const pressure = getLevelPressure("wudu-challenge", difficulty, levelIndex);
  // The vessel holds a fixed number of wrong steps at each level, and the level
  // asks for more steps as it goes up. Both come from the same curve.
  const waterBudget = pressure.allowance ?? 0;
  const stepCount = Math.max(3, Math.min(content.steps.length, pressure.goal ?? 5));
  const steps = useMemo(() => content.steps.slice(0, stepCount), [content.steps, stepCount]);

  useEffect(() => {
    setState({ order: [], score: 0, mistakes: 0, streak: 0, stepIndex: 0, completed: false });
    setLevelFailed(false);
    setFeedback(isEnglishRef.current ? meta.subtitleEn : meta.subtitleAr);
    completionRef.current = false;
    advancingRef.current = false;
    onHud(learningHud(0, 0, 0, levelIndex));
  }, [difficulty, levelIndex, meta.subtitleAr, meta.subtitleEn, onHud, restartToken, stepCount]);

  useEffect(() => { setFeedback(t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-learning-games.choose-the-next-correct-wudu-step")); }, [isEnglish]);

  const options = useMemo(() => {
    const correct = steps[state.stepIndex];
    if (!correct) return [];
    const pool = steps.filter(step => step.order !== correct.order);
    // The correct step must always be among the visible options: shuffle the distractors,
    // keep only enough of them, then shuffle the correct step back in.
    const optionCount = difficulty === "easy" ? 3 : difficulty === "normal" ? 4 : 5;
    const distractors = seededShuffle(pool, "wudu-distractors:" + meta.seed + ":" + state.stepIndex).slice(0, optionCount - 1);
    return seededShuffle([correct, ...distractors], "wudu-options:" + meta.seed + ":" + state.stepIndex);
  }, [difficulty, meta.seed, state.stepIndex, steps]);

  const retryLevel = () => {
    setState({ order: [], score: 0, mistakes: 0, streak: 0, stepIndex: 0, completed: false });
    setLevelFailed(false);
    setFeedback(isEnglishRef.current ? meta.subtitleEn : meta.subtitleAr);
    onSound("move");
  };

  const choose = (order: number) => {
    if (paused || state.completed || levelFailed) return;
    const correct = steps[state.stepIndex];
    if (!correct) return;
    if (order !== correct.order) {
      const mistakes = state.mistakes + 1;
      const outOfWater = mistakes >= waterBudget;
      setState(prev => ({ ...prev, mistakes, streak: 0, score: Math.max(0, prev.score - (difficulty === "hard" ? 60 : difficulty === "normal" ? 25 : 0)) }));
      onSound("miss");
      if (outOfWater) {
        setLevelFailed(true);
        setFeedback(isEnglish ? "The vessel is empty. Refill the station and start the steps again." : "فرغ الماء. أعد ملء المحطة وابدأ الخطوات من جديد.");
        return;
      }
      setFeedback(t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-learning-games.that-is-not-the-next-step-review-the-seque"));
      return;
    }
    const nextIndex = state.stepIndex + 1;
    const nextStreak = state.streak + 1;
    const nextScore = state.score + 180 + Math.min(100, nextStreak * 20);
    onSound("collect");
    if (nextIndex >= steps.length) {
      const finalScore = nextScore + 500;
      setState(prev => ({ ...prev, order: [...prev.order, order], score: finalScore, streak: nextStreak, stepIndex: nextIndex, completed: true }));
      if (levelIndex + 1 < WUDU_LEVELS) {
        runTotalsRef.current = accumulateGameLevel(runTotalsRef.current, { score: finalScore, collectibles: steps.length, combo: nextStreak });
        advancingRef.current = true;
        setFeedback(isEnglish ? "Level " + (levelIndex + 1) + "/" + WUDU_LEVELS + " complete. A new water station is ahead..." : "اكتمل المستوى " + (levelIndex + 1) + ". محطة ماء جديدة في الطريق...");
        onSound("success");
        scheduleTimeout(() => setLevelIndex(value => value + 1), 650);
      } else {
        const totals = accumulateGameLevel(runTotalsRef.current, { score: finalScore, collectibles: steps.length, combo: nextStreak });
        runTotalsRef.current = totals;
        const hud = learningHud(totals.score, totals.collectibles, totals.bestCombo, levelIndex, true);
        onHud(hud);
        onSound("success");
        setFeedback(content.afterDhikr ? (t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-learning-games.journey-complete-the-verified-completion-d")) + content.afterDhikr : (t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-learning-games.you-completed-every-wudu-level")));
        onResult(hud);
      }
      return;
    }
    setState(prev => ({ ...prev, order: [...prev.order, order], score: nextScore, streak: nextStreak, stepIndex: nextIndex }));
    setFeedback(isEnglish ? "Correct. Now choose step " + (nextIndex + 1) + "." : "صحيح. الآن الخطوة رقم " + (nextIndex + 1) + ".");
  };

  useEffect(() => {
    onHud(learningHud(state.score, state.stepIndex, state.streak, levelIndex, state.completed && levelIndex === WUDU_LEVELS - 1));
  }, [levelIndex, onHud, state]);

  const waterLevel = Math.min(100, Math.round((state.stepIndex / Math.max(1, steps.length)) * 100));

  return (
    <KidsGameStage theme="sea" ariaLabel={(isEnglish ? BRAND_TITLES.wudu : t("ar", "features.kids.components.games.kids-learning-games.wudu-challenge"))}><KidsGameWorld gameId="wudu-challenge" />
      <KidsGameHeader eyebrow="WUDU CHALLENGE" title={(isEnglish ? BRAND_TITLES.wudu : t("ar", "features.kids.components.games.kids-learning-games.wudu-challenge"))} description={isEnglish ? "Order the verified Arabic wudu steps from the lesson." : meta.subtitleAr} right={<div className="hidden w-52 sm:block"><KidsProgress value={waterLevel} label={levelLabel(levelIndex, isEnglish, WUDU_LEVELS)} /></div>} />
      <div className="px-4 sm:px-6">
      {isEnglish && <p role="note" className="mb-3 text-xs leading-6 text-brand-cream/55">Step wording remains in the verified Arabic source.</p>}
      <KidsGameHud items={[
        { label: t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-learning-games.score"), value: state.score, tone: "gold" },
        { label: t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-learning-games.step"), value: formatGameNumber(Math.min(stepCount, state.stepIndex), isEnglish ? "en" : "ar") + "/" + formatGameNumber(stepCount, isEnglish ? "en" : "ar"), tone: "sky" },
        { label: isEnglish ? "Water left" : "الماء المتبقي", value: Math.max(0, waterBudget - state.mistakes), tone: "rose" },
        { label: t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-learning-games.streak"), value: state.streak, tone: "emerald" },
        { label: t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-learning-games.level"), value: levelIndex + 1, tone: "violet" },
      ]} /></div>
      {levelFailed && (
        <LevelRetryCard
          title={isEnglish ? "The station is dry" : "المحطة جفّت"}
          message={isEnglish
            ? "Every wrong step spilled a little water. The station is refilled now: the same steps, in the same order."
            : "كل خطوة خاطئة أسقطت قليلًا من الماء. أعدنا ملء المحطة: نفس الخطوات، ونفس الترتيب."}
          spent={isEnglish ? "Wrong steps: " + state.mistakes + " of " + waterBudget : "الخطوات الخاطئة: " + formatGameNumber(state.mistakes, isEnglish ? "en" : "ar") + " من " + formatGameNumber(waterBudget, isEnglish ? "en" : "ar")}
          retryLabel={isEnglish ? "Refill and try again" : "املأ المحطة وأعد المحاولة"}
          onRetry={retryLevel}
          paused={paused}
        />
      )}
      <div className="mt-3 px-4 sm:px-6"><ScarcityMeter kind="drop" total={waterBudget} remaining={Math.max(0, waterBudget - state.mistakes)} label={isEnglish ? "Water in the vessel" : "الماء في الإناء"}  isEnglish={isEnglish} /></div>
      <WaterVessel theme={getWuduTheme(levelIndex)} done={state.stepIndex} total={steps.length} mistakes={state.mistakes} />
      <div className="mx-4 mt-4 p-4 sm:mx-6 sm:p-5" style={{ borderRadius: kidsRadius.card, border: "1px solid " + kidsLine, background: "linear-gradient(170deg, rgba(255,255,255,0.05), rgba(7,35,44,0.85))" }}>
        {/* The sequence is the game, so it is drawn as a rail the child can read at a
            glance: what is done, what is now, what is still ahead. The old grid of
            numbered boxes showed the same information in a shape that read as a menu. */}
        <ol className="flex flex-wrap items-center gap-1.5" aria-label={isEnglish ? "The steps, in order" : "الخطوات بالترتيب"}>
          {steps.map((step, index) => {
            const doneStep = index < state.stepIndex;
            const here = index === state.stepIndex;
            return (
              <li key={step.order} className="flex min-w-0 items-center gap-1.5">
                <span
                  className="grid h-8 w-8 shrink-0 place-items-center text-xs font-black"
                  style={{
                    borderRadius: "9999px",
                    border: "1px solid " + (doneStep ? kidsEmerald : here ? kidsGold : kidsLine),
                    background: doneStep ? "rgba(95,209,166,0.16)" : here ? "rgba(243,201,105,0.16)" : "transparent",
                    color: doneStep ? kidsEmerald : here ? kidsGold : "rgba(246,239,221,0.55)",
                  }}
                  aria-current={here ? "step" : undefined}
                >
                  {doneStep ? "✓" : formatGameNumber(index + 1, isEnglish ? "en" : "ar")}
                </span>
                {index < steps.length - 1 && (
                  <span className="h-[2px] w-4 rounded-full" style={{ background: doneStep ? "rgba(95,209,166,0.5)" : "rgba(255,255,255,0.10)" }} aria-hidden="true" />
                )}
              </li>
            );
          })}
        </ol>

        <div className="mt-4 rounded-2xl p-4" style={{ border: "1px solid " + kidsLine, background: "rgba(7,23,31,0.55)" }}>
          <p className="text-[11px] font-black tracking-[0.12em]" style={{ color: kidsGold }}>
            {isEnglish ? "STEP " + Math.min(steps.length, state.stepIndex + 1) + " OF " + steps.length : "الخطوة " + formatGameNumber(Math.min(steps.length, state.stepIndex + 1), "ar") + " من " + formatGameNumber(steps.length, "ar")}
          </p>
          <p className="mt-2 text-sm leading-7" style={{ color: kidsCream }}>
            {state.stepIndex === 0
              ? (isEnglish ? "Which step comes first?" : "أي خطوة تأتي أولًا؟")
              : (isEnglish ? "Which step comes next?" : "أي خطوة تأتي بعدها؟")}
          </p>
          {state.stepIndex > 0 && steps[state.stepIndex - 1] && (
            <p className="mt-2 text-xs leading-6" style={{ color: "rgba(246,239,221,0.62)" }}>
              {isEnglish ? "Just done: " : "تم الآن: "}
              {steps[state.stepIndex - 1].text}
            </p>
          )}
        </div>

        <div className="mt-4 grid min-w-0 grid-cols-1 gap-2.5 min-[440px]:grid-cols-2 sm:gap-3 lg:grid-cols-3">
          {options.map(option => (
            <button
              key={option.order}
              type="button"
              onClick={() => choose(option.order)}
              disabled={paused || state.completed || levelFailed}
              className="min-h-16 min-w-0 p-3 text-right transition hover:-translate-y-0.5 disabled:opacity-60"
              style={{
                borderRadius: kidsRadius.tile,
                border: "1px solid rgba(243,201,105,0.28)",
                background: "linear-gradient(165deg, rgba(243,201,105,0.10), rgba(7,23,31,0.75))",
                color: kidsCream,
                transition: `transform ${kidsMotion.reveal} ${kidsMotion.easing}, border-color ${kidsMotion.reveal} ${kidsMotion.easing}`,
              }}
            >
              <span className="text-[13px] leading-6 sm:text-sm sm:leading-7">{option.text}</span>
            </button>
          ))}
        </div>
      </div>
      <GameToast tone={state.completed && levelIndex === VERSE_LEVELS - 1 ? "emerald" : "gold"}>{feedback}</GameToast>
    </KidsGameStage>
  );
}

export function VersePuzzleGame({ difficulty, restartToken, paused, onHud, onResult, onSound }: LearningGameProps) {
  const { isEnglish } = useLanguage();
  const isEnglishRef = useRef(isEnglish);
  useEffect(() => { isEnglishRef.current = isEnglish; }, [isEnglish]);
  const rules = getVersePuzzleRules(difficulty);
  const [levelIndex, setLevelIndex] = useState(0);
  const { scheduleTimeout } = useManagedTimeouts(difficulty + ":" + restartToken + ":" + levelIndex, paused);
  const [tokens, setTokens] = useState<IndexedVerseToken[]>([]);
  const [source, setSource] = useState<{ surah: number; ayah: number } | null>(null);
  const [baseWords, setBaseWords] = useState<string[]>([]);
  const [answer, setAnswer] = useState<number[]>([]);
  const [mistakes, setMistakes] = useState(0);
  const [feedback, setFeedback] = useState(t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-learning-games.loading-verified-quran-text"));
  const [loading, setLoading] = useState(true);
  const [available, setAvailable] = useState(true);
  const [hintVisible, setHintVisible] = useState(false);
  const [slackUsed, setSlackUsed] = useState(0);
  const completionRef = useRef(false);
  const runTotalsRef = useRef(createGameRunTotals());
  const levelResetPendingRef = useRef(false);

  useEffect(() => {
    setLevelIndex(0);
    runTotalsRef.current = createGameRunTotals();
  }, [difficulty, restartToken]);

  useEffect(() => {
    let active = true;
    levelResetPendingRef.current = true;
    setLoading(true);
    setAvailable(true);
    setSource(null);
    setBaseWords([]);
    setTokens([]);
    setAnswer([]);
    setMistakes(0);
    setSlackUsed(0);
    setHintVisible(false);
    setFeedback(isEnglishRef.current ? "Loading verified Quran text..." : "جاري تجهيز النص القرآني...");
    completionRef.current = false;

    fetch("/api/kids/games/verse?difficulty=" + difficulty + "&level=" + levelIndex, { credentials: "include" })
      .then(response => { if (!response.ok) throw new Error("unavailable"); return response.json() as Promise<{ surah?: number; ayah?: number; sourceText?: string; words?: string[] }>; })
      .then(data => {
        if (!active) return;
        const words = Array.isArray(data.words) ? data.words.filter(word => typeof word === "string" && word.trim()) : [];
        if (!words.length || typeof data.sourceText !== "string" || !data.sourceText.trim()) { setAvailable(false); return; }
        setSource({ surah: typeof data.surah === "number" ? data.surah : 1, ayah: typeof data.ayah === "number" ? data.ayah : 1 });
        setBaseWords(words);
        setFeedback(isEnglishRef.current ? "Choose the next word in the verse." : "اختر الكلمة التالية في ترتيب الآية.");
      })
      .catch(() => active && setAvailable(false))
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [difficulty, levelIndex, restartToken]);

  const meta = getKidsLevelMeta("verse-puzzle", difficulty, levelIndex);
  const pressure = getLevelPressure("verse-puzzle", difficulty, levelIndex);
  // Slack, not lives: the verse is allowed a few wrong words, and when they are
  // gone it returns to the first word instead of ending the level.
  const slack = Math.max(1, Math.round(pressure.allowance ?? 3));
  // The two moments the game used to pass through in silence: the verse was finished, and the
  // tries ran out. Both were correct in state and invisible on screen - the board simply
  // changed underneath the child. Each now stops the board and says what happened.
  const [verseDone, setVerseDone] = useState(false);
  const [verseFailed, setVerseFailed] = useState(false);

  useEffect(() => {
    if (!baseWords.length) return;
    setTokens(shuffleVerseTokens(baseWords, String(getVersePuzzleLevelSeed(difficulty, levelIndex)) + ":" + restartToken));
    setAnswer([]);
    setMistakes(0);
    setSlackUsed(0);
    setHintVisible(false);
    setVerseDone(false);
    setVerseFailed(false);
    setFeedback(isEnglishRef.current ? meta.subtitleEn : meta.subtitleAr);
    completionRef.current = false;
  }, [baseWords, difficulty, levelIndex, meta.subtitleAr, meta.subtitleEn, restartToken]);

  useEffect(() => { setFeedback(t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-learning-games.choose-the-next-word-in-the-verse")); }, [isEnglish]);

  const complete = tokens.length > 0 && isVerseOrderComplete(answer, tokens.length);
  const score = Math.max(0, answer.length * 220 + (complete ? 500 : 0) - mistakes * rules.mistakePenalty);

  useEffect(() => {
    const levelHud = learningHud(score, answer.length, Math.max(0, answer.length - mistakes), levelIndex, complete && levelIndex === VERSE_LEVELS - 1);
    onHud(levelHud);
    if (levelResetPendingRef.current) {
      levelResetPendingRef.current = false;
      return;
    }
    if (!complete || completionRef.current) return;
    completionRef.current = true;
    onSound("success");
    // The board stops here and the card takes over. It used to advance 650ms later, so the
    // only evidence of finishing a verse was the next verse appearing.
    setVerseDone(true);
    setFeedback(isEnglishRef.current ? "The verse is complete." : "اكتملت الآية.");
  }, [answer.length, complete, levelIndex, mistakes, onHud, onResult, onSound, rules.mistakePenalty, score]);

  const useVerseHint = () => {
    if (paused || complete || hintVisible || answer.length >= tokens.length) return;
    setHintVisible(true);
    setMistakes(value => value + 1);
    setFeedback(t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-learning-games.hint-focus-on-the-next-word-in-the-text"));
    onSound("move");
    scheduleTimeout(() => setHintVisible(false), 1400);
  };

  const choose = (tokenIndex: number) => {
    if (paused || complete || verseFailed || answer.includes(tokenIndex)) return;
    const expected = answer.length;
    if (tokenIndex !== expected) {
      const used = slackUsed + 1;
      setMistakes(value => value + 1);
      onSound("miss");
      if (used >= slack) {
        // Same consequence as before - the verse restarts, the level is not lost - but it now
        // says so on a card and stops the board, instead of resetting under the child's finger.
        setSlackUsed(slack);
        setVerseFailed(true);
        setFeedback(isEnglish
          ? "The verse starts again from its first word."
          : "تعود الآية إلى أول كلمة.");
        return;
      }
      setSlackUsed(used);
      if (rules.resetOnMistake) setAnswer([]);
      setFeedback(isEnglish
        ? (rules.resetOnMistake ? "Incorrect. " + (slack - used) + " tries left before the verse restarts." : "Not quite. Try the next word.")
        : (rules.resetOnMistake ? "إجابة غير صحيحة. بقيت " + formatGameNumber(slack - used, isEnglish ? "en" : "ar") + " محاولات قبل أن تعود الآية للبداية." : "اختيار غير صحيح. حاول الكلمة التالية."));
      return;
    }
    setAnswer(value => [...value, tokenIndex]);
    onSound("collect");
    setFeedback(t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-learning-games.correct-choice"));
  };

  if (loading) return <div className="grid min-h-[320px] place-items-center rounded-3xl border border-brand-gold/20 bg-[#071b24] text-brand-cream/70">{t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-learning-games.loading-verified-quran-text")}</div>;
  if (!available || !source || !baseWords.length) return <div className="grid min-h-[320px] place-items-center rounded-3xl border border-brand-gold/20 bg-[#071b24] p-6 text-center text-brand-cream/70">{t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-learning-games.no-verified-quran-text-is-available-for-th")}</div>;

  return (
    <KidsGameStage theme="library" ariaLabel={(isEnglish ? BRAND_TITLES.verse : t("ar", "features.kids.components.games.kids-learning-games.verse-puzzle"))}><KidsGameWorld gameId="verse-puzzle" />
      <KidsGameHeader eyebrow="VERSE PUZZLE" title={(isEnglish ? BRAND_TITLES.verse : t("ar", "features.kids.components.games.kids-learning-games.verse-puzzle"))} description={isEnglish ? "Rebuild the verified Quran text in its original Arabic wording." : meta.subtitleAr} right={<div className="hidden w-52 sm:block"><KidsProgress value={(answer.length / tokens.length) * 100} label={levelLabel(levelIndex, isEnglish, VERSE_LEVELS)} /></div>} />
      {isEnglish && <p role="note" className="mx-4 mt-3 text-xs leading-6 text-brand-cream/55 sm:mx-6">Quran text is kept in its verified original Arabic wording.</p>}
      <div className="px-4 sm:px-6"><KidsGameHud items={[
        { label: t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-learning-games.score"), value: score, tone: "gold" },
        { label: t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-learning-games.words"), value: formatGameNumber(answer.length, isEnglish ? "en" : "ar") + "/" + formatGameNumber(tokens.length, isEnglish ? "en" : "ar"), tone: "violet" },
        { label: t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-learning-games.mistakes"), value: mistakes, tone: "rose" },
        { label: isEnglish ? "Tries left" : "المحاولات المتبقية", value: Math.max(0, slack - slackUsed), tone: "emerald" },
        { label: t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-learning-games.level"), value: levelIndex + 1, tone: "amber" },
      ]} />
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-brand-cream/45">{t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-learning-games.the-hint-adds-one-mistake-but-points-towar")}</p>
        <button type="button" onClick={useVerseHint} disabled={paused || complete || hintVisible} className="min-h-11 rounded-xl border border-brand-gold/30 bg-brand-gold/5 px-4 py-2 text-xs font-black text-brand-gold disabled:opacity-40">🔎 {t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-learning-games.hint")}</button>
      </div></div>
      <div className="mt-3 px-4 sm:px-6"><ScarcityMeter kind="try" total={slack} remaining={Math.max(0, slack - slackUsed)} label={isEnglish ? "Tries before the verse restarts" : "محاولات قبل أن تعود الآية للبداية"}  isEnglish={isEnglish} /></div>
      <VerseLightString theme={getVerseTheme(levelIndex)} total={tokens.length} placed={answer.length} />
      
      <div className="mx-3 mt-3 min-w-0 rounded-[1.5rem] border border-violet-200/10 bg-black/20 p-3 sm:mx-6 sm:mt-4 sm:rounded-[2rem] sm:p-5">
        <div className="flex min-h-24 min-w-0 items-center justify-center break-words rounded-[1.5rem] border border-violet-200/15 bg-violet-200/[0.04] p-3 text-center text-base leading-8 text-brand-gold [overflow-wrap:anywhere] sm:min-h-28 sm:p-5 sm:text-xl sm:leading-[2.5]">{answer.length ? answer.map(index => tokens.find(token => token.index === index)?.text ?? "").join(" ") : <span className="text-sm text-brand-cream/30">{t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-learning-games.start-with-the-first-word")}</span>}</div>
        <div className="mt-4 grid min-w-0 grid-cols-2 gap-2 min-[420px]:grid-cols-3 sm:mt-5 sm:gap-3 lg:grid-cols-4">
          {tokens.map(token => {
            const hinted = hintVisible && token.index === answer.length;
            return <button key={token.id} type="button" onClick={() => choose(token.index)} disabled={paused || answer.includes(token.index) || complete || verseFailed || verseDone} className={"min-h-14 min-w-0 break-words rounded-xl border p-3 text-center text-sm font-semibold transition sm:min-h-16 sm:rounded-2xl sm:p-4 sm:text-base [overflow-wrap:anywhere] " + (answer.includes(token.index) ? "border-brand-emerald/20 bg-brand-emerald/5 text-brand-cream/20" : hinted ? "border-brand-gold/80 bg-brand-gold/10 text-brand-gold ring-2 ring-brand-gold/20 animate-pulse" : "border-white/10 bg-white/[0.03] text-brand-cream hover:-translate-y-0.5 hover:border-violet-200/50")}>{hinted ? "✨ " + token.text : token.text}</button>;
          })}
        </div>
      </div>
      {verseFailed && (
        <LevelRetryCard
          title={isEnglish ? "The verse starts again" : "تعود الآية إلى البداية"}
          message={isEnglish
            ? "You used all " + slack + " tries at this level. The same verse comes back in the same word order - read it once more, then start from the first word."
            : "استخدمت كل المحاولات في هذا المستوى (" + formatGameNumber(slack, "ar") + "). تعود الآية نفسها بالترتيب نفسه، اقرأها مرة أخرى ثم ابدأ من الكلمة الأولى."}
          spent={(isEnglish ? "Tries used: " : "المحاولات المستخدمة: ") + formatGameNumber(slack, isEnglish ? "en" : "ar") + " / " + formatGameNumber(slack, isEnglish ? "en" : "ar")}
          retryLabel={isEnglish ? "Start the verse again" : "أعد الآية نفسها"}
          onRetry={() => { setVerseFailed(false); setSlackUsed(0); setAnswer([]); setMistakes(0); }}
          paused={paused}
        />
      )}
      {verseDone && (
        <LevelDoneCard
          title={levelIndex + 1 < VERSE_LEVELS ? (isEnglish ? "Verse complete" : "اكتملت الآية") : (isEnglish ? "Every verse complete" : "أكملت جميع الآيات")}
          message={levelIndex + 1 < VERSE_LEVELS
            ? (isEnglish ? "You rebuilt the verse in its own order. The next verse is ready." : "أعدت بناء الآية بترتيبها الصحيح. الآية التالية جاهزة.")
            : (isEnglish ? "You rebuilt every verse in this run." : "أعدت بناء كل آية في هذه الجولة.")}
          earned={(isEnglish ? "Level score: " : "نقاط المستوى: ") + formatGameNumber(score, isEnglish ? "en" : "ar") + " · " + (isEnglish ? "Mistakes: " : "الأخطاء: ") + formatGameNumber(mistakes, isEnglish ? "en" : "ar")}
          actionLabel={levelIndex + 1 < VERSE_LEVELS ? (isEnglish ? "Next verse" : "الآية التالية") : (isEnglish ? "See the result" : "شاهد النتيجة")}
          onAction={() => {
            const levelTotals = { score, collectibles: answer.length, combo: Math.max(0, answer.length - mistakes) };
            setVerseDone(false);
            if (levelIndex + 1 < VERSE_LEVELS) {
              runTotalsRef.current = accumulateGameLevel(runTotalsRef.current, levelTotals);
              setLevelIndex(value => value + 1);
            } else {
              const totals = accumulateGameLevel(runTotalsRef.current, levelTotals);
              runTotalsRef.current = totals;
              const finalHud = learningHud(totals.score, totals.collectibles, totals.bestCombo, levelIndex, true);
              onHud(finalHud);
              onResult(finalHud);
            }
          }}
          paused={paused}
        />
      )}
      <GameToast tone={complete && levelIndex === VERSE_LEVELS - 1 ? "emerald" : "gold"}>{feedback}</GameToast>
    </KidsGameStage>
  );
}

export function ZikrQuizGame({ difficulty, restartToken, paused, onHud, onResult, onSound }: LearningGameProps) {
  const { isEnglish } = useLanguage();
  const isEnglishRef = useRef(isEnglish);
  useEffect(() => { isEnglishRef.current = isEnglish; }, [isEnglish]);
  const allQuestions = getVerifiedKidsQuizQuestions();
  const [levelIndex, setLevelIndex] = useState(0);
  const { scheduleTimeout } = useManagedTimeouts(difficulty + ":" + restartToken + ":" + levelIndex, paused);
  const [index, setIndex] = useState(0);
  const [correct, setCorrect] = useState(0);
  const [streak, setStreak] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [timedOut, setTimedOut] = useState(false);
  // The countdown carries the question it belongs to, so a new question can never
  // inherit the last one's spent clock and time itself out on the first frame.
  const [clock, setClock] = useState<{ index: number; left: number }>({ index: -1, left: 0 });
  const [seconds, setSeconds] = useState(0);
  const [feedback, setFeedback] = useState(t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-learning-games.read-the-question-and-choose-an-answer"));
  const [hiddenOptions, setHiddenOptions] = useState<number[]>([]);
  // A quiz with no way to lose is a worksheet. Three wrong answers on normal (four on easy,
  // two on hard) close the level and it comes back exactly as it was, which is the same
  // ending the memory board and the wudu station already use.
  const missBudget = difficulty === "easy" ? 4 : difficulty === "normal" ? 3 : 2;
  const [misses, setMisses] = useState(0);
  const [levelFailed, setLevelFailed] = useState(false);
  // The question clock reads the miss count from a ref: putting it in the timer's deps would
  // restart the countdown every time a miss landed.
  const missesRef = useRef(0);
  const advancingRef = useRef(false);
  const runTotalsRef = useRef(createGameRunTotals());
  const levelResetPendingRef = useRef(false);

  useEffect(() => {
    runTotalsRef.current = createGameRunTotals();
    setLevelIndex(0);
  }, [difficulty, restartToken]);
  const meta = getKidsLevelMeta("zikr-quiz", difficulty, levelIndex);
  const pressure = getLevelPressure("zikr-quiz", difficulty, levelIndex);
  const count = Math.max(4, Math.min(allQuestions.length, pressure.goal ?? 5));
  // The clock is per question, not per level, and it tightens with the level.
  const questionSeconds = Math.max(5, Math.round(pressure.allowance ?? 20));
  // A run walks the whole pool rather than re-shuffling a fresh handful each level: the
  // order is fixed for the run, and each level continues where the last one stopped, so a
  // child meets new questions until the pool is exhausted instead of meeting the same
  // handful twice. Past the end it wraps, and that wrap is what the card's count means.
  const runOrder = useMemo(
    () => seededShuffle(allQuestions, "quiz-run:" + difficulty + ":" + restartToken),
    [allQuestions, difficulty, restartToken]
  );
  const quizLevelCount = useMemo(
    () => quizLevelCountFor(difficulty, runOrder.length, QUIZ_LEVELS),
    [difficulty, runOrder.length]
  );

  const questions = useMemo(() => {
    if (runOrder.length === 0) return [];
    let offset = 0;
    for (let level = 0; level < levelIndex; level += 1) {
      const goal = getLevelPressure("zikr-quiz", difficulty, level).goal ?? 5;
      offset += Math.max(4, Math.min(runOrder.length, goal));
    }
    const start = offset % runOrder.length;
    return Array.from({ length: Math.min(count, runOrder.length) }, (_, step) => runOrder[(start + step) % runOrder.length]);
  }, [count, difficulty, levelIndex, runOrder]);

  useEffect(() => {
    setIndex(0);
    setCorrect(0);
    setStreak(0);
    setSelected(null);
    setTimedOut(false);
    setSeconds(0);
    setFeedback(isEnglishRef.current ? meta.subtitleEn : meta.subtitleAr);
    setHiddenOptions([]);
    setMisses(0);
    missesRef.current = 0;
    setLevelFailed(false);
    levelResetPendingRef.current = true;
    advancingRef.current = false;
  }, [difficulty, levelIndex, meta.subtitleAr, meta.subtitleEn, restartToken]);

  useEffect(() => { setFeedback(t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-learning-games.read-the-question-and-choose-an-answer")); }, [isEnglish]);

  // A question is resolved once it is answered or its clock reaches zero.
  const resolved = selected !== null || timedOut;

  const advanceQuestion = () => {
    scheduleTimeout(() => {
      setSelected(null);
      setTimedOut(false);
      setHiddenOptions([]);
      setIndex(value => value + 1);
    }, 600);
  };

  const remaining = clock.index === index ? clock.left : questionSeconds;

  useEffect(() => {
    setClock({ index, left: questionSeconds });
    setTimedOut(false);
  }, [index, questionSeconds]);

  useEffect(() => {
    if (paused || resolved || levelFailed || index >= questions.length) return;
    const timer = window.setInterval(() => {
      setSeconds(value => value + 1);
      setClock(current => ({
        index,
        left: Math.max(0, (current.index === index ? current.left : questionSeconds) - 1),
      }));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [index, paused, questionSeconds, questions.length, resolved]);

  // Running out of time is an answer: the streak ends, the question counts wrong,
  // and the correct choice is shown so the moment still teaches something.
  useEffect(() => {
    if (clock.index !== index || clock.left > 0) return;
    if (paused || resolved || levelFailed || index >= questions.length) return;
    setTimedOut(true);
    setStreak(0);
    onSound("miss");
    const nextMisses = missesRef.current + 1;
    missesRef.current = nextMisses;
    setMisses(nextMisses);
    if (nextMisses >= missBudget) {
      setLevelFailed(true);
      setFeedback(isEnglish
        ? "Time ran out on the last question of this level. The same questions come back."
        : "انتهى الوقت في آخر سؤال من هذا المستوى. تعود نفس الأسئلة مرة أخرى.");
      return;
    }
    setFeedback(isEnglish
      ? "Time is up. The right answer is marked: read it once, then carry on."
      : "انتهى الوقت. الإجابة الصحيحة معلّمة: اقرأها مرة واحدة ثم تابع.");
    advanceQuestion();
  }, [advanceQuestion, clock, index, isEnglish, onSound, paused, questions.length, resolved]);

  const question = questions[index];
  const complete = questions.length > 0 && index >= questions.length;
  const score = correct * 280 + streak * 60 + Math.max(0, correct * 5 - Math.floor(seconds / 20));

  useEffect(() => {
    const levelHud = learningHud(score, correct, streak, levelIndex, complete && levelIndex === quizLevelCount - 1);
    onHud(levelHud);
    if (levelResetPendingRef.current) {
      levelResetPendingRef.current = false;
      return;
    }
    if (!complete || advancingRef.current) return;
    advancingRef.current = true;
    const levelTotals = { score: levelHud.score, collectibles: levelHud.collectibles, combo: levelHud.combo };
    if (levelIndex + 1 < quizLevelCount) {
      runTotalsRef.current = accumulateGameLevel(runTotalsRef.current, levelTotals);
      onSound("success");
      setFeedback(isEnglishRef.current ? "Level " + (levelIndex + 1) + "/" + QUIZ_LEVELS + " complete. More questions are ahead..." : "أكملت المستوى " + (levelIndex + 1) + ". أسئلة مختلفة في الطريق...");
      scheduleTimeout(() => setLevelIndex(value => value + 1), 700);
    } else {
      const totals = accumulateGameLevel(runTotalsRef.current, levelTotals);
      runTotalsRef.current = totals;
      const finalHud = learningHud(totals.score, totals.collectibles, totals.bestCombo, levelIndex, true);
      onHud(finalHud);
      onSound("success");
      setFeedback(isEnglishRef.current ? "You completed every ZIKR Quiz level." : "أكملت جميع مستويات اختبار ذِكر.");
      onResult(finalHud);
    }
  }, [complete, correct, levelIndex, onHud, onResult, onSound, scheduleTimeout, score, streak]);

  const useFiftyFifty = () => {
    if (paused || resolved || !question || hiddenOptions.length > 0) return;
    const wrong = question.options
      .map((_, optionIndex) => optionIndex)
      .filter(optionIndex => optionIndex !== question.correctAnswer);
    const hideCount = Math.max(0, Math.min(2, wrong.length - 1));
    const start = wrong.length ? (meta.seed + index) % wrong.length : 0;
    const hidden = Array.from({ length: hideCount }, (_, offset) => wrong[(start + offset) % wrong.length]);
    setHiddenOptions(hidden);
    setFeedback(isEnglish ? (hideCount > 0 ? "Some incorrect answers were hidden. Two possible answers remain." : "There are not enough incorrect answers to use 50/50.") : (hideCount > 0 ? "تم حذف عدد محدود من الإجابات الخاطئة. بقيت إجابتان محتملتان." : "لا توجد إجابات خاطئة كافية لتطبيق 50/50."));
    onSound("move");
  };

  const choose = (answer: number) => {
    if (paused || resolved || levelFailed || !question) return;
    const ok = answer === question.correctAnswer;
    setSelected(answer);
    if (ok) {
      setCorrect(value => value + 1);
      setStreak(value => value + 1);
      onSound("success");
      setFeedback(t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-learning-games.correct-answer-keep-your-streak-going"));
      advanceQuestion();
      return;
    }
    setStreak(0);
    onSound("miss");
    const nextMisses = misses + 1;
    setMisses(nextMisses);
    if (nextMisses >= missBudget) {
      setLevelFailed(true);
      setFeedback(isEnglish
        ? "That was the last miss on this level. The same questions come back."
        : "كان هذا آخر خطأ في هذا المستوى. تعود نفس الأسئلة مرة أخرى.");
      return;
    }
    setFeedback(t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-learning-games.that-is-not-correct-review-the-answer-and"));
    advanceQuestion();
  };

  if (!question) {
    return (
      <KidsGameStage theme="library" ariaLabel={(isEnglish ? BRAND_TITLES.quiz : t("ar", "features.kids.components.games.kids-learning-games.zikr-quiz"))}><KidsGameWorld gameId="zikr-quiz" />
        <KidsGameHeader eyebrow="ZIKR QUIZ" title={(isEnglish ? BRAND_TITLES.quiz : t("ar", "features.kids.components.games.kids-learning-games.zikr-quiz"))} description={isEnglish ? "You have finished the current set of verified Arabic questions." : meta.subtitleAr} />
        <div className="mx-4 rounded-[2rem] border border-brand-gold/20 bg-black/20 p-8 text-center sm:mx-6">
          <KidCharacter variant="reader" state={levelIndex === QUIZ_LEVELS - 1 ? "celebrate" : "think"} size={92} />
          <h4 className="mt-3 text-3xl font-black text-brand-cream">{isEnglish ? (levelIndex === quizLevelCount - 1 ? "Journey complete" : "Level complete") : (levelIndex === quizLevelCount - 1 ? "أنهيت الرحلة" : "اكتمل المستوى")}</h4>
          <p className="mt-2 text-brand-cream/60">{isEnglish ? "Correct answers: " + correct + " of " + questions.length + "." : "أجبت بشكل صحيح عن " + correct + " من " + questions.length + "."}</p>
        </div>
        <GameToast tone={levelIndex === quizLevelCount - 1 ? "emerald" : "gold"}>{feedback}</GameToast>
      </KidsGameStage>
    );
  }

  return (
    <KidsGameStage theme="library" ariaLabel={(isEnglish ? BRAND_TITLES.quiz : t("ar", "features.kids.components.games.kids-learning-games.zikr-quiz"))}>
      <KidsGameWorld gameId="zikr-quiz" />
      <KidsGameHeader eyebrow="ZIKR QUIZ" title={(isEnglish ? BRAND_TITLES.quiz : t("ar", "features.kids.components.games.kids-learning-games.zikr-quiz"))} description={isEnglish ? "Verified Arabic questions • " + meta.subtitleEn : question.category + " • " + meta.subtitleAr} right={<div className="hidden w-52 sm:block"><KidsProgress value={(index / questions.length) * 100} label={levelLabel(levelIndex, isEnglish, QUIZ_LEVELS)} /></div>} />
      {isEnglish && <p role="note" className="mx-4 mt-3 text-xs leading-6 text-brand-cream/55 sm:mx-6">Question text and answer choices remain in their verified original Arabic wording.</p>}
      <div className="px-3 sm:px-6">
      <div className="p-3 sm:p-4" style={{ borderRadius: kidsRadius.card, border: "1px solid " + kidsLine, background: "linear-gradient(170deg, #10242e, #081820)" }}>
        {isEnglish && <p role="note" className="mb-2 text-[11px] leading-5" style={{ color: "rgba(246,239,221,0.55)" }}>Questions and answers stay in their verified Arabic. Only the game's own text follows the language setting.</p>}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs" style={{ color: "rgba(246,239,221,0.72)" }}>
          <span>{t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-learning-games.score")} <strong style={{ color: kidsGold }}>{score}</strong></span>
          <span>{t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-learning-games.correct")} <strong style={{ color: kidsEmerald }}>{correct}</strong></span>
          <span>{t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-learning-games.streak")} <strong style={{ color: kidsCream }}>{streak}</strong></span>
          <span>{t(isEnglish ? "en" : "ar", "features.kids.components.games.kids-learning-games.level")} <strong style={{ color: kidsCream }}>{levelIndex + 1}</strong></span>
          <span className="ms-auto" style={{ color: remaining <= 5 ? kidsRose : "rgba(246,239,221,0.72)" }}>
            {isEnglish ? "Time" : "الوقت"} <strong>{formatSeconds(Math.max(0, remaining))}</strong>
          </span>
        </div>
        {/* Two thin bars instead of two more cards: what the level can run out of belongs
            in the same surface as the numbers, not stacked on top of the question. */}
        <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
          <div className="h-1.5 overflow-hidden rounded-full" style={{ background: "rgba(255,255,255,0.10)" }} role="presentation">
            <div style={{ width: Math.max(0, Math.min(100, (remaining / Math.max(1, questionSeconds)) * 100)) + "%", height: "100%", background: remaining <= 5 ? kidsRose : kidsGold, transition: "width 300ms linear" }} />
          </div>
          <div className="h-1.5 overflow-hidden rounded-full" style={{ background: "rgba(255,255,255,0.10)" }} role="presentation">
            <div style={{ width: Math.max(0, Math.min(100, ((missBudget - misses) / Math.max(1, missBudget)) * 100)) + "%", height: "100%", background: kidsEmerald, transition: "width 300ms ease" }} />
          </div>
        </div>
      </div>
      </div>
      {/* The level has to be able to end. Without this a child who runs out of misses is left
          with a frozen board and a sentence at the bottom of the screen. */}
      {levelFailed && (
        <div className="mx-3 mt-3 sm:mx-6">
          <LevelRetryCard
            title={isEnglish ? "The level waits for you" : "المستوى في انتظارك"}
            message={isEnglish
              ? "You ran out of misses on this level. The same questions come back, in the same order."
              : "نفدت أخطاؤك في هذا المستوى. تعود نفس الأسئلة، بالترتيب نفسه."}
            spent={isEnglish ? "Misses used: " + Math.min(misses, missBudget) + " of " + missBudget : "الأخطاء المستخدمة: " + formatGameNumber(Math.min(misses, missBudget), "ar") + " من " + formatGameNumber(missBudget, "ar")}
            retryLabel={isEnglish ? "Try the same questions again" : "أعد الأسئلة نفسها"}
            onRetry={() => {
              setMisses(0);
              missesRef.current = 0;
              setLevelFailed(false);
              setIndex(0);
              setCorrect(0);
              setStreak(0);
              setSelected(null);
              setTimedOut(false);
              setHiddenOptions([]);
              setFeedback(isEnglishRef.current ? meta.subtitleEn : meta.subtitleAr);
              onSound("move");
            }}
            paused={paused}
          />
        </div>
      )}
      <QuizPath theme={getQuizTheme(levelIndex)} total={questions.length} index={index} streak={streak} />
      
      <div className="mx-3 mt-3 min-w-0 p-3 sm:mx-6 sm:mt-4 sm:p-5" style={{ borderRadius: kidsRadius.card, border: "1px solid " + kidsLine, background: "linear-gradient(170deg, #12262f, #091a22)" }}>
        <div className="flex items-start justify-between gap-3">
          <p className="text-[11px] font-black tracking-[0.14em]" style={{ color: kidsEmerald }}>
            {isEnglish ? "QUESTION " + (index + 1) + " OF " + questions.length : "السؤال " + formatGameNumber(index + 1, "ar") + " من " + formatGameNumber(questions.length, "ar")}
          </p>
          {/* The 50/50 sits with the question it narrows, not floating over the artwork. */}
          <button
            type="button"
            onClick={useFiftyFifty}
            disabled={paused || resolved || hiddenOptions.length > 0}
            className="min-h-11 shrink-0 px-3 text-[11px] font-black disabled:opacity-40"
            style={{ borderRadius: kidsRadius.tile, border: "1px solid rgba(243,201,105,0.35)", background: "rgba(243,201,105,0.08)", color: kidsGold }}
          >
            ✂️ {isEnglish ? "50/50" : "٥٠/٥٠"}
          </button>
        </div>
        <h4 className="mt-2 break-words text-lg font-black leading-8 [overflow-wrap:anywhere] sm:text-xl sm:leading-9" style={{ color: kidsCream }}>{question.text}</h4>
        <div className="mt-3 grid min-w-0 grid-cols-1 gap-2 min-[440px]:grid-cols-2 sm:gap-2.5">
          {question.options.map((option, optionIndex) => {
            const isCorrect = optionIndex === question.correctAnswer;
            const isSelected = optionIndex === selected;
            const hidden = hiddenOptions.includes(optionIndex);
            const showCorrect = resolved && isCorrect;
            const wrong = isSelected && !isCorrect;
            return (
              <button
                key={option + ":" + optionIndex}
                type="button"
                onClick={() => choose(optionIndex)}
                disabled={paused || resolved || hidden}
                aria-pressed={isSelected}
                className={[
                  "flex min-h-16 min-w-0 items-start gap-2.5 p-3 text-start transition [overflow-wrap:anywhere] sm:min-h-20 sm:p-4",
                  hidden ? "opacity-20" : "hover:-translate-y-0.5",
                ].join(" ")}
                style={{
                  borderRadius: kidsRadius.tile,
                  border: "1px solid " + (wrong ? "rgba(242,141,155,0.55)" : showCorrect ? "rgba(95,209,166,0.55)" : kidsLine),
                  background: wrong ? "#2a1a22" : showCorrect ? "#0f2b25" : "#0d2129",
                  color: wrong ? kidsRose : showCorrect ? kidsEmerald : kidsCream,
                  transition: `transform ${kidsMotion.reveal} ${kidsMotion.easing}, border-color ${kidsMotion.reveal} ${kidsMotion.easing}`,
                }}
              >
                {/* The letter sits with the answer, on the side the text starts, in both
                    directions: the chip and the words it labels never end up on opposite
                    edges of a wide card. */}
                <span
                  aria-hidden="true"
                  className="grid h-7 w-7 shrink-0 place-items-center text-[11px] font-black"
                  style={{ borderRadius: "0.6rem", border: "1px solid " + kidsLine, background: "rgba(255,255,255,0.05)", color: "rgba(246,239,221,0.6)" }}
                >
                  {String.fromCharCode(65 + optionIndex)}
                </span>
                <span className="text-[13px] leading-6 sm:text-sm sm:leading-7">{option}</span>
              </button>
            );
          })}
        </div>
      </div>
      <GameToast tone={selected === question.correctAnswer ? "emerald" : "gold"}>{feedback}</GameToast>
    </KidsGameStage>
  );
}
