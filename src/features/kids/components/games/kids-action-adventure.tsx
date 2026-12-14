"use client";

import { LightGuide, MapScene, StationArt, getMapTheme } from "./map-scene";
import { JumpHazardArt, JumpPlatformArt, JumpScene, getJumpBiome } from "./jump-scene";
import { CloudPillar, Crescent, FlyScene, getFlySky } from "./fly-scene";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLanguage } from "@/components/layout/language-provider";
import { useManagedTimeouts } from "@/features/kids/components/games/use-managed-timeouts";
import type { GameDifficulty } from "@/lib/games/registry";
import { gameKeyAction } from "@/lib/games/gameplay-helpers";
import type { GameSoundEvent } from "@/lib/games/tone-feedback";
import type { WorldHud } from "@/features/kids/components/games/world-game-stage";
import { KidsGameWorld } from "@/features/kids/components/games/kids-game-visuals";
import {
  GameToast,
  KidsGameHeader,
  KidsGameHud,
  KidsGameStage,
  KidsProgress,
  KidCharacter,
  StarToken,
  formatGameNumber,
} from "@/features/kids/components/games/kids-game-kit";
import {
  getZikrJumpLevels,
  getZikrJumpRules,
} from "@/lib/games/zikr-jump";
import {
  getHilalFlyLevels,
  getHilalFlyRules,
} from "@/lib/games/hilal-fly";
import {
  getMosqueAdventureRules,
} from "@/lib/games/mosque-adventure";
import { getLevelPressure } from "@/lib/games/level-pressure";
import {
  getApprovedScenarioQuestions,
  type VerifiedQuizQuestion,
} from "@/lib/games/verified-content";
import { getKidsLevelMeta } from "@/lib/games/kids-level-system";

export type AdventureGameProps = {
  difficulty: GameDifficulty;
  restartToken: number;
  paused: boolean;
  onHud: (hud: WorldHud) => void;
  onResult: (result: WorldHud) => void;
  onSound: (event: GameSoundEvent) => void;
};

type JumpPlayer = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  grounded: boolean;
  coyote: number;
};

type JumpSnapshot = {
  levelIndex: number;
  player: JumpPlayer;
  cameraY: number;
  score: number;
  stars: number;
  combo: number;
  lives: number;
  gameOver: boolean;
  completed: boolean;
  collected: string[];
};

const JUMP_WORLD_WIDTH = 760;
const JUMP_VIEW_HEIGHT = 500;
const JUMP_PLAYER_W = 58;
const JUMP_PLAYER_H = 72;

function jumpHud(snapshot: JumpSnapshot, totalLevels: number, completed: boolean): WorldHud {
  return {
    score: snapshot.score,
    collectibles: snapshot.stars,
    distance: Math.max(0, Math.round(2080 - snapshot.player.y)),
    combo: snapshot.combo,
    level: Math.min(totalLevels, snapshot.levelIndex + 1),
    completed,
  };
}

