"use client";

import { t } from "@/lib/i18n/messages";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLanguage } from "@/components/layout/language-provider";
import { Button } from "@/components/ui/button";
import { getGameDefinition, type GameDifficulty, type GameId, type GameResultPayload } from "@/lib/games/registry";
import { enqueueGameResult, getFailedGameResultCount, getQueuedGameResultCount, retryFailedGameResults, retryQueuedGameResults, syncQueuedGameResults } from "@/lib/games/offline-queue";
import { WorldGameStage, type WorldHud } from "@/features/kids/components/games/world-game-stage";
import { getDailyMission, getMissionProgress } from "@/lib/games/game-missions";
import { getGameInstructions, type KidsGameGuide } from "@/lib/games/game-instructions";
import { trackKidsGameEvent } from "@/lib/analytics/kids-events";

function formatNumber(value: number, isEnglish: boolean) { return new Intl.NumberFormat(isEnglish ? "en-US" : "ar-SA").format(value); }
function createSubmissionId() { return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `game-${Date.now()}-${Math.random().toString(36).slice(2)}`; }

export type KidsWorldGameShellProps = { gameId: GameId; initialDifficulty?: GameDifficulty };

type GameGuidePanelProps = {
  instructions: KidsGameGuide;
  goal: string;
  isEnglish: boolean;
  sourceNotice?: string;
  onAction: () => void;
  actionLabel: string;
  skill?: string;
};

