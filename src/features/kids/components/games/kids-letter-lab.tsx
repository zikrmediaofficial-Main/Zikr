"use client";
import { LetterFlasks, getLetterTheme, letterColors } from "./letter-scene";
import { useEffect, useMemo, useState } from "react";
import { useManagedTimeouts } from "@/features/kids/components/games/use-managed-timeouts";
import { useLanguage } from "@/components/layout/language-provider";
import type { GameDifficulty } from "@/lib/games/registry";
import type { GameSoundEvent } from "@/lib/games/tone-feedback";
import type { WorldHud } from "@/features/kids/components/games/world-game-stage";
import {
  GameToast,
  KidsGameHeader,
  KidsGameHud,
  KidsGameStage,
  KidsProgress,
} from "@/features/kids/components/games/kids-game-kit";
import { getKidsLevelMeta } from "@/lib/games/kids-level-system";
import {
  getLetterLabChoices,
  getLetterLabLevel,
  LETTER_LAB_LEVEL_COUNT,
} from "@/lib/games/letter-lab-levels";
import { getLevelPressure } from "@/lib/games/level-pressure";

export type LetterLabProps = {
  difficulty: GameDifficulty;
  restartToken: number;
  paused: boolean;
  onHud: (hud: WorldHud) => void;
  onResult: (result: WorldHud) => void;
  onSound: (event: GameSoundEvent) => void;
};

const LETTERS = [
  "ا",
  "ب",
  "ت",
  "ث",
  "ج",
  "ح",
  "خ",
  "د",
  "ذ",
  "ر",
  "ز",
  "س",
  "ش",
  "ص",
  "ض",
  "ط",
  "ظ",
  "ع",
  "غ",
  "ف",
  "ق",
  "ك",
  "ل",
  "م",
  "ن",
  "ه",
  "و",
  "ي",
];
// A lesson is seven letters, and the four lessons cover the twenty-eight in the
// catalogue. A run used to be eight rounds that always began at round one, so
// twenty-two of the game's advertised stages could never be reached.
const LESSON_SIZE = 7;
const LESSON_STORAGE_KEY = "zikr.letter-lab.lesson";

function readLessonStart(): number {
  if (typeof window === "undefined") return 0;
  try {
    const stored = Number(window.localStorage.getItem(LESSON_STORAGE_KEY));
    if (!Number.isFinite(stored) || stored < 0) return 0;
    return stored < LETTER_LAB_LEVEL_COUNT ? stored : 0;
  } catch {
    return 0;
  }
}

function writeLessonStart(next: number) {
  try {
    window.localStorage.setItem(LESSON_STORAGE_KEY, String(next));
  } catch {
    // Progress is a convenience; a blocked storage API must not stop the game.
  }
}
const choiceCount: Record<GameDifficulty, number> = {
  easy: 3,
  normal: 4,
  hard: 5,
};

function seededIndex(seed: number, max: number, offset: number) {
  return Math.abs((seed + offset * 7919) % max);
}