export function ZikrJumpGame({
  difficulty,
  restartToken,
  paused,
  onHud,
  onResult,
  onSound,
}: AdventureGameProps) {
  const { isEnglish } = useLanguage();
  const isEnglishRef = useRef(isEnglish);
  useEffect(() => { isEnglishRef.current = isEnglish; }, [isEnglish]);
  const rules = useMemo(() => getZikrJumpRules(difficulty), [difficulty]);
  const levels = useMemo(() => getZikrJumpLevels(difficulty), [difficulty]);
  const renderClockRef = useRef(0);
  const createInitialJumpState = (): JumpSnapshot => ({
    levelIndex: 0,
    player: {
      x: levels[0].platforms[0].x,
      y: levels[0].platforms[0].y - JUMP_PLAYER_H / 2,
      vx: 0,
      vy: 0,
      grounded: true,
      coyote: 0,
    },
    cameraY: 0,
    score: 0,
    stars: 0,
    combo: 0,
    lives: rules.lives,
    gameOver: false,
    completed: false,
    collected: [],
  });
  const stateRef = useRef<JumpSnapshot>(createInitialJumpState());
  const inputRef = useRef({ left: false, right: false, jump: false });
  const [snapshot, setSnapshot] = useState<JumpSnapshot>(createInitialJumpState);
  const [feedback, setFeedback] = useState(isEnglish ? "Move left and right, jump, and collect stars." : "تحرك يمينًا ويسارًا، اقفز، واجمع النجوم.");
  const completeRef = useRef(false);

  const restart = () => {
    const first = levels[0].platforms[0];
    const next: JumpSnapshot = {
      levelIndex: 0,
      player: {
        x: first.x,
        y: first.y - JUMP_PLAYER_H / 2,
        vx: 0,
        vy: 0,
        grounded: true,
        coyote: 0,
      },
      cameraY: 0,
      score: 0,
      stars: 0,
      combo: 0,
      lives: rules.lives,
      gameOver: false,
      completed: false,
      collected: [],
    };
    stateRef.current = next;
    setSnapshot({ ...next, player: { ...next.player }, collected: [] });
    setFeedback(isEnglishRef.current ? "Move left and right, jump, and collect stars." : "تحرك يمينًا ويسارًا، اقفز، واجمع النجوم.");
    completeRef.current = false;
    inputRef.current = { left: false, right: false, jump: false };
    onHud(jumpHud(next, levels.length, false));
  };

  useEffect(() => {
    restart();
    // Difficulty and restart token define the complete physics configuration.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [difficulty, restartToken, rules, levels]);

  useEffect(() => {
    if (paused || snapshot.completed || snapshot.gameOver) {
      inputRef.current = { left: false, right: false, jump: false };
    }
  }, [paused, snapshot.completed, snapshot.gameOver]);

  useEffect(() => {
    const clearInputs = () => {
      inputRef.current = { left: false, right: false, jump: false };
    };
    const clearInputsOnVisibilityChange = () => {
      if (document.visibilityState === "hidden") clearInputs();
    };
    const down = (event: KeyboardEvent) => {
      if (paused || stateRef.current.completed || stateRef.current.gameOver) return;
      const action = gameKeyAction(event);
      if (action === "left") {
        inputRef.current.left = true;
        event.preventDefault();
      }
      if (action === "right") {
        inputRef.current.right = true;
        event.preventDefault();
      }
      if (action === "jump" || action === "up") {
        inputRef.current.jump = true;
        event.preventDefault();
      }
    };
    const up = (event: KeyboardEvent) => {
      const action = gameKeyAction(event);
      if (action === "left") inputRef.current.left = false;
      if (action === "right") inputRef.current.right = false;
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", clearInputs);
    document.addEventListener("visibilitychange", clearInputsOnVisibilityChange);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", clearInputs);
      document.removeEventListener("visibilitychange", clearInputsOnVisibilityChange);
    };
  }, [paused]);

  useEffect(() => {
    let frame = 0;
    let previousTime: number | null = null;

    const tick = (timestamp: number) => {
      frame = requestAnimationFrame(tick);
      const state = stateRef.current;
      if (paused || state.completed || state.gameOver) return;

      const dt = Math.min(0.032, Math.max(0.008, ((timestamp - (previousTime ?? timestamp)) / 1000)));
      previousTime = timestamp;
      const level = levels[state.levelIndex];
      const player = state.player;

      const direction = Number(inputRef.current.right) - Number(inputRef.current.left);
      player.vx += (direction * rules.horizontalSpeed - player.vx) * Math.min(1, dt * 9);
      player.x += player.vx * dt;
      player.x = Math.max(JUMP_PLAYER_W / 2 + 14, Math.min(JUMP_WORLD_WIDTH - JUMP_PLAYER_W / 2 - 14, player.x));

      if (inputRef.current.jump) {
        inputRef.current.jump = false;
        if (player.grounded || player.coyote > 0) {
          player.vy = -rules.jumpVelocity;
          player.grounded = false;
          player.coyote = 0;
          onSound("jump");
        }
      }

      const previousBottom = player.y + JUMP_PLAYER_H / 2;
      const previousY = player.y;
      player.vy += rules.gravity * dt;
      player.y += player.vy * dt;
      player.grounded = false;

      for (const platform of level.platforms) {
        const left = platform.x - platform.width / 2;
        const right = platform.x + platform.width / 2;
        const playerLeft = player.x - JUMP_PLAYER_W / 2;
        const playerRight = player.x + JUMP_PLAYER_W / 2;
        const currentBottom = player.y + JUMP_PLAYER_H / 2;
        if (
          player.vy >= 0 &&
          previousBottom <= platform.y &&
          currentBottom >= platform.y &&
          playerRight > left &&
          playerLeft < right
        ) {
          player.y = platform.y - JUMP_PLAYER_H / 2;
          player.vy = 0;
          player.grounded = true;
          player.coyote = 0.12;
          break;
        }
      }

      if (!player.grounded) player.coyote = Math.max(0, player.coyote - dt);

      if (difficulty !== "easy") {
        for (const hazard of level.hazards) {
          const platform = level.platforms[hazard.platformIndex];
          if (!platform) continue;
          const hazardX = platform.x + hazard.offset;
          if (Math.hypot(player.x - hazardX, player.y - (platform.y - 24)) < 34) {
            state.lives -= 1;
            state.combo = 0;
            state.score = Math.max(0, state.score - rules.hazardPenalty);
            player.x = level.platforms[0].x;
            player.y = level.platforms[0].y - JUMP_PLAYER_H / 2;
            player.vx = 0;
            player.vy = 0;
            onSound("miss");
            setFeedback(isEnglishRef.current ? (state.lives > 0 ? "Watch the obstacle and return to the platform safely." : "No attempts left. Take a break and try again.") : (state.lives > 0 ? "انتبه للعائق وعد للمنصة بأمان." : "انتهت المحاولات. خذ استراحة وحاول مجددًا."));
            if (state.lives <= 0) {
              state.gameOver = true;
              const finalHud = jumpHud(state, levels.length, false);
              setSnapshot({ ...state, player: { ...state.player }, collected: [...state.collected] });
              onHud(finalHud);
              if (!completeRef.current) {
                completeRef.current = true;
                onResult(finalHud);
              }
              return;
            }
          }
        }
      }

      for (let index = 0; index < level.stars.length; index += 1) {
        const star = level.stars[index];
        const id = state.levelIndex + ":" + index;
        if (state.collected.includes(id)) continue;
        if (Math.hypot(player.x - star.x, player.y - star.y) < 42) {
          state.collected.push(id);
          state.stars += 1;
          state.combo += 1;
          state.score += rules.starReward + Math.min(80, state.combo * 8);
          onSound("collect");
          setFeedback(isEnglishRef.current ? "Star collected! The next landing is closer." : "نجمة! الهبوط التالي أصبح أقرب.");
        }
      }

      const goal = level.platforms[level.goalPlatformIndex];
      if (
        goal &&
        player.grounded &&
        player.x > goal.x - goal.width / 2 &&
        player.x < goal.x + goal.width / 2 &&
        previousY > goal.y
      ) {
        if (state.levelIndex + 1 >= levels.length) {
          state.completed = true;
          state.score += rules.completionBonus;
          const finalHud = jumpHud(state, levels.length, true);
          setSnapshot({ ...state, player: { ...state.player }, collected: [...state.collected] });
          onHud(finalHud);
          if (!completeRef.current) {
            completeRef.current = true;
            onSound("success");
            setFeedback(isEnglishRef.current ? "You completed every ZIKR Jump level." : "أكملت جميع مستويات قفزة ذِكر.");
            onResult(finalHud);
          }
          return;
        }

        state.levelIndex += 1;
        state.score += rules.levelBonus;
        state.combo += 1;
        const nextStart = levels[state.levelIndex].platforms[0];
        player.x = nextStart.x;
        player.y = nextStart.y - JUMP_PLAYER_H / 2;
        player.vx = 0;
        player.vy = 0;
        state.cameraY = 0;
        onSound("success");
        setFeedback(isEnglishRef.current ? "Reached " + getKidsLevelMeta("zikr-jump", difficulty, state.levelIndex).titleEn + "." : "وصلت إلى " + levels[state.levelIndex].titleAr + ".");
      }

      state.cameraY = Math.max(0, player.y - 230);
      if (player.y > state.cameraY + JUMP_VIEW_HEIGHT + 150) {
        state.lives -= 1;
        state.combo = 0;
        player.x = level.platforms[0].x;
        player.y = level.platforms[0].y - JUMP_PLAYER_H / 2;
        player.vx = 0;
        player.vy = 0;
        onSound("miss");
        setFeedback(isEnglishRef.current ? (state.lives > 0 ? "You fell off the path. Try again calmly." : "No attempts left in this round.") : (state.lives > 0 ? "سقطت من الطريق. عد للمحاولة بهدوء." : "انتهت المحاولات في هذه الجولة."));
        if (state.lives <= 0) {
          state.gameOver = true;
          const finalHud = jumpHud(state, levels.length, false);
          setSnapshot({ ...state, player: { ...state.player }, collected: [...state.collected] });
          onHud(finalHud);
          if (!completeRef.current) {
            completeRef.current = true;
            onResult(finalHud);
          }
          return;
        }
      }

      if (timestamp - renderClockRef.current >= 50) {
        renderClockRef.current = timestamp;
        const snapshotNext = { ...state, player: { ...state.player }, collected: [...state.collected] };
        setSnapshot(snapshotNext);
        onHud(jumpHud(snapshotNext, levels.length, false));
      }
    };

    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      previousTime = null;
    };
  }, [difficulty, levels, onHud, onResult, onSound, paused, rules]);

  const level = levels[snapshot.levelIndex];
  const biome = getJumpBiome(snapshot.levelIndex);
  const levelMeta = getKidsLevelMeta("zikr-jump", difficulty, snapshot.levelIndex);
  const percent = level ? Math.min(100, Math.round((1 - (snapshot.player.y - (level.platforms[level.goalPlatformIndex]?.y ?? 0)) / 1700) * 100)) : 0;

  return (
    <KidsGameStage theme={level.theme === "garden" ? "garden" : level.theme === "courtyard" ? "mosque" : level.theme === "dawn" ? "dawn" : "night"} ariaLabel={isEnglish ? "ZIKR Jump" : "قفزة ذِكر"}><KidsGameWorld gameId="zikr-jump" />
      <KidsGameHeader
        eyebrow="ZIKR JUMP"
        title={isEnglish ? "ZIKR Jump" : "قفزة ذِكر"}
        description={isEnglish ? levelMeta.subtitleEn : level.subtitleAr}
        right={<div className="hidden w-52 sm:block"><KidsProgress value={percent} label={isEnglish ? "Jump height" : "ارتفاع المرحلة"} /></div>}
      />
      <div className="px-4 sm:px-6">
        <KidsGameHud
          items={[
            { label: isEnglish ? "Stage" : "المرحلة", value: formatGameNumber(snapshot.levelIndex + 1, isEnglish ? "en" : "ar") + "/" + formatGameNumber(levels.length, isEnglish ? "en" : "ar"), tone: "text-violet-200" },
            { label: isEnglish ? "Score" : "النقاط", value: snapshot.score, tone: "text-brand-gold" },
            { label: isEnglish ? "Stars" : "النجوم", value: snapshot.stars, tone: "text-brand-emerald" },
            { label: isEnglish ? "Streak" : "السلسلة", value: snapshot.combo, tone: "text-brand-cream" },
            { label: isEnglish ? "Lives" : "المحاولات", value: snapshot.lives, tone: "text-sky-200" },
          ]}
        />
      </div>

      <div className="relative mx-4 mt-4 h-[500px] touch-none overflow-hidden rounded-[2rem] border border-white/10 sm:mx-6">
        <JumpScene biome={biome} cameraY={snapshot.cameraY} />

        {level.platforms.map((platform, index) => {
          const y = platform.y - snapshot.cameraY;
          if (y < -60 || y > JUMP_VIEW_HEIGHT + 60) return null;
          const goal = index === level.goalPlatformIndex;
          return (
            <div
              key={index}
              className="absolute -translate-x-1/2 -translate-y-1/2"
              style={{
                left: (platform.x / JUMP_WORLD_WIDTH) * 100 + "%",
                top: y,
                width: (platform.width / JUMP_WORLD_WIDTH) * 100 + "%",
                height: 20,
              }}
            >
              <JumpPlatformArt biome={biome} goal={goal} widthPct={(platform.width / JUMP_WORLD_WIDTH) * 100} />
              {goal && <span className="absolute -top-8 left-1/2 -translate-x-1/2 text-brand-gold">✦</span>}
            </div>
          );
        })}

        {level.stars.map((star, index) => {
          const id = snapshot.levelIndex + ":" + index;
          if (snapshot.collected.includes(id)) return null;
          const y = star.y - snapshot.cameraY;
          if (y < -40 || y > JUMP_VIEW_HEIGHT + 40) return null;
          return (
            <div key={id} className="absolute" style={{ left: (star.x / JUMP_WORLD_WIDTH) * 100 + "%", top: y, transform: "translate(-50%,-50%)" }}>
              <StarToken size={36} pulse />
            </div>
          );
        })}

        {difficulty !== "easy" &&
          level.hazards.map((hazard, index) => {
            const platform = level.platforms[hazard.platformIndex];
            if (!platform) return null;
            const y = platform.y - snapshot.cameraY - 24;
            if (y < -40 || y > JUMP_VIEW_HEIGHT + 40) return null;
            return (
              <div
                key={"hazard-" + index}
                className="absolute"
                style={{
                  left: ((platform.x + hazard.offset) / JUMP_WORLD_WIDTH) * 100 + "%",
                  top: y,
                  transform: "translate(-50%,-50%)",
                }}
              >
                <JumpHazardArt />
              </div>
            );
          })}

        <div
          className="absolute z-20"
          style={{
            left: (snapshot.player.x / JUMP_WORLD_WIDTH) * 100 + "%",
            top: snapshot.player.y - snapshot.cameraY,
            transform: "translate(-50%,-50%)",
          }}
        >
          <KidCharacter state={snapshot.gameOver ? "hit" : snapshot.completed ? "celebrate" : snapshot.player.vy < -40 ? "jump" : "run"} variant="runner" size={70} />
        </div>

        <div className="absolute bottom-0 inset-x-0 z-40 grid grid-cols-3 gap-2 border-t border-white/10 bg-black/25 p-3 backdrop-blur-md sm:gap-3 sm:p-4">
          <button type="button" onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); inputRef.current.left = true; }} onPointerUp={() => (inputRef.current.left = false)} onPointerCancel={() => (inputRef.current.left = false)} onLostPointerCapture={() => (inputRef.current.left = false)} disabled={paused || snapshot.completed || snapshot.gameOver} aria-label={isEnglish ? "Move left" : "تحرك لليسار"} className="min-h-14 touch-none select-none rounded-2xl border border-white/10 bg-black/20 text-2xl text-brand-cream disabled:opacity-40">←</button>
          <button type="button" onPointerDown={() => { if (!paused && !snapshot.completed && !snapshot.gameOver) inputRef.current.jump = true; }} disabled={paused || snapshot.completed || snapshot.gameOver} aria-label={isEnglish ? "Jump" : "قفز"} className="min-h-14 touch-manipulation select-none rounded-2xl border-2 border-brand-gold/40 bg-brand-gold/10 text-sm font-black text-brand-gold disabled:opacity-40">{isEnglish ? "Jump" : "قفز"}</button>
          <button type="button" onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); inputRef.current.right = true; }} onPointerUp={() => (inputRef.current.right = false)} onPointerCancel={() => (inputRef.current.right = false)} onLostPointerCapture={() => (inputRef.current.right = false)} disabled={paused || snapshot.completed || snapshot.gameOver} aria-label={isEnglish ? "Move right" : "تحرك لليمين"} className="min-h-14 touch-none select-none rounded-2xl border border-white/10 bg-black/20 text-2xl text-brand-cream disabled:opacity-40">→</button>
        </div>
      </div>
      <GameToast tone={snapshot.gameOver ? "rose" : snapshot.completed ? "emerald" : "gold"}>{feedback}</GameToast>
    </KidsGameStage>
  );
}