function GameGuidePanel({ instructions, goal, isEnglish, sourceNotice, onAction, actionLabel, showAction = true, bare = false, skill }: GameGuidePanelProps & { showAction?: boolean; bare?: boolean }) {
  return (
    <section aria-labelledby="game-briefing-heading" className={bare ? "w-full" : "w-full overflow-hidden rounded-2xl border border-brand-gold/25 bg-gradient-to-br from-[#102631] via-[#071b24] to-[#0b302f] p-5 shadow-2xl sm:p-6"}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 basis-full sm:basis-0 sm:flex-1">
          {!bare && (
            <p className="text-xs font-black tracking-[0.18em] text-brand-emerald">{t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.how-to-play")}</p>
          )}
          <h3 id="game-briefing-heading" className={bare ? "text-lg font-black text-brand-gold" : "mt-2 text-xl font-black text-brand-gold"}>{instructions.title}</h3>
          <p className="mt-2 max-w-3xl text-sm leading-7 text-brand-cream/75">{instructions.intro}</p>
          {sourceNotice && (
            <p role="note" className="mt-3 rounded-xl border border-white/10 bg-white/[0.04] p-3 text-xs leading-6 text-brand-cream/75">
              {sourceNotice}
            </p>
          )}
        </div>
        <span className="rounded-xl border border-brand-gold/20 bg-black/20 px-3 py-2 text-xs font-bold text-brand-gold">
          {t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.goal")}: {goal}
          {skill && (<span className="mt-1 block text-[11px] font-bold text-brand-cream/60">{isEnglish ? "Skill: " + skill : "المهارة: " + skill}</span>)}
        </span>
      </div>
      <ol className="mt-5 grid gap-3 md:grid-cols-3">
        {instructions.steps.map((step, index) => (
          <li key={step} className="flex gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand-gold/15 text-sm font-black text-brand-gold">{index + 1}</span>
            <span className="text-sm leading-6 text-brand-cream/80">{step}</span>
          </li>
        ))}
      </ol>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-brand-emerald/15 bg-brand-emerald/[0.04] p-3">
          <p className="text-xs font-black text-brand-emerald">{t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.touch-controls")}</p>
          <p className="mt-1 text-sm leading-6 text-brand-cream/70">{instructions.touchControls}</p>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/[0.025] p-3">
          <p className="text-xs font-black text-brand-cream/75">{t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.keyboard")}</p>
          <p className="mt-1 text-sm leading-6 text-brand-cream/60">{instructions.keyboardControls}</p>
        </div>
      </div>
      <p className="mt-4 rounded-xl border border-brand-gold/10 bg-brand-gold/[0.04] p-3 text-sm leading-6 text-brand-cream/70">
        <strong className="text-brand-gold">{t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.keep-in-mind")}</strong>{instructions.success}
      </p>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
        <p className="text-xs leading-6 text-brand-cream/50">{t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.there-is-no-rush-you-can-pause-whenever-yo")}</p>
        {showAction && <Button type="button" onClick={onAction} className="min-h-11">{actionLabel}</Button>}
      </div>
    </section>
  );
}

function GameGuideDisclosure({ instructions, goal, isEnglish, sourceNotice, skill }: Omit<GameGuidePanelProps, "onAction" | "actionLabel">) {
  return (
    <details className="group w-full overflow-hidden rounded-2xl border border-brand-gold/25 bg-gradient-to-br from-[#102631] via-[#071b24] to-[#0b302f] shadow-xl">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5 [&::-webkit-details-marker]:hidden">
        <span className="text-sm font-black text-brand-gold">{t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.how-to-play")}</span>
        <svg viewBox="0 0 20 20" aria-hidden="true" className="h-4 w-4 shrink-0 text-brand-cream/60 transition-transform duration-200 group-open:rotate-180">
          <path d="M5 8l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </summary>
      <div className="border-t border-white/10 px-4 pb-4 pt-3">
        <GameGuidePanel instructions={instructions} goal={goal} isEnglish={isEnglish} sourceNotice={sourceNotice} skill={skill} onAction={() => {}} actionLabel="" showAction={false} bare />
      </div>
    </details>
  );
}

export function KidsWorldGameShell({ gameId, initialDifficulty }: KidsWorldGameShellProps) {
  const { isEnglish } = useLanguage();
  const definition = getGameDefinition(gameId)!;
  const sourceNotice =
    isEnglish &&
    ["zikr-memory", "wudu-challenge", "verse-puzzle", "zikr-quiz"].includes(gameId)
      ? "Verified learning text remains in Arabic to preserve its approved wording. Instructions and controls are in English."
      : undefined;
  const difficultyLabels = isEnglish
    ? { easy: "Easy", normal: "Normal", hard: "Advanced" }
    : { easy: "سهل", normal: "متوسط", hard: "متقدم" };
  const [difficulty, setDifficulty] = useState<GameDifficulty>(initialDifficulty ?? definition.defaultDifficulty);
  const [hud, setHud] = useState<WorldHud>({ score: 0, collectibles: 0, distance: 0, combo: 0, level: 1, completed: false });
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [result, setResult] = useState<WorldHud | null>(null);
  const [message, setMessage] = useState("");
  const [queuedCount, setQueuedCount] = useState(0);
  const [failedQueueCount, setFailedQueueCount] = useState(0);
  const [restartToken, setRestartToken] = useState(0);
  const [initializing, setInitializing] = useState(true);
  const [hasStarted, setHasStarted] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const wasPausedBeforeHelpRef = useRef(false);
  const openedGameRef = useRef<GameId | null>(null);
  const completedEventSentRef = useRef(false);
  useEffect(() => {
    if (openedGameRef.current === gameId) return;
    openedGameRef.current = gameId;
    trackKidsGameEvent("game_opened", {
      gameId,
      difficulty,
      runtimeKind: definition.runtimeKind,
    });
  }, [definition.runtimeKind, difficulty, gameId]);
  const instructions = useMemo(() => getGameInstructions(gameId, isEnglish ? "en" : "ar"), [gameId, isEnglish]);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [breakReminderMinutes, setBreakReminderMinutes] = useState(0);
  const [breakReminderDismissed, setBreakReminderDismissed] = useState(false);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("zikr-parent-settings") || "{}") as { breakReminderMinutes?: number };
      if ([0, 15, 20, 30].includes(saved.breakReminderMinutes ?? -1)) setBreakReminderMinutes(saved.breakReminderMinutes ?? 0);
    } catch {
      // Safe default: reminders remain disabled unless a caregiver enables one.
    }
  }, []);
  useEffect(() => { setBreakReminderDismissed(false); }, [difficulty, restartToken]);
  const showBreakReminder = hasStarted && !result && breakReminderMinutes > 0 &&
    elapsedSeconds >= breakReminderMinutes * 60 && !breakReminderDismissed;
  const elapsedRef = useRef(0);
  const runningSinceRef = useRef<number | null>(null);
  const lastHudUpdate = useRef(0);
  const dailyMission = useMemo(() => getDailyMission(gameId), [gameId]);
  const missionProgress = useMemo(() => getMissionProgress(dailyMission, hud), [dailyMission, hud]);

  const refreshQueue = useCallback(async () => {
    const [pending, failed] = await Promise.all([getQueuedGameResultCount(), getFailedGameResultCount()]);
    setQueuedCount(pending);
    setFailedQueueCount(failed);
  }, []);
  useEffect(() => {
    void refreshQueue();
    const sync = () => { void syncQueuedGameResults().finally(refreshQueue); };
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") sync();
    };
    sync();
    window.addEventListener("online", sync);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      window.removeEventListener("online", sync);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [refreshQueue]);

  const getElapsedSeconds = useCallback(() => {
    const runningSince = runningSinceRef.current;
    const activeSeconds = runningSince === null ? 0 : (Date.now() - runningSince) / 1000;
    return Math.max(0, Math.floor(elapsedRef.current + activeSeconds));
  }, []);

  useEffect(() => {
    const stopClock = () => {
      if (runningSinceRef.current !== null) {
        elapsedRef.current += Math.max(0, (Date.now() - runningSinceRef.current) / 1000);
        runningSinceRef.current = null;
      }
      setElapsedSeconds(Math.max(0, Math.floor(elapsedRef.current)));
    };

    const startClock = () => {
      if (!hasStarted || paused || result || document.visibilityState === "hidden") {
        stopClock();
        return;
      }
      if (runningSinceRef.current === null) runningSinceRef.current = Date.now();
      setElapsedSeconds(getElapsedSeconds());
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") stopClock();
      else startClock();
    };

    startClock();
    document.addEventListener("visibilitychange", handleVisibilityChange);
    const timer = window.setInterval(() => { if (hasStarted) setElapsedSeconds(getElapsedSeconds()); }, 1000);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      stopClock();
    };
  }, [getElapsedSeconds, hasStarted, paused, result, restartToken]);


  const handleHud = useCallback((next: WorldHud) => {
    const now = Date.now();
    if (now - lastHudUpdate.current < 120) return;
    lastHudUpdate.current = now;
    const whole = (value: number) => Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
    setHud({
      ...next,
      score: whole(next.score),
      collectibles: whole(next.collectibles),
      distance: whole(next.distance),
      combo: whole(next.combo),
      level: whole(next.level),
      timeSeconds: whole(getElapsedSeconds()),
      mistakes: whole(next.mistakes ?? 0),
      accuracy: typeof next.accuracy === "number" && Number.isFinite(next.accuracy)
        ? Math.max(0, Math.min(100, next.accuracy))
        : undefined,
    });
  }, [getElapsedSeconds]);

  const submitResult = useCallback(async (next: WorldHud) => {
    const payload: Omit<GameResultPayload, "clientSubmissionId"> = {
      gameId,
      score: Math.max(0, Math.floor(next.score)),
      collectibles: Math.max(0, Math.floor(next.collectibles)),
      distance: Math.max(0, Math.floor(next.distance)),
      difficulty,
      level: Math.max(0, Math.floor(next.level)),
      combo: Math.max(0, Math.floor(next.combo)),
      completed: next.completed,
      timeSeconds: Math.max(0, Math.floor(next.timeSeconds ?? getElapsedSeconds())),
      metadata: {
        source: "kids-world",
        runtime: definition.runtimeKind,
        dailyMissionId: dailyMission.id,
        dailyMissionCompleted: getMissionProgress(dailyMission, next).completed,
        roundTimeSeconds: Math.max(0, Math.floor(next.timeSeconds ?? getElapsedSeconds())),
        mistakes: Math.max(0, Math.floor(next.mistakes ?? 0)),
        accuracy: typeof next.accuracy === "number" ? Math.max(0, Math.min(100, next.accuracy)) : undefined,
      },
    };
    const clientSubmissionId = createSubmissionId();
    if (!navigator.onLine) {
      const saved = await enqueueGameResult({ ...payload, clientSubmissionId });
      setMessage(saved
        ? (t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.your-result-was-saved-on-this-device-and-w"))
        : (t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.could-not-store-this-result-offline-reconn")));
      await refreshQueue();
      return;
    }
    try {
      const response = await fetch("/api/kids/games/score", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ ...payload, clientSubmissionId }),
      });
      if (response.ok) setMessage(t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.your-result-was-saved-successfully"));
      else if (response.status === 401) {
        const saved = await enqueueGameResult({ ...payload, clientSubmissionId });
        setMessage(saved
          ? (t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.you-can-play-without-signing-in-your-resul"))
          : (t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.could-not-store-this-result-offline-sign-i")));
        await refreshQueue();
      } else throw new Error(`HTTP ${response.status}`);
    } catch {
      const saved = await enqueueGameResult({ ...payload, clientSubmissionId });
      setMessage(saved
        ? (t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.sync-is-unavailable-right-now-so-the-resul"))
        : (t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.could-not-store-this-result-offline-reconn-2")));
      await refreshQueue();
    }
  }, [dailyMission, definition.runtimeKind, difficulty, gameId, getElapsedSeconds, isEnglish, refreshQueue]);

  const handleResult = useCallback((next: WorldHud) => {
    const completedRound = { ...next, timeSeconds: Math.max(0, Math.floor(next.timeSeconds ?? getElapsedSeconds())) };
    const durationSeconds = completedRound.timeSeconds ?? 0;
    if (next.completed && !completedEventSentRef.current) {
      completedEventSentRef.current = true;
      trackKidsGameEvent("game_completed", {
        gameId,
        difficulty,
        runtimeKind: definition.runtimeKind,
        durationSeconds,
      });
    }
    setHud(completedRound); setResult(completedRound); setPaused(false); void submitResult(completedRound);
  }, [definition.runtimeKind, difficulty, gameId, getElapsedSeconds, submitResult]);

  const restart = useCallback(() => {
    if (result) {
      trackKidsGameEvent("game_replayed", {
        gameId,
        difficulty,
        runtimeKind: definition.runtimeKind,
        durationSeconds: result.timeSeconds,
      });
    }
    completedEventSentRef.current = false;
    elapsedRef.current = 0;
    runningSinceRef.current = null;
    setElapsedSeconds(0);
    setResult(null); setMessage(""); setPaused(false); setRestartToken(value => value + 1);
  }, [definition.runtimeKind, difficulty, gameId, result]);
  // Starting the ride should put the ride on screen. The stage, the score row above it
  // and the controls below it fit inside one phone viewport, but only at the right
  // scroll offset, and the browser does not choose it: left alone, the page stayed where
  // the start button happened to be and a child watched the bottom of the taxi with no
  // score. Scrolling here, under the sticky header, is what puts the game in view.
  const scrollToStage = useCallback(() => {
    const frame = document.getElementById("kids-world-game-frame");
    if (!frame) return;
    const header = document.querySelector("header");
    const navHeight = header instanceof HTMLElement ? header.getBoundingClientRect().height : 0;
    const rect = frame.getBoundingClientRect();
    const frameTop = rect.top + window.scrollY;
    // A stage shorter than the screen sits under the header. No page measured as of
    // 13 December 2026 reaches that branch: every stage came in at 860-948 px against
    // 780 px of height under the header, so top-aligning is unproven rather than tested.
    // A stage taller than the screen is aligned by its bottom, because in every game
    // the interactive end of the stage is at the bottom (the answers, the deed cards,
    // the canvas and its arrows) and that is the end a child needs whole.
    const top = rect.height <= window.innerHeight - navHeight ? frameTop - navHeight - 8 : frameTop + rect.height - window.innerHeight + 8;
    window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
  }, []);

  const startGame = useCallback(() => {
    if (hasStarted) return;
    setHasStarted(true);
    trackKidsGameEvent("game_started", {
      gameId,
      difficulty,
      runtimeKind: definition.runtimeKind,
    });
    // Two frames, so the stage has its score row and its real height before we measure it.
    window.requestAnimationFrame(() => window.requestAnimationFrame(scrollToStage));
  }, [definition.runtimeKind, difficulty, gameId, hasStarted, scrollToStage]);

  const togglePause = useCallback(() => {
    if (result) return;
    setPaused(value => !value);
  }, [result]);

  const openHelp = useCallback(() => {
    if (result || helpOpen) return;
    wasPausedBeforeHelpRef.current = paused;
    setPaused(true);
    setHelpOpen(true);
  }, [helpOpen, paused, result]);

  const closeHelp = useCallback(() => {
    setHelpOpen(false);
    setPaused(wasPausedBeforeHelpRef.current);
  }, []);
  const toggleFullscreen = useCallback(async () => {
    const element = document.getElementById("kids-world-game-frame");
    if (!element) return;
    try { if (document.fullscreenElement) await document.exitFullscreen(); else await element.requestFullscreen(); }
    catch { setMessage(t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.this-browser-does-not-support-fullscreen-m")); }
  }, [isEnglish]);
  const handleStageReady = useCallback((ready: boolean) => {
    setInitializing(!ready);
    // The stage reaches its full height only when the game reports ready, which is
    // after the on-demand engine loads. This is the moment the scroll offset can be
    // computed against the real stage rather than an empty frame.
    if (ready) window.requestAnimationFrame(() => window.requestAnimationFrame(scrollToStage));
  }, [scrollToStage]);
  const handleStageError = useCallback((messageText: string) => {
    setInitializing(false);
    setMessage(messageText);
  }, []);

  const earnedStars = result ? (result.completed ? 3 : result.collectibles >= 2 ? 2 : result.collectibles >= 1 ? 1 : 0) : 0;

  return (
    <section className="space-y-3" dir={isEnglish ? "ltr" : "rtl"} aria-labelledby="game-heading">
      <div className="flex min-w-0 flex-col gap-2 rounded-2xl border border-brand-cream/10 bg-black/15 p-3 sm:flex-row sm:items-center sm:justify-between sm:p-4">
        <div className="min-w-0 space-y-1">
          {/* The way back sits beside the strapline rather than under the story: it is a
              control, not part of the description, and on a 390-wide phone every line above
              ابدأ اللعب is a line a child has to scroll past to play. */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <p className="text-[11px] font-black uppercase tracking-[0.2em] text-brand-emerald/80">{t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.zikr-kids")}</p>
            <Link href="/kids/games" className="text-xs text-brand-cream/60 underline underline-offset-4 hover:text-brand-gold">
              {t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.back-to-games")}
            </Link>
          </div>
          <h2 id="game-heading" className="break-words text-xl font-black leading-tight text-brand-gold sm:text-2xl">{isEnglish ? definition.titleEn : definition.titleAr}</h2>
          <p className="line-clamp-2 max-w-2xl break-words text-sm leading-6 text-brand-cream/65 sm:line-clamp-none">{isEnglish ? definition.storyEn : definition.storyAr}</p>
        </div>
        <span className="inline-flex w-fit max-w-full shrink-0 items-center rounded-full border border-brand-gold/20 bg-brand-gold/5 px-3 py-2 text-xs font-bold text-brand-gold">{isEnglish ? definition.categoryEn : definition.category}</span>
      </div>

      <div className="flex min-w-0 flex-col gap-3 rounded-xl border border-brand-cream/10 bg-black/20 p-3 sm:flex-row sm:items-center sm:justify-between">
        <div role="group" aria-label={t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.difficulty")} className="grid min-w-0 grid-cols-3 gap-2 sm:flex sm:flex-wrap">
          {definition.difficulties.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => { if (!result) { setDifficulty(item); restart(); } }}
              disabled={helpOpen}
              aria-pressed={difficulty === item}
              className={"min-h-11 min-w-0 break-words rounded-lg px-2 py-2 text-center text-xs font-bold sm:px-3 sm:text-sm " + (difficulty === item ? "bg-brand-gold text-black" : "border border-brand-cream/15 text-brand-cream/70")}
            >
              {difficultyLabels[item]}
            </button>
          ))}
        </div>
      </div>

      {!hasStarted && (
        <div className="flex min-w-0 flex-col gap-3 rounded-2xl border border-brand-gold/30 bg-brand-gold/[0.06] p-3 sm:flex-row sm:items-center sm:justify-between sm:p-4">
          <p className="min-w-0 break-words text-sm leading-6 text-brand-cream/80">
            <strong className="text-brand-gold">{t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.goal")}: </strong>
            {isEnglish ? definition.goalEn : definition.goalAr}
          </p>
          <Button type="button" onClick={startGame} className="min-h-12 w-full shrink-0 sm:w-auto">
            {t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.start-playing")}
          </Button>
        </div>
      )}

      {showBreakReminder && (
        <div role="status" aria-live="polite" className="mb-4 flex flex-col gap-3 rounded-2xl border border-brand-gold/40 bg-brand-gold/10 p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm leading-6 text-brand-cream">
            {isEnglish
              ? "You have played for about " + breakReminderMinutes + " minutes. Consider taking a short break."
              : "مرّت " + breakReminderMinutes + " دقيقة تقريبًا من اللعب. يُفضّل أخذ استراحة قصيرة الآن."}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={() => setPaused(true)}>{t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.pause-for-a-break")}</Button>
            <Button type="button" onClick={() => setBreakReminderDismissed(true)}>{t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.dismiss")}</Button>
          </div>
        </div>
      )}
      <div id="kids-world-game-frame" className="relative min-w-0 overflow-clip rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-gold">
        {!hasStarted ? null : (
          <>
            <WorldGameStage
              gameId={gameId}
              difficulty={difficulty}
              muted={muted}
              paused={paused}
              restartToken={restartToken}
              onPausedChange={setPaused}
              onResume={() => setPaused(false)}
              onRestart={restart}
              onReady={handleStageReady}
              onHud={handleHud}
              onResult={handleResult}
              onError={handleStageError}
            />
            {initializing && (
              <div className="absolute inset-0 grid place-items-center rounded-2xl bg-[#071b24]/90 text-brand-cream" role="status">
                <div className="text-center">
                  <div className="mx-auto mb-3 h-10 w-10 animate-spin rounded-full border-2 border-brand-gold/20 border-t-brand-gold" />
                  <p>{t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.preparing-your-adventure")}</p>
                </div>
              </div>
            )}
            {result && (
              <div className="absolute inset-0 grid place-items-center rounded-2xl bg-[radial-gradient(circle_at_top,rgba(199,168,107,0.18),transparent_40%),rgba(7,27,36,0.97)] p-4 sm:p-8">
                <div className="w-full max-w-md space-y-5 text-center">
                  <div className="mx-auto grid h-20 w-20 place-items-center rounded-full border border-brand-gold/50 bg-brand-gold/10 text-4xl shadow-[0_0_50px_rgba(199,168,107,0.2)]" aria-hidden="true">{result.completed ? "🏆" : "🌱"}</div>
                  <div>
                    <p className="text-3xl font-black text-brand-gold">{result.completed ? (t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.great-job")) : (t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.nice-round"))}</p>
                    <p className="mt-2 text-sm leading-7 text-brand-cream/75">{result.completed ? (isEnglish ? definition.goalEn : definition.goalAr) : (t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.every-attempt-helps-you-improve-try-again"))}</p>
                  </div>
                  <div className="flex items-center justify-center gap-1" aria-label={isEnglish ? "Round stars: " + earnedStars + " of 3" : "نجوم الجولة: " + earnedStars + " من 3"}>
                    {[1, 2, 3].map((star) => (
                      <span
                        key={star}
                        className={"text-4xl transition " + (star <= earnedStars ? "text-brand-gold drop-shadow-[0_0_10px_rgba(199,168,107,0.45)]" : "text-white/15")}
                      >
                        ★
                      </span>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {[
                      { label: t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.score"), value: result.score },
                      { label: t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.stars"), value: result.collectibles },
                      { label: t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.level"), value: result.level },
                      { label: t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.time"), value: result.timeSeconds ?? elapsedSeconds, suffix: t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.s") },
                    ].map((item) => (
                      <div key={item.label} className="rounded-2xl border border-white/10 bg-white/[0.04] p-3">
                        <span className="block text-xs text-brand-cream/55">{item.label}</span>
                        <strong className="mt-1 block text-lg text-brand-gold">{formatNumber(item.value, isEnglish)}{item.suffix ?? ""}</strong>
                      </div>
                    ))}
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Button type="button" onClick={restart}>{t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.new-round")}</Button>
                    <Link href="/kids/games" className="grid min-h-11 place-items-center rounded-md border border-brand-cream/20 px-4 text-sm font-medium text-brand-cream transition hover:border-brand-gold hover:text-brand-gold">
                      {t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.choose-another-game")}
                    </Link>
                  </div>
                </div>
              </div>
            )}
            {helpOpen && (
              <div className="absolute inset-0 z-30 grid place-items-center overflow-y-auto rounded-2xl bg-[#061820]/95 p-3 backdrop-blur-sm sm:p-5" role="dialog" aria-modal="true" aria-label={t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.game-instructions")}>
                <div className="my-auto w-full max-w-3xl">
                  <GameGuidePanel
                    instructions={instructions}
                    goal={isEnglish ? definition.goalEn : definition.goalAr}
                    isEnglish={isEnglish}
                    sourceNotice={sourceNotice}
                    onAction={closeHelp}
                    actionLabel={t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.resume-game")}
                  />
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {!hasStarted && (
        <GameGuideDisclosure
          instructions={instructions}
          goal={isEnglish ? definition.goalEn : definition.goalAr}
          isEnglish={isEnglish}
          sourceNotice={sourceNotice}
          skill={isEnglish ? definition.skillEn : definition.skillAr}
        />
      )}

      {hasStarted && (
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:justify-center sm:gap-3">
          <Button
            type="button"
            variant="outline"
            className="min-h-11 w-full min-w-0 whitespace-normal px-2 text-xs sm:w-auto sm:px-4 sm:text-sm"
            onClick={openHelp}
            disabled={initializing || Boolean(result) || helpOpen}
            aria-label={t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.open-game-instructions")}
          >
            {t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.how-to-play-2")}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="min-h-11 w-full min-w-0 whitespace-normal px-2 text-xs sm:w-auto sm:px-4 sm:text-sm"
            onClick={togglePause}
            disabled={initializing || Boolean(result)}
            aria-label={paused ? (t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.resume-game-2")) : (t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.pause-game"))}
          >
            {paused ? (t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.resume")) : (t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.pause"))}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="min-h-11 w-full min-w-0 whitespace-normal px-2 text-xs sm:w-auto sm:px-4 sm:text-sm"
            onClick={() => setMuted(value => !value)}
            aria-pressed={muted}
            aria-label={muted ? (t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.unmute-sound")) : (t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.mute-sound"))}
          >
            {muted ? (t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.unmute")) : (t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.mute"))}
          </Button>
          <Button type="button" variant="outline" className="min-h-11 w-full min-w-0 whitespace-normal px-2 text-xs sm:w-auto sm:px-4 sm:text-sm" onClick={toggleFullscreen} aria-label={t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.open-game-fullscreen")}>
            {t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.fullscreen")}
          </Button>
        </div>
      )}

      {hasStarted && (
        <details className="rounded-2xl border border-brand-gold/20 bg-brand-gold/[0.04] p-3 sm:p-4">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-gold">
            <span className="min-w-0"><span className="block text-[11px] font-black tracking-[0.15em] text-brand-gold/75">{t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.daily-mission")}</span><span className="mt-1 block break-words text-sm font-bold text-brand-cream">{isEnglish ? dailyMission.titleEn : dailyMission.titleAr}</span></span>
            <span className="shrink-0 rounded-full border border-brand-gold/25 px-3 py-1 text-xs font-bold text-brand-gold">{missionProgress.completed ? (t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.completed")) : missionProgress.percent + "%"}</span>
          </summary>
          <p className="mt-3 break-words text-sm leading-6 text-brand-cream/65">{isEnglish ? dailyMission.descriptionEn : dailyMission.descriptionAr}</p>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-black/20"><div className="h-full rounded-full bg-gradient-to-r from-brand-gold via-brand-emerald to-sky-300 transition-[width] duration-200" style={{ width: missionProgress.percent + "%" }} /></div>
          <p className="mt-2 text-sm text-brand-cream/70">{missionProgress.value.toLocaleString(isEnglish ? "en-US" : "ar-EG")} / {missionProgress.target.toLocaleString(isEnglish ? "en-US" : "ar-EG")} · {isEnglish ? dailyMission.rewardLabelEn : dailyMission.rewardLabel}</p>
        </details>
      )}

      {hasStarted && (
      <div className="grid gap-3 rounded-xl border border-brand-emerald/20 bg-brand-emerald/5 p-3 text-sm leading-relaxed text-brand-cream/75 sm:p-4 sm:grid-cols-[1fr_auto] sm:items-center" role="note">
        <p>
          <strong className="text-brand-gold">{t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.round-goal")}</strong>{" "}
          {isEnglish ? definition.goalEn : definition.goalAr}
          <br />
          {isEnglish ? definition.descriptionEn : definition.descriptionAr}{" "}
          {t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.use-touch-or-a-keyboard-and-take-a-break-w")}
        </p>
        <span className="rounded-lg border border-brand-cream/10 bg-black/15 px-3 py-2 text-xs text-brand-cream/60">
          {isEnglish ? "Skill: " + definition.skillEn : "المهارة: " + definition.skillAr}
        </span>
      </div>
      )}

      {message && <p className="text-center text-sm text-brand-emerald" role="status">{message}</p>}
      {queuedCount > 0 && (
        <div className="flex flex-wrap items-center justify-center gap-2">
          <p className="text-center text-xs text-brand-cream/60">
            {t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.results-waiting-to-sync")}
            {formatNumber(queuedCount, isEnglish)}
          </p>
          <Button type="button" size="sm" variant="outline" onClick={async () => {
            await retryQueuedGameResults();
            await syncQueuedGameResults();
            await refreshQueue();
          }}>
            {t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.sync-saved-results")}
          </Button>
        </div>
      )}
      {failedQueueCount > 0 && (
        <div className="flex flex-wrap items-center justify-center gap-2 rounded-xl border border-amber-300/20 bg-amber-300/5 p-3" role="status">
          <p className="text-xs text-brand-cream/70">
            {isEnglish ? `${failedQueueCount} result(s) need attention.` : `${formatNumber(failedQueueCount, isEnglish)} نتيجة تحتاج إلى إعادة المحاولة.`}
          </p>
          <Button type="button" size="sm" onClick={async () => { await retryFailedGameResults(); await syncQueuedGameResults(); await refreshQueue(); }}>
            {t(isEnglish ? "en" : "ar", "features.kids.components.games.game-shell.retry-failed-results")}
          </Button>
        </div>
      )}
    </section>
  );

}

export function KidsGameShell() { return <KidsWorldGameShell gameId="zikr-runner" />; }
