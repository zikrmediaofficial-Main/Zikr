"use client";
import { LetterPlate } from "./letter-lab/letter-plate";
import { ChoiceTile, type TileState } from "./letter-lab/choice-tile";
import { LessonRibbon } from "./letter-lab/lesson-ribbon";
import { useEffect, useMemo, useState } from "react";
import { useManagedTimeouts } from "@/features/kids/components/games/use-managed-timeouts";
import { useLanguage } from "@/components/layout/language-provider";
import type { GameDifficulty } from "@/lib/games/registry";
import type { GameSoundEvent } from "@/lib/games/tone-feedback";
import type { WorldHud } from "@/features/kids/components/games/world-game-stage";
import {
  GameToast,
  KidsGameHeader,
  KidsGameStage,
  KidsProgress,
} from "@/features/kids/components/games/kids-game-kit";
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
  // A lesson closes after three misses. Without an ending, a child who guesses forever is
  // never told anything, and the level is a drill rather than a game. The ending itself is
  // the shell's result card, which every game shares; this game only has to reach it.
  const MISS_LIMIT = 3;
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
      const nextMistakes = mistakes + 1;
      setMistakes(nextMistakes);
      onSound("miss");
      setRevealed(true);
      scheduleTimeout(() => setRevealed(false), 900);
      if (nextMistakes >= MISS_LIMIT) {
        setCompleted(true);
        onSound("miss");
        onResult({
          score,
          collectibles: round,
          distance: 0,
          combo: Math.max(0, round - nextMistakes),
          level: levelIndex + 1,
          completed: false,
          mistakes: nextMistakes,
          accuracy: Math.round((round / Math.max(1, round + nextMistakes)) * 100),
        });
        return;
      }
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

  // The lesson this run belongs to, and the seven letters in it.
  const lessonIndex = Math.floor(lessonStart / LESSON_SIZE);
  const lessonCount = Math.ceil(LETTER_LAB_LEVEL_COUNT / LESSON_SIZE);
  const lessonLetters = Array.from({ length: LESSON_SIZE }, (_, i) =>
    getLetterLabLevel(Math.min(LETTER_LAB_LEVEL_COUNT - 1, lessonStart + i)).letter
  );
  const tileState = (letter: string): TileState => {
    if (letter === target && (locked || revealed)) return "correct";
    if (revealed && letter !== target) return "dimmed";
    return "idle";
  };

  return (
    <KidsGameStage
      theme="library"
      ariaLabel={isEnglish ? "Arabic letter lab" : "مختبر الحروف العربية"}
    >
      <KidsGameHeader
        eyebrow={isEnglish ? "LETTER LAB" : "مختبر الحروف"}
        title={isEnglish ? level.titleEn : level.titleAr}
        description={isEnglish ? level.objectiveEn : level.objectiveAr}
        right={
          <div className="hidden w-56 sm:block">
            <KidsProgress
              value={((round + 1) / LESSON_SIZE) * 100}
              label={
                isEnglish
                  ? "Letter " + (round + 1) + " of " + LESSON_SIZE
                  : "الحرف " + (round + 1) + " من " + LESSON_SIZE
              }
            />
          </div>
        }
      />

      <div className="mx-auto mt-4 w-full max-w-2xl px-4 sm:px-6">
        <LessonRibbon
          letters={lessonLetters}
          current={round}
          lessonIndex={lessonIndex}
          lessonCount={lessonCount}
          labels={{ lesson: isEnglish ? "Lesson" : "المجموعة", of: isEnglish ? "of" : "من" }}
        />
      </div>

      <div
        className="mx-4 mt-5 rounded-[1.75rem] border p-5 text-center sm:mx-6 sm:p-7"
        style={{ borderColor: "rgba(255,255,255,0.10)", background: "rgba(0,0,0,0.22)" }}
      >
        <p className="text-xs font-bold uppercase tracking-[0.18em]" style={{ color: "#5fd1a6" }}>
          {isEnglish ? "Find this letter" : "اعثر على هذا الحرف"}
        </p>

        <div className="mt-4">
          <LetterPlate
            letter={target}
            hidden={targetHidden}
            label={
              targetHidden
                ? isEnglish ? "The letter is hidden now" : "الحرف مخفي الآن"
                : (isEnglish ? "Target letter " : "الحرف المطلوب ") + target
            }
            hint={
              targetHidden
                ? isEnglish ? "Hidden. Choose it from memory." : "اختفى. اختره من ذاكرتك."
                : isEnglish ? "Remember it before it hides." : "احفظه قبل أن يختفي."
            }
          />
        </div>

        <p className="mx-auto mt-3 max-w-md text-xs leading-6" style={{ color: "rgba(246,239,221,0.70)" }}>
          {isEnglish ? level.cueEn : level.cueAr}
        </p>

        {/* auto-fit rather than one row of five: at 390 a five-column row gives each tile
            57px, which is below the 64px floor this game sets for a child's finger, so the
            row wraps to 3 + 2 instead of shrinking. */}
        <div
          className="mx-auto mt-6 grid max-w-xl gap-3"
          style={{ gridTemplateColumns: "repeat(auto-fit, minmax(76px, 1fr))" }}
          role="group"
          aria-label={isEnglish ? "Letter choices" : "اختيارات الحروف"}
        >
          {choices.map(letter => (
            <ChoiceTile
              key={letter}
              letter={letter}
              state={tileState(letter)}
              disabled={paused || locked || completed}
              onChoose={() => choose(letter)}
              ariaLabel={(isEnglish ? "Choose letter " : "اختيار الحرف ") + letter}
            />
          ))}
        </div>

        <p className="mt-4 text-xs" style={{ color: "rgba(246,239,221,0.70)" }}>
          {isEnglish
            ? "The letter appears for a moment. Watch it, then find it among the cards."
            : "يظهر الحرف لحظة ثم يختفي. اعثر عليه بين البطاقات."}
        </p>
      </div>

      <GameToast tone={completed ? "emerald" : "gold"}>{feedback}</GameToast>
    </KidsGameStage>
  );
}