type FlyObject =
  | { id: number; kind: "obstacle"; x: number; gapY: number; gap: number; style: "cloud" | "gate" | "lantern" | "arch" | "crystal" | "gold" }
  | { id: number; kind: "star"; x: number; y: number };

type FlyState = {
  y: number;
  vy: number;
  distance: number;
  score: number;
  stars: number;
  combo: number;
  lives: number;
  objects: FlyObject[];
  nextObstacle: number;
  nextStar: number;
  levelIndex: number;
  completed: boolean;
  gameOver: boolean;
  invulnerableUntil: number;
  seed: number;
};

const FLY_PILLAR_TONE: Record<string, string> = { cloud: "#cfe0ff", gate: "#b9d4f0", lantern: "#f4d7a0", arch: "#e6c9d8", crystal: "#b8e4ee", gold: "#f2dc9a" };
const FLY_WIDTH = 760;
const FLY_HEIGHT = 500;
const FLY_X = 150;

function flyHud(state: FlyState, levels: number): WorldHud {
  return {
    score: Math.max(0, Math.floor(state.score)),
    collectibles: state.stars,
    distance: Math.floor(state.distance),
    combo: state.combo,
    level: Math.min(levels, state.levelIndex + 1),
    completed: state.completed,
  };
}

function flyObstacleHit(y: number, object: Extract<FlyObject, { kind: "obstacle" }>) {
  if (Math.abs(object.x - FLY_X) > 62) return false;
  const top = object.gapY - object.gap / 2;
  const bottom = object.gapY + object.gap / 2;
  return y < top + 22 || y > bottom - 22;
}