export function KidsLetterLabGame({
  difficulty,
  restartToken,
  paused,
  onHud,
  onResult,
  onSound,
}: LetterLabProps) {
  const { isEnglish } = useLanguage();
  const [round, setRound] = useState(0);
  const { scheduleTimeout } = useManagedTimeouts(difficulty + ":" + restartToken + ":" + round, paused);
  const [score, setScore] = useState(0);
  const [mistakes, setMistakes] = useState(0);
  const [feedback, setFeedback] = useState(
    isEnglish
      ? "Choose the matching Arabic letter."
      : "اختر الحرف العربي المطابق."
  );
  const [locked, setLocked] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [revealed, setRevealed] = useState(false);
  // The letter used to sit on screen until it was answered, so the round was a
  // matching task: find the identical shape. It is shown for a moment now and
  // then hidden, which is the difference between matching and remembering.
  const [glimpse, setGlimpse] = useState<{ round: number; hidden: boolean }>({ round: -1, hidden: false });
  // The level decides which letter is being taught and which confusable letters sit
  // beside it. The seed only decides how the level looks and how fast it is; it no
  // longer decides what the child is being asked, which is what made a run a series of
  // random letters rather than a progression.
  const [lessonStart, setLessonStart] = useState(readLessonStart);
  const levelIndex = Math.min(LETTER_LAB_LEVEL_COUNT - 1, lessonStart + round);
  const level = getLetterLabLevel(levelIndex);
  const meta = getKidsLevelMeta("letter-lab", difficulty, levelIndex);
  const pressure = getLevelPressure("letter-lab", difficulty, levelIndex);
  const glimpseMs = Math.max(400, Math.round((pressure.allowance ?? 2) * 1000));
  const target = level.letter;
  const choices = useMemo(
    () =>
      getLetterLabChoices(levelIndex, choiceCount[difficulty]).sort(
        (a, b) => LETTERS.indexOf(a) - LETTERS.indexOf(b)
      ),
    [difficulty, levelIndex]
  );

  useEffect(() => {
    setLessonStart(readLessonStart());
    setRound(0);
    setScore(0);
    setMistakes(0);
    setCompleted(false);
    setLocked(false);
    setRevealed(false);
    setGlimpse({ round: 0, hidden: false });
    setFeedback(
      isEnglish
        ? "Choose the matching Arabic letter."
        : "اختر الحرف العربي المطابق."
    );
  }, [difficulty, restartToken, isEnglish]);

  useEffect(() => {
    setGlimpse({ round, hidden: false });
    setRevealed(false);
    scheduleTimeout(() => setGlimpse({ round, hidden: true }), glimpseMs);
  }, [glimpseMs, restartToken, round, scheduleTimeout]);

  const targetHidden = glimpse.round === round && glimpse.hidden;

  useEffect(() => {
    onHud({
      score,
      collectibles: round,
      distance: 0,
      combo: Math.max(0, round - mistakes),
      level: levelIndex + 1,
      completed,
      mistakes,
      accuracy: round + mistakes ? Math.round((round / (round + mistakes)) * 100) : 100,
    });
  }, [completed, levelIndex, mistakes, onHud, round, score]);

  const choose = (letter: string) => {
    if (paused || locked || completed) return;
    if (letter !== target) {
      setMistakes(value => value + 1);
      onSound("miss");
      setRevealed(true);
      scheduleTimeout(() => setRevealed(false), 900);
      setFeedback(
        isEnglish
          ? "Look closely at the target letter and try again."
          : "انظر إلى الحرف المطلوب جيدًا وحاول مرة أخرى."
      );
      return;
    }
    const nextRound = round + 1;
    const nextScore = score + Math.max(40, 120 - mistakes * 10);
    setLocked(true);
    setScore(nextScore);
    onSound("collect");
    if (nextRound >= LESSON_SIZE || levelIndex + 1 >= LETTER_LAB_LEVEL_COUNT) {
      const nextLesson =
        levelIndex + 1 < LETTER_LAB_LEVEL_COUNT ? levelIndex + 1 : 0;
      // Stored now, read on the next run. Moving the cursor while the completion
      // screen is still up would change the header underneath the child.
      writeLessonStart(nextLesson);
      setCompleted(true);
      onSound("success");
      onHud({
        score: nextScore,
        collectibles: nextRound,
        distance: 0,
        combo: Math.max(0, nextRound - mistakes),
        level: nextRound,
        completed: true,
        mistakes,
        accuracy: Math.round((nextRound / (nextRound + mistakes)) * 100),
      });
      onResult({
        score: nextScore,
        collectibles: nextRound,
        distance: 0,
        combo: Math.max(0, nextRound - mistakes),
        level: nextRound,
        completed: true,
        mistakes,
        accuracy: Math.round((nextRound / (nextRound + mistakes)) * 100),
      });
      setFeedback(
        isEnglish
          ? "You finished this lesson of seven letters."
          : "أتممت هذه المجموعة من سبعة حروف."
      );
      return;
    }
    setFeedback(
      isEnglish
        ? "Great choice! Next letter is ready."
        : "اختيار رائع! الحرف التالي جاهز."
    );
    scheduleTimeout(() => {
      setRound(nextRound);
      setLocked(false);
    }, 420);
  };

  return (
    <KidsGameStage
      theme="letters"
      titleScrim
      ariaLabel={isEnglish ? "Arabic letter lab" : "مختبر الحروف العربية"}
    >
      <KidsGameHeader
        eyebrow="LETTER LAB"
        title={isEnglish ? "Arabic Letter Lab" : "مختبر الحروف"}
        description={isEnglish ? level.objectiveEn : level.objectiveAr}
        right={
          <div className="hidden w-52 sm:block">
            <KidsProgress
              value={(round / LESSON_SIZE) * 100}
              label={
                isEnglish
                  ? `Round ${round + 1}/${LESSON_SIZE}`
                  : `الجولة ${round + 1}/${LESSON_SIZE}`
              }
            />
          </div>
        }
      />
      <div className="px-4 sm:px-6">
        <KidsGameHud
          items={[
            {
              label: isEnglish ? "Score" : "النقاط",
              value: score,
              tone: "text-brand-gold",
            },
            {
              label: isEnglish ? "Round" : "الجولة",
              value: `${round}/${LESSON_SIZE}`,
              tone: "text-brand-emerald",
            },
            {
              label: isEnglish ? "Mistakes" : "الأخطاء",
              value: mistakes,
              tone: "text-rose-100",
            },
            {
              label: isEnglish ? "Accuracy" : "الدقة",
              value: `${round + mistakes ? Math.round((round / (round + mistakes)) * 100) : 100}%`,
              tone: "text-sky-200",
            },
            {
              label: isEnglish ? "Level" : "المستوى",
              value: round + 1,
              tone: "text-violet-200",
            },
          ]}
        />
      </div>
      <div className="mx-4 mt-5 rounded-[2rem] border border-white/10 bg-black/20 p-5 text-center sm:mx-6 sm:p-8">
        <p className="text-sm font-bold text-brand-emerald">
          {isEnglish ? "Find this letter" : "اعثر على هذا الحرف"}
        </p>
        <div
          className={"mx-auto mt-4 grid h-32 w-32 place-items-center rounded-[2rem] border-4 text-7xl font-black shadow-lg transition " + (targetHidden ? "border-white/15 bg-white/[0.04] text-brand-cream/25" : "text-white")}
          style={targetHidden ? undefined : { background: letterColors(getLetterTheme(round)).tile, borderColor: letterColors(getLetterTheme(round)).ring }}
          aria-label={targetHidden ? (isEnglish ? "The letter is hidden now" : "الحرف مخفي الآن") : (isEnglish ? "Target letter " : "الحرف المطلوب ") + target}
        >
          {targetHidden ? "؟" : target}
        </div>
        <p className="mt-2 text-xs font-bold text-brand-cream/45" aria-live="polite">
          {targetHidden
            ? (isEnglish ? "Hidden. Choose it from memory." : "اختفى. اختره من ذاكرتك.")
            : (isEnglish ? "Remember it before it hides." : "احفظه قبل أن يختفي.")}
        </p>
        <LetterFlasks theme={getLetterTheme(round)} total={LESSON_SIZE} round={round} />
        <p className="mt-4 text-sm leading-7 text-brand-cream/65">
          {isEnglish
            ? "The letter appears for a moment. Watch it, then find it among the cards."
            : "يظهر الحرف لحظة، ثم يختفي. انظر إليه جيدًا ثم اعثر عليه بين البطاقات."}
        </p>
        <div className="mx-auto mt-6 grid max-w-xl gap-3 sm:grid-cols-5">
          {choices.map(letter => (
            <button
              key={letter}
              type="button"
              onClick={() => choose(letter)}
              disabled={paused || locked || completed}
              onKeyDown={event => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  choose(letter);
                }
              }}
              className={`grid min-h-20 place-items-center rounded-2xl border text-4xl font-black transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-gold ${letter === target && (locked || revealed) ? "border-brand-emerald bg-brand-emerald/20 text-brand-emerald" : "border-white/10 bg-white/[.04] text-brand-cream hover:-translate-y-1 hover:border-brand-gold/50"}`}
              aria-label={
                (isEnglish ? "Choose letter " : "اختيار الحرف ") + letter
              }
            >
              {letter}
            </button>
          ))}
        </div>
      </div>
      <GameToast tone={completed ? "emerald" : "gold"}>{feedback}</GameToast>
    </KidsGameStage>
  );
}