export function HilalFlyGame({
  difficulty,
  restartToken,
  paused,
  onHud,
  onResult,
  onSound,
}: AdventureGameProps) {
  const { isEnglish } = useLanguage();
  const isEnglishRef = useRef(isEnglish);
  useEffect(() => { isEnglishRef.current = isEnglish; }, [isEnglish]);
  const rules = useMemo(() => getHilalFlyRules(difficulty), [difficulty]);
  const levels = useMemo(() => getHilalFlyLevels(difficulty), [difficulty]);
  const renderClockRef = useRef(0);
  const create = (): FlyState => ({
    y: FLY_HEIGHT / 2,
    vy: 0,
    distance: 0,
    score: 0,
    stars: 0,
    combo: 0,
    lives: rules.lives,
    objects: [],
    nextObstacle: 320,
    nextStar: 190,
    levelIndex: 0,
    completed: false,
    gameOver: false,
    invulnerableUntil: 0,
    seed: levels[0].id.length * 97 + 12,
  });
  const stateRef = useRef<FlyState>(create());
  const [state, setState] = useState<FlyState>(() => create());
  const { scheduleTimeout } = useManagedTimeouts(difficulty + ":" + restartToken + ":" + state.levelIndex, paused);
  const inputRef = useRef({ up: false, down: false });
  const completionRef = useRef(false);
  const [feedback, setFeedback] = useState(isEnglish ? "Guide the crescent up and down through the sky." : "حرّك الهلال لأعلى ولأسفل في السماء.");
  const [swipe, setSwipe] = useState<{ x: number; y: number } | null>(null);

  const reset = () => {
    const next = create();
    stateRef.current = next;
    setState(next);
    inputRef.current = { up: false, down: false };
    completionRef.current = false;
    setFeedback(isEnglishRef.current ? "Guide the crescent up and down through the sky." : "حرّك الهلال لأعلى ولأسفل في السماء.");
    onHud(flyHud(next, levels.length));
  };

  useEffect(() => {
    reset();
    // Difficulty drives every flight parameter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [difficulty, restartToken, rules, levels]);

  useEffect(() => {
    if (paused || state.completed || state.gameOver) {
      inputRef.current = { up: false, down: false };
    }
  }, [paused, state.completed, state.gameOver]);

  useEffect(() => {
    const clearInputs = () => {
      inputRef.current = { up: false, down: false };
    };
    const clearInputsOnVisibilityChange = () => {
      if (document.visibilityState === "hidden") clearInputs();
    };
    const keyDown = (event: KeyboardEvent) => {
      if (paused || stateRef.current.completed || stateRef.current.gameOver) return;
      const action = gameKeyAction(event);
      if (action === "up") {
        inputRef.current.up = true;
        event.preventDefault();
      }
      if (action === "down") {
        inputRef.current.down = true;
        event.preventDefault();
      }
    };
    const keyUp = (event: KeyboardEvent) => {
      const action = gameKeyAction(event);
      if (action === "up") inputRef.current.up = false;
      if (action === "down") inputRef.current.down = false;
    };
    window.addEventListener("keydown", keyDown);
    window.addEventListener("keyup", keyUp);
    window.addEventListener("blur", clearInputs);
    document.addEventListener("visibilitychange", clearInputsOnVisibilityChange);
    return () => {
      window.removeEventListener("keydown", keyDown);
      window.removeEventListener("keyup", keyUp);
      window.removeEventListener("blur", clearInputs);
      document.removeEventListener("visibilitychange", clearInputsOnVisibilityChange);
    };
  }, [paused]);

  useEffect(() => {
    let frame = 0;
    let previous: number | null = null;
    const tick = (time: number) => {
      frame = requestAnimationFrame(tick);
      const state = stateRef.current;
      if (paused || state.completed || state.gameOver) return;
      const dt = Math.min(0.032, Math.max(0.008, (time - (previous ?? time)) / 1000));
      previous = time;

      const direction = Number(inputRef.current.down) - Number(inputRef.current.up);
      const target = direction * rules.maxVerticalSpeed * 0.62;
      state.vy += (target - state.vy) * Math.min(1, dt * 5);
      state.vy += rules.gravity * dt * 0.34;
      state.vy = Math.max(-rules.maxVerticalSpeed, Math.min(rules.maxVerticalSpeed, state.vy));
      state.y += state.vy * dt;
      state.y = Math.max(48, Math.min(FLY_HEIGHT - 92, state.y));

      const stageDistance = rules.goalDistance / levels.length;
      const nextLevel = Math.min(levels.length - 1, Math.floor(state.distance / Math.max(1, stageDistance)));
      const levelMeta = getKidsLevelMeta("hilal-fly", difficulty, nextLevel);
      const level = levels[nextLevel];
      const stageSpeed = rules.speed * (0.9 + levelMeta.pace * 0.06);
      state.distance = Math.min(rules.goalDistance, state.distance + stageSpeed * dt);
      state.score += stageSpeed * dt * 0.62;

      if (nextLevel !== state.levelIndex) {
        state.levelIndex = nextLevel;
        state.objects = [];
        state.nextObstacle = state.distance + Math.max(180, rules.speed * (rules.spawnInterval / 1000) * (1.02 - levelMeta.density * 0.03));
        state.nextStar = state.distance + Math.max(150, rules.speed * (rules.starInterval / 1000));
        state.combo = 0;
        onSound("success");
        setFeedback(isEnglishRef.current ? "Entered " + getKidsLevelMeta("hilal-fly", difficulty, nextLevel).titleEn + "." : "دخلت " + level.titleAr + ".");
      }

      const gap = Math.max(110, rules.gapHeight * level.gapScale);
      while (state.distance >= state.nextObstacle) {
        const margin = gap / 2 + 60;
        const random = state.seed / 4294967296;
        const gapY = margin + random * (FLY_HEIGHT - margin * 2);
        state.objects.push({
          id: state.seed,
          kind: "obstacle",
          x: FLY_WIDTH + 50,
          gapY,
          gap,
          style: level.obstacleStyle,
        });
        state.nextObstacle += Math.max(190, stageSpeed * (rules.spawnInterval / 1000));
        state.seed = (state.seed * 1664525 + 1013904223) >>> 0;
      }
      while (state.distance >= state.nextStar) {
        const random = state.seed / 4294967296;
        state.objects.push({
          id: state.seed + 1,
          kind: "star",
          x: FLY_WIDTH + 40,
          y: 70 + random * (FLY_HEIGHT - 150),
        });
        state.nextStar += Math.max(160, stageSpeed * (rules.starInterval / 1000));
        state.seed = (state.seed * 1664525 + 1013904223) >>> 0;
      }

      for (const item of state.objects) item.x -= stageSpeed * dt;

      if (time >= state.invulnerableUntil) {
        const hit = state.objects.find(item => item.kind === "obstacle" && flyObstacleHit(state.y, item));
        if (hit) {
          state.lives -= 1;
          state.combo = 0;
          state.score = Math.max(0, state.score - rules.collisionPenalty);
          state.invulnerableUntil = time + 1300;
          state.y = FLY_HEIGHT / 2;
          state.vy = 0;
          onSound("miss");
          setFeedback(isEnglishRef.current ? (state.lives > 0 ? "Keep the crescent at a safe height and continue." : "No flight attempts remain.") : (state.lives > 0 ? "حافظ على ارتفاع الهلال وواصل." : "انتهت محاولات الطيران."));
          if (state.lives <= 0) {
            state.gameOver = true;
            const finalHud = flyHud(state, levels.length);
            setState({ ...state, objects: [...state.objects] });
            onHud(finalHud);
            if (!completionRef.current) {
              completionRef.current = true;
              onSound("gameOver");
              onResult(finalHud);
            }
            return;
          }
        }
      }

      const collected = new Set<number>();
      for (const item of state.objects) {
        if (item.kind === "star" && Math.hypot(item.x - FLY_X, item.y - state.y) < 34) {
          collected.add(item.id);
          state.stars += 1;
          state.combo += 1;
          state.score += rules.starReward + Math.min(100, state.combo * 10);
          onSound("collect");
          setFeedback(isEnglishRef.current ? "A star from the sky!" : "نجمة من السماء!.");
        }
      }

      state.objects = state.objects.filter(item => !collected.has(item.id) && item.x > -100);

      if (state.distance >= rules.goalDistance) {
        state.completed = true;
        state.score += rules.completionBonus;
        const finalHud = flyHud(state, levels.length);
        setState({ ...state, objects: [...state.objects] });
        onHud(finalHud);
        if (!completionRef.current) {
          completionRef.current = true;
          onSound("success");
          setFeedback(isEnglishRef.current ? "The crescent reached the golden dawn." : "وصل الهلال إلى الفجر الذهبي.");
          onResult(finalHud);
        }
        return;
      }

      if (time - renderClockRef.current >= 50) {
        renderClockRef.current = time;
        const nextState = { ...state, objects: [...state.objects] };
        setState(nextState);
        onHud(flyHud(nextState, levels.length));
      }
    };

    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      previous = null;
    };
  }, [difficulty, levels, onHud, onResult, onSound, paused, rules]);

  const level = levels[state.levelIndex];
  const levelMeta = getKidsLevelMeta("hilal-fly", difficulty, state.levelIndex);
  const progress = (state.distance / rules.goalDistance) * 100;

  return (
    <KidsGameStage theme="night" ariaLabel={isEnglish ? "Crescent Flight" : "طيران الهلال"}><KidsGameWorld gameId="hilal-fly" />
      <KidsGameHeader
        eyebrow="HILAL FLY"
        title={isEnglish ? "Crescent Flight" : "طيران الهلال"}
        description={isEnglish ? levelMeta.subtitleEn : level.subtitleAr}
        right={<div className="hidden w-52 sm:block"><KidsProgress value={progress} label={isEnglish ? "Sky journey" : "رحلة السماء"} /></div>}
      />
      <div className="px-4 sm:px-6">
        <KidsGameHud
          items={[
            { label: isEnglish ? "Score" : "النقاط", value: state.score, tone: "text-brand-gold" },
            { label: isEnglish ? "Stars" : "النجوم", value: state.stars, tone: "text-brand-emerald" },
            { label: isEnglish ? "Streak" : "السلسلة", value: state.combo, tone: "text-violet-200" },
            { label: isEnglish ? "Lives" : "المحاولات", value: state.lives, tone: "text-sky-200" },
            { label: isEnglish ? "Stage" : "المرحلة", value: formatGameNumber(state.levelIndex + 1, isEnglish ? "en" : "ar") + "/" + formatGameNumber(levels.length, isEnglish ? "en" : "ar"), tone: "text-amber-200" },
          ]}
        />
      </div>

      <div
        className="relative mx-4 mt-4 h-[500px] touch-none overflow-hidden rounded-[2rem] border border-white/10 sm:mx-6"
        onPointerDown={event => {
          if (paused || state.completed || state.gameOver) {
            setSwipe(null);
            return;
          }
          setSwipe({ x: event.clientX, y: event.clientY });
        }}
        onPointerUp={event => {
          if (paused || state.completed || state.gameOver) {
            setSwipe(null);
            inputRef.current = { up: false, down: false };
            return;
          }
          if (!swipe) return;
          const dy = event.clientY - swipe.y;
          setSwipe(null);
          inputRef.current.up = dy < -18;
          inputRef.current.down = dy > 18;
          scheduleTimeout(() => {
            inputRef.current.up = false;
            inputRef.current.down = false;
          }, 150);
        }}
      >
        <FlyScene sky={getFlySky(state.levelIndex)} distance={state.distance} />

        {state.objects.map(object => {
          if (object.kind === "star") {
            return (
              <div key={object.id} className="absolute z-20" style={{ left: (object.x / FLY_WIDTH) * 100 + "%", top: object.y, transform: "translate(-50%,-50%)" }}>
                <StarToken size={38} pulse />
              </div>
            );
          }
          const topHeight = object.gapY - object.gap / 2;
          const bottomTop = object.gapY + object.gap / 2;
          const tone = FLY_PILLAR_TONE[object.style] ?? "#cfe0ff";
          return (
            <div
              key={object.id}
              className="absolute inset-y-0 z-10 w-[82px] -translate-x-1/2"
              style={{ left: (object.x / FLY_WIDTH) * 100 + "%" }}
            >
              <CloudPillar height={topHeight} fromTop tone={tone} />
              <CloudPillar height={FLY_HEIGHT - bottomTop} fromTop={false} tone={tone} />
            </div>
          );
        })}

        <div
          className="absolute z-30 transition-[top] duration-75"
          style={{
            left: (FLY_X / FLY_WIDTH) * 100 + "%",
            top: state.y,
            transform: "translate(-50%,-50%)",
            opacity: state.invulnerableUntil > performance.now() ? 0.45 : 1,
          }}
        >
          <Crescent tilt={state.vy / 14} hit={state.gameOver} celebrate={state.completed} />
        </div>

        <div className="absolute bottom-0 inset-x-0 z-40 grid grid-cols-2 gap-2 border-t border-white/10 bg-black/25 p-3 backdrop-blur-md sm:gap-3 sm:p-4">
          <button type="button" onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); inputRef.current.up = true; }} onPointerUp={() => (inputRef.current.up = false)} onPointerCancel={() => (inputRef.current.up = false)} onLostPointerCapture={() => (inputRef.current.up = false)} disabled={paused || state.completed || state.gameOver} className="min-h-14 touch-none select-none rounded-2xl border border-brand-gold/30 bg-brand-gold/10 text-2xl text-brand-gold disabled:opacity-40" aria-label={isEnglish ? "Move up" : "تحرك لأعلى"}>↑</button>
          <button type="button" onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); inputRef.current.down = true; }} onPointerUp={() => (inputRef.current.down = false)} onPointerCancel={() => (inputRef.current.down = false)} onLostPointerCapture={() => (inputRef.current.down = false)} disabled={paused || state.completed || state.gameOver} className="min-h-14 touch-none select-none rounded-2xl border border-white/10 bg-black/20 text-2xl text-brand-cream disabled:opacity-40" aria-label={isEnglish ? "Move down" : "تحرك لأسفل"}>↓</button>
        </div>
      </div>
      <GameToast>{feedback}</GameToast>
    </KidsGameStage>
  );
}

type AdventureNode = {
  id: string;
  title: string;
  titleEn: string;
  label: string;
  labelEn: string;
  x: number;
  y: number;
  icon: string;
};

const NODE_TEMPLATES = [
  { title: "البوابة", titleEn: "The Gate", label: "البداية", labelEn: "Start", icon: "⌂" },
  { title: "الساحة", titleEn: "The Courtyard", label: "استكشف", labelEn: "Explore", icon: "✦" },
  { title: "المكتبة", titleEn: "The Library", label: "تعلم", labelEn: "Learn", icon: "▤" },
  { title: "الحديقة", titleEn: "The Garden", label: "تأمل", labelEn: "Reflect", icon: "✿" },
  { title: "المئذنة", titleEn: "The Minaret", label: "اكتشف", labelEn: "Discover", icon: "☾" },
  { title: "ممر النجوم", titleEn: "Star Path", label: "اجمع", labelEn: "Collect", icon: "★" },
  { title: "بوابة النور", titleEn: "Gate of Light", label: "النهاية", labelEn: "Finish", icon: "✧" },
] as const;

export function MosqueAdventureGame({
  difficulty,
  restartToken,
  paused,
  onHud,
  onResult,
  onSound,
}: AdventureGameProps) {
  const { isEnglish } = useLanguage();
  const isEnglishRef = useRef(isEnglish);
  useEffect(() => { isEnglishRef.current = isEnglish; }, [isEnglish]);
  const rules = useMemo(() => getMosqueAdventureRules(difficulty), [difficulty]);
  const questions = useMemo(() => getApprovedScenarioQuestions(), []);
  const [levelIndex, setLevelIndex] = useState(0);
  const { scheduleTimeout } = useManagedTimeouts(difficulty + ":" + restartToken + ":" + levelIndex, paused);
  const [position, setPosition] = useState(0);
  const [score, setScore] = useState(0);
  const [stars, setStars] = useState(0);
  const [combo, setCombo] = useState(0);
  const [mistakes, setMistakes] = useState(0);
  const [question, setQuestion] = useState<VerifiedQuizQuestion | null>(null);
  const [answer, setAnswer] = useState<number | null>(null);
  const [feedback, setFeedback] = useState(isEnglish ? "Select the next station to explore the map." : "اضغط على المحطة التالية لاستكشاف الخريطة.");
  const [completed, setCompleted] = useState(false);
  const [visitEnded, setVisitEnded] = useState(false);
  const [sparesLeft, setSparesLeft] = useState(0);
  const completionRef = useRef(false);
  const advancingRef = useRef(false);
  const endedRef = useRef(false);

  const levelMeta = useMemo(() => getKidsLevelMeta("mosque-adventure", difficulty, levelIndex), [difficulty, levelIndex]);
  const pressure = useMemo(() => getLevelPressure("mosque-adventure", difficulty, levelIndex), [difficulty, levelIndex]);
  // The map grows with the level, and a wrong checkpoint answer costs one of a
  // small number of spare steps. When the spares are gone the walk ends where it
  // is: the visit is not failed, it just stops early with what was learned.
  const spares = Math.max(1, Math.round(pressure.allowance ?? 2));
  const stationCount = Math.max(5, Math.min(7, pressure.goal ?? rules.nodeCount));
  const nodes = useMemo<AdventureNode[]>(() => {
    const count = Math.max(5, Math.min(7, stationCount));
    return Array.from({ length: count }, (_, index) => {
      const template = NODE_TEMPLATES[(index + levelMeta.pattern) % NODE_TEMPLATES.length];
      const progress = count <= 1 ? 0.5 : index / (count - 1);
      const sway = ((levelMeta.seed + index * 37) % 13) - 6;
      return {
        id: levelMeta.id + "-" + index,
        title: (isEnglish ? template.titleEn : template.title) + " " + (index + 1),
        titleEn: template.titleEn + " " + (index + 1),
        label: isEnglish ? template.labelEn : template.label,
        labelEn: template.labelEn,
        icon: template.icon,
        x: Math.max(8, Math.min(92, 10 + progress * 80)),
        y: Math.max(22, Math.min(78, 72 - progress * 48 + sway)),
      };
    });
  }, [isEnglish, levelMeta.id, levelMeta.pattern, levelMeta.seed, stationCount]);

  const reset = useCallback(() => {
    setLevelIndex(0);
    setPosition(0);
    setScore(0);
    setStars(0);
    setCombo(0);
    setMistakes(0);
    setQuestion(null);
    setAnswer(null);
    setFeedback(isEnglishRef.current ? "Select the next station to explore the map." : "اضغط على المحطة التالية لاستكشاف الخريطة.");
    setCompleted(false);
    setVisitEnded(false);
    setSparesLeft(spares);
    completionRef.current = false;
    endedRef.current = false;
    advancingRef.current = false;
    onHud({ score: 0, collectibles: 0, distance: 0, combo: 0, level: 1, completed: false });
  }, [onHud, spares]);

  useEffect(() => {
    reset();
  }, [difficulty, reset, restartToken]);

  const progress = nodes.length <= 1 ? 100 : (position / (nodes.length - 1)) * 100;

  const visit = (index: number) => {
    if (paused || completed || visitEnded || question) return;
    if (index !== position + 1 || index >= nodes.length) return;

    const nextScore = score + 300;
    const nextStars = stars + 1;
    const nextCombo = combo + 1;
    setPosition(index);
    setStars(nextStars);
    setScore(nextScore);
    setCombo(nextCombo);
    onSound("collect");
    setFeedback(isEnglish ? "Reached " + nodes[index].titleEn + "." : "وصلت إلى " + nodes[index].title + ".");

    if (rules.questionStationIndexes.includes(index) && questions.length > 0) {
      const questionIndex = (levelIndex * 2 + index) % questions.length;
      setQuestion(questions[questionIndex]);
      setAnswer(null);
      setFeedback(isEnglish ? "Learning checkpoint: choose an answer, then continue exploring." : "محطة تعلم: اختر الإجابة ثم واصل الاستكشاف.");
      return;
    }

    if (index === nodes.length - 1 && !advancingRef.current) {
      if (levelIndex + 1 < rules.levelCount) {
        advancingRef.current = true;
        setScore(value => value + 500);
        setFeedback(isEnglish ? levelMeta.titleEn + " complete. A new map is ahead..." : "اكتملت " + levelMeta.titleAr + ". خريطة مختلفة في الطريق...");
        onSound("success");
        scheduleTimeout(() => {
          setLevelIndex(value => value + 1);
          setPosition(0);
          setQuestion(null);
          setAnswer(null);
          setCombo(0);
          advancingRef.current = false;
        }, 650);
      } else {
        const finalHud: WorldHud = {
          score: nextScore + 500,
          collectibles: nextStars,
          distance: nodes.length,
          combo: nextCombo,
          level: rules.levelCount,
          completed: true,
        };
        setCompleted(true);
        onHud(finalHud);
        if (!completionRef.current) {
          completionRef.current = true;
          onSound("success");
          setFeedback(isEnglish ? "You completed every Mosque Adventure level." : "أكملت جميع مستويات مغامرة المسجد.");
          onResult(finalHud);
        }
      }
    }
  };

  const answerStation = (index: number) => {
    if (paused || !question || answer !== null) return;
    setAnswer(index);
    const correct = index === question.correctAnswer;
    if (correct) {
      setScore(value => value + 180);
      setCombo(value => value + 1);
      onSound("success");
      setFeedback(isEnglish ? "Correct answer. The next station is open." : "إجابة صحيحة. المحطة التالية مفتوحة.");
    } else {
      const left = Math.max(0, sparesLeft - 1);
      setMistakes(value => value + 1);
      setSparesLeft(left);
      setCombo(0);
      setScore(value => Math.max(0, value - rules.mistakePenalty));
      onSound("miss");
      if (left <= 0) {
        setVisitEnded(true);
        setQuestion(null);
        setAnswer(null);
        setFeedback(isEnglish
          ? "The visit ends here: the spare steps are gone. Everything you reached is kept."
          : "تنتهي الزيارة هنا: نفدت الخطوات الاحتياطية. كل ما وصلت إليه محفوظ.");
        const endedHud: WorldHud = {
          score,
          collectibles: stars,
          distance: position,
          combo: 0,
          level: levelIndex + 1,
          completed: false,
        };
        onHud(endedHud);
        if (!endedRef.current) {
          endedRef.current = true;
          onResult(endedHud);
        }
        return;
      }
      setFeedback(isEnglish
        ? (rules.mistakePenalty > 0 ? "Not quite, but the journey continues: " + left + " spare steps left." : "Not quite. " + left + " spare steps left.")
        : (rules.mistakePenalty > 0 ? "إجابة غير صحيحة، لكن الرحلة مستمرة: بقيت " + formatGameNumber(left, isEnglish ? "en" : "ar") + " خطوات." : "إجابة غير صحيحة. بقيت " + formatGameNumber(left, isEnglish ? "en" : "ar") + " خطوات."));
    }
    scheduleTimeout(() => {
      setQuestion(null);
      setAnswer(null);
    }, 500);
  };

  useEffect(() => {
    onHud({
      score,
      collectibles: stars,
      distance: position,
      combo,
      level: levelIndex + 1,
      completed,
    });
  }, [combo, completed, levelIndex, onHud, position, score, stars]);

  return (
    <KidsGameStage theme="mosque" ariaLabel={isEnglish ? "Mosque Adventure" : "مغامرة المسجد"}><KidsGameWorld gameId="mosque-adventure" />
      <KidsGameHeader eyebrow="MOSQUE ADVENTURE" title={isEnglish ? "Mosque Adventure" : "مغامرة المسجد"} description={isEnglish ? levelMeta.subtitleEn : levelMeta.subtitleAr} right={<div className="hidden w-52 sm:block"><KidsProgress value={progress} label={isEnglish ? "Level " + (levelIndex + 1) + "/" + rules.levelCount : "المستوى " + formatGameNumber(levelIndex + 1, isEnglish ? "en" : "ar") + "/" + formatGameNumber(rules.levelCount, isEnglish ? "en" : "ar")} /></div>} />
      <div className="px-4 sm:px-6">
        <KidsGameHud items={[
          { label: isEnglish ? "Score" : "النقاط", value: score, tone: "text-brand-gold" },
          { label: isEnglish ? "Stations" : "المحطات", value: formatGameNumber(position, isEnglish ? "en" : "ar") + "/" + formatGameNumber(Math.max(1, nodes.length - 1), isEnglish ? "en" : "ar"), tone: "text-brand-emerald" },
          { label: isEnglish ? "Streak" : "السلسلة", value: combo, tone: "text-violet-200" },
          { label: isEnglish ? "Steps left" : "الخطوات المتبقية", value: sparesLeft, tone: sparesLeft <= 1 ? "text-rose-200" : "text-rose-100" },
          { label: isEnglish ? "Level" : "المستوى", value: isEnglish ? (levelIndex + 1) + "/" + rules.levelCount : formatGameNumber(levelIndex + 1, isEnglish ? "en" : "ar") + "/" + formatGameNumber(rules.levelCount, isEnglish ? "en" : "ar"), tone: "text-amber-200" },
        ]} />
      </div>

      <div className="relative mx-4 mt-4 h-[500px] overflow-hidden rounded-[2rem] border border-white/10 bg-[#09232f] sm:mx-6">
        <MapScene theme={getMapTheme(levelIndex)} nodes={nodes} position={position} />

        {nodes.map((node, index) => {
          const unlocked = index <= position;
          const next = index === position + 1;
          return (
            <button key={node.id} type="button" onClick={() => visit(index)} disabled={!next || paused || Boolean(question) || completed || visitEnded}
              className="absolute z-10 -translate-x-1/2 -translate-y-1/2 transition disabled:opacity-100"
              style={{ left: node.x + "%", top: node.y + "%" }}>
              <StationArt state={unlocked ? "done" : next ? "next" : "locked"} icon={node.icon} />
              <span className="absolute -bottom-7 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-black/35 px-2 py-0.5 text-xs text-white">{node.title}</span>
            </button>
          );
        })}

        <div className="absolute z-20 transition-all duration-500" style={{ left: nodes[position]?.x + "%", top: (nodes[position]?.y - 10) + "%", transform: "translate(-50%,-50%)" }}>
          <KidCharacter variant="explorer" state={completed ? "celebrate" : "run"} size={68} />
          <div className="absolute -right-4 -top-3"><LightGuide /></div>
        </div>

        <div className="absolute bottom-0 inset-x-0 z-30 border-t border-white/10 bg-black/25 p-4 text-center backdrop-blur-md">
          <p className="text-xs text-brand-cream/50">{isEnglish ? "CURRENT STATION" : "المحطة الحالية"}</p>
          <p className="mt-1 text-sm font-bold text-brand-gold">{nodes[position]?.label}</p>
        </div>

        {question && (
          <div className="absolute inset-0 z-50 grid place-items-center bg-[#031017]/85 p-4 backdrop-blur-md">
            <div className="w-full max-w-2xl rounded-[2rem] border border-brand-gold/20 bg-[#0a1b25] p-6">
              <p className="text-xs font-black tracking-[0.18em] text-brand-emerald">{isEnglish ? "LEARNING CHECKPOINT" : "محطة تعلم"}</p>
              {isEnglish && <p className="mt-2 text-xs leading-6 text-brand-cream/55">This checkpoint uses the approved Arabic scenario content.</p>}
              <h4 className="mt-3 text-2xl font-black text-brand-cream">{question.text}</h4>
              <div className="mt-5 grid gap-3">
                {question.options.map((option, index) => (
                  <button key={option} type="button" disabled={paused || answer !== null} onClick={() => answerStation(index)}
                    className={["rounded-2xl border p-4 text-right", answer === index ? (index === question.correctAnswer ? "border-brand-emerald bg-brand-emerald/15" : "border-rose-300/30 bg-rose-300/10") : answer !== null && index === question.correctAnswer ? "border-brand-emerald/60 bg-brand-emerald/10" : "border-white/10 bg-white/[0.03] hover:border-brand-gold/35"].join(" ")}>
                    {option}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
      <GameToast tone={completed ? "emerald" : "gold"}>{feedback}</GameToast>
    </KidsGameStage>
  );
}
