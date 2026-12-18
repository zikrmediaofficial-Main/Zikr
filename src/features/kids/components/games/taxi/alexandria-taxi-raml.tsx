"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { GameDifficulty } from "@/lib/games/registry";
import type { GameSoundEvent } from "@/lib/games/tone-feedback";
import type { WorldHud } from "@/features/kids/components/games/world-game-stage";
import { KidsGameHeader, KidsGameStage } from "@/features/kids/components/games/kids-game-kit";
import type { RamlScene } from "@/features/kids/components/games/taxi/raml/raml-scene";
import type { RamlChunk } from "@/features/kids/components/games/taxi/raml/raml-drive";
import { attachDebugHook } from "@/features/kids/components/games/taxi/raml/raml-debug";
import { RamlShiftRunner } from "@/features/kids/components/games/taxi/raml/raml-shift-runner";
import { RamlPauseMenu, RamlShiftHud } from "@/features/kids/components/games/taxi/raml/raml-shift-hud";
import type { ShiftReport, ShiftView } from "@/features/kids/components/games/taxi/raml/passengers";

export type RamlTaxiProps = {
  difficulty: GameDifficulty;
  restartToken: number;
  paused: boolean;
  onHud: (hud: WorldHud) => void;
  onResult: (result: WorldHud) => void;
  onSound: (event: GameSoundEvent) => void;
  /** Back into the shift from the pause menu. */
  onResume: () => void;
  /** A fresh shift from the pause menu: the shell rebuilds the scene and the shift. */
  onRestart: () => void;
};

/** How long the brake has to be held, at a standstill, before it becomes reverse. */
const REVERSE_HOLD_MS = 320;

/**
 * Alexandria Taxi: محطة الرمل, one shift.
 *
 * The world is the OpenStreetMap extract in `raml/raml.json` - real footprints,
 * real street names, real carriageway widths. The drive is `raml-drive.ts` and
 * the fare loop is `raml/passengers.ts`; both are pure. This component is the
 * shell: a canvas, the shift HUD, and the thumb controls. It owns no rule about
 * money, distance or time.
 *
 * The game is Arabic on an English page too. There is no language switch here:
 * the owner asked for Arabic UI, Latin digits, and no English a player can see.
 */
export function AlexandriaTaxiRaml({ difficulty, restartToken, paused, onHud, onResult, onResume, onRestart }: RamlTaxiProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sceneRef = useRef<RamlScene | null>(null);
  const runnerRef = useRef<RamlShiftRunner | null>(null);
  const callbacksRef = useRef({ onHud, onResult });
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const [view, setView] = useState<ShiftView | null>(null);
  const [message, setMessage] = useState("");
  const [report, setReport] = useState<ShiftReport | null>(null);
  const [cost, setCost] = useState({ buildings: 0, roads: 0, places: 0, calls: 0, triangles: 0 });
  const pausedRef = useRef(paused);
  const messageTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resultTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    callbacksRef.current = { onHud, onResult };
  }, [onHud, onResult]);

  useEffect(() => {
    pausedRef.current = paused;
    runnerRef.current?.setPaused(paused);
  }, [paused]);

  useEffect(() => {
    let cancelled = false;
    let scene: RamlScene | null = null;
    let runner: RamlShiftRunner | null = null;
    setStatus("loading");
    setView(null);
    setReport(null);
    setMessage("");

    (async () => {
      try {
        const [chunkModule, sceneModule] = await Promise.all([
          import("@/features/kids/components/games/taxi/raml/raml.json"),
          import("@/features/kids/components/games/taxi/raml/raml-scene"),
        ]);
        if (cancelled || !canvasRef.current) return;
        const chunk = (chunkModule.default ?? chunkModule) as unknown as RamlChunk;

        scene = new sceneModule.RamlScene({
          canvas: canvasRef.current,
          chunk,
          callbacks: {
            onReady: () => {
              if (cancelled) return;
              setStatus("ready");
            },
            // The scene's own placeholder fare is switched off below; these are
            // here because the scene still reports, and the shift is what answers.
            onHud: () => {},
            onArrived: () => {},
            onDayReport: () => {},
            onError: (detail) => {
              if (cancelled) return;
              setError(detail);
              setStatus("error");
            },
          },
        });
        sceneRef.current = scene;
        // Measurement surface for the deployed build (?debug=1): the scene's own
        // numbers on the page. Without the flag this returns immediately.
        attachDebugHook(scene, window.location.search);
        // The shift owns the fares now, so the scene keeps its destinations empty
        // and pays nothing by itself.
        scene.setAutoFares(false);

        runner = new RamlShiftRunner({
          scene,
          chunk,
          difficulty,
          seed: restartToken + 1,
          callbacks: {
            onView: (next) => {
              if (cancelled) return;
              setView(next);
              callbacksRef.current.onHud({
                score: next.cash,
                collectibles: next.delivered,
                distance: next.distance,
                combo: 0,
                level: 1,
                completed: Boolean(next.report?.success),
                timeSeconds: Math.round(next.clockLeft),
                mistakes: next.missed,
              });
            },
            onEvent: (event) => {
              if (cancelled) return;
              setMessage(event.textAr);
              if (messageTimer.current) clearTimeout(messageTimer.current);
              messageTimer.current = setTimeout(() => setMessage(""), 2600);
            },
            onOver: (finished) => {
              if (cancelled) return;
              setReport(finished);
              // The shift's own card is read first, then the shared result card
              // takes the frame: one of them is the detail, the other is the round.
              if (resultTimer.current) clearTimeout(resultTimer.current);
              resultTimer.current = setTimeout(() => {
                callbacksRef.current.onResult({
                  score: finished.cash,
                  collectibles: finished.delivered,
                  distance: 0,
                  combo: 0,
                  level: 1,
                  completed: finished.success,
                  timeSeconds: finished.seconds,
                  mistakes: finished.missed,
                });
              }, 2800);
            },
            onError: (detail) => {
              if (cancelled) return;
              setError(detail);
              setStatus("error");
            },
          },
        });
        runnerRef.current = runner;
        setCost({
          buildings: chunk.buildings.length,
          roads: chunk.roads.length,
          places: runner.places.length,
          calls: runner.cost().calls,
          triangles: runner.cost().triangles,
        });

        // Verification hook, development only: the tests drive the real scene and
        // read its numbers rather than trusting a frame.
        if (process.env.NODE_ENV !== "production") {
          (window as unknown as { __ramlScene?: RamlScene }).__ramlScene = scene;
          (window as unknown as { __ramlShift?: RamlShiftRunner }).__ramlShift = runner;
          // The graphics lane's atlas hook, kept so their drawing can be looked
          // at without a building in front of it.
          (window as unknown as { __ramlAtlas?: () => string }).__ramlAtlas = () =>
            (sceneModule.facadeAtlas().image as HTMLCanvasElement).toDataURL("image/png");
        }

        scene.start();
        runner.start();
      } catch (cause) {
        if (cancelled) return;
        setError(cause instanceof Error ? cause.message : "unknown");
        setStatus("error");
      }
    })();

    return () => {
      cancelled = true;
      if (messageTimer.current) clearTimeout(messageTimer.current);
      if (resultTimer.current) clearTimeout(resultTimer.current);
      runner?.dispose();
      scene?.dispose();
      runnerRef.current = null;
      sceneRef.current = null;
    };
    // A restart rebuilds the scene and draws a fresh shift; the chunk never changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restartToken, difficulty]);

  useEffect(() => {
    const handle = (event: KeyboardEvent) => {
      const scene = sceneRef.current;
      if (!scene || pausedRef.current) return;
      if (event.key === "ArrowUp" || event.key === "w" || event.key === "W") scene.setInput({ throttle: 1 });
      else if (event.key === "ArrowDown" || event.key === "s" || event.key === "S") scene.setInput({ brake: 1 });
      else if (event.key === "r" || event.key === "R") scene.setInput({ reverse: 1 });
      else if (event.key === "ArrowLeft" || event.key === "a" || event.key === "A") scene.setInput({ steer: -1 });
      else if (event.key === "ArrowRight" || event.key === "d" || event.key === "D") scene.setInput({ steer: 1 });
      else return;
      event.preventDefault();
    };
    const release = (event: KeyboardEvent) => {
      const scene = sceneRef.current;
      if (!scene) return;
      if (event.key === "ArrowUp" || event.key === "w" || event.key === "W") scene.setInput({ throttle: 0 });
      else if (event.key === "ArrowDown" || event.key === "s" || event.key === "S") scene.setInput({ brake: 0 });
      else if (event.key === "r" || event.key === "R") scene.setInput({ reverse: 0 });
      else if (event.key === "ArrowLeft" || event.key === "a" || event.key === "A") scene.setInput({ steer: 0 });
      else if (event.key === "ArrowRight" || event.key === "d" || event.key === "D") scene.setInput({ steer: 0 });
    };
    window.addEventListener("keydown", handle);
    window.addEventListener("keyup", release);
    return () => {
      window.removeEventListener("keydown", handle);
      window.removeEventListener("keyup", release);
    };
  }, []);

  // The ref is read when the finger lands, inside a stable callback: reading it
  // while the component renders is what the React rule refuses.
  const setInput = useCallback(
    (input: { throttle?: number; brake?: number; steer?: number; reverse?: number }) => {
      sceneRef.current?.setInput(input);
    },
    [],
  );

  // The brake doubles as reverse when it is held at a standstill. The pad has no
  // room for a fifth button on a 320 px phone, and a child's thumb is already on
  // this one when the car is stuck against a wall. The label flips to رجوع the
  // moment the gear bites, so the state is never invisible, and the menu that
  // says so is one tap away.
  const [reversing, setReversing] = useState(false);
  const brakeHeld = useRef(false);
  const brakeHold = useRef<ReturnType<typeof setTimeout> | null>(null);

  const brakeUp = useCallback(() => {
    brakeHeld.current = false;
    if (brakeHold.current) {
      clearTimeout(brakeHold.current);
      brakeHold.current = null;
    }
    setReversing(false);
    setInput({ brake: 0, reverse: 0 });
  }, [setInput]);

  const brakeDown = useCallback(() => {
    brakeHeld.current = true;
    setInput({ brake: 1 });
    // Reverse waits for the car to actually be slow: a child holding the brake
    // at 30 km/h stops, and only then does the gear bite.
    const watch = () => {
      if (!brakeHeld.current) return;
      const speed = Math.abs(sceneRef.current?.snapshot().speed ?? 0);
      if (speed <= 0.5) {
        setReversing(true);
        setInput({ brake: 0, reverse: 1 });
        brakeHold.current = null;
        return;
      }
      brakeHold.current = setTimeout(watch, 80);
    };
    brakeHold.current = setTimeout(watch, REVERSE_HOLD_MS);
  }, [setInput]);

  useEffect(() => () => brakeUp(), [brakeUp]);

  // A pause is not a place to keep a pedal down.
  useEffect(() => {
    if (paused) brakeUp();
  }, [paused, brakeUp]);

  useEffect(() => {
    const onResize = () => sceneRef.current?.resize();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  return (
    <KidsGameStage theme="oasis" ariaLabel="تاكسي الإسكندرية، محطة الرمل">
      <KidsGameHeader
        eyebrow="تاكسي الإسكندرية · الرمل"
        title="محطة الرمل"
        description="شوارع إسكندرية الحقيقية من OpenStreetMap. خد الراكب من مكانه ووصّله للعنوان اللي طلبه، والعداد بيجري."
        right={
          <div className="hidden w-52 sm:block">
            <div className="text-[11px] text-amber-100/80">
              {cost.buildings} مبنى · {cost.roads} شارع · {cost.places} مكان
            </div>
          </div>
        }
      />

      {/* The game is the screen: the map fills the frame and the HUD sits on it,
          rather than the map being a card with dead space above and below it. */}
      <div className="relative mx-2 mt-2 h-[calc(100dvh-260px)] min-h-[520px] overflow-hidden rounded-[1.6rem] border border-white/10 bg-[#0b2a34] sm:mx-4 sm:h-[600px]">
        <canvas ref={canvasRef} className="absolute inset-0 h-full w-full touch-none" />

        {status === "ready" && view ? <RamlShiftHud view={view} message={message} report={report} /> : null}

        {/* The pause menu. It sits under the shell's help panel, and it covers the
            pad, so nothing a thumb finds while paused moves the car. */}
        {status === "ready" && paused && !report ? (
          <RamlPauseMenu onResume={onResume} onRestart={onRestart} />
        ) : null}

        {status === "ready" && !paused && (
          <>
            {/* Solid controls on the bottom edge. A translucent disc in the middle
                of the road reads as a stain on the tarmac, not as a pedal. */}
            <div
              dir="ltr"
              className={
                report
                  ? "pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 px-3 pb-4 opacity-30"
                  : "absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 px-3 pb-4"
              }
            >
              <div className="flex gap-2">
                <button
                  type="button"
                  aria-label="شمال"
                  className="grid h-16 w-16 place-items-center gap-0.5 rounded-2xl border"
                  style={{ backgroundColor: "#0d1f26", borderColor: "rgba(253,243,215,0.45)", color: "#fdf3d7" }}
                  onPointerDown={() => setInput({ steer: -1 })}
                  onPointerUp={() => setInput({ steer: 0 })}
                  onPointerLeave={() => setInput({ steer: 0 })}
                >
                  <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M15 4 L7 12 L15 20" fill="none" stroke="#fdf3d7" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  <span className="text-[10px] leading-none">شمال</span>
                </button>
                <button
                  type="button"
                  aria-label="يمين"
                  className="grid h-16 w-16 place-items-center gap-0.5 rounded-2xl border"
                  style={{ backgroundColor: "#0d1f26", borderColor: "rgba(253,243,215,0.45)", color: "#fdf3d7" }}
                  onPointerDown={() => setInput({ steer: 1 })}
                  onPointerUp={() => setInput({ steer: 0 })}
                  onPointerLeave={() => setInput({ steer: 0 })}
                >
                  <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M9 4 L17 12 L9 20" fill="none" stroke="#fdf3d7" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  <span className="text-[10px] leading-none">يمين</span>
                </button>
              </div>
              <div className="flex items-end gap-2">
                {/* A taxi that cannot stop cannot take a passenger: the brake is
                    not an accessory here, it is half the loop. */}
                <button
                  type="button"
                  aria-label={reversing ? "رجوع" : "فرملة"}
                  className="grid h-16 w-16 place-items-center rounded-2xl border text-[12px] font-bold"
                  style={
                    reversing
                      ? { backgroundColor: "#f2c14e", borderColor: "#fdf3d7", color: "#1b1c1e" }
                      : { backgroundColor: "#3a1a1a", borderColor: "rgba(255,179,167,0.55)", color: "#ffd9d2" }
                  }
                  onPointerDown={brakeDown}
                  onPointerUp={brakeUp}
                  onPointerLeave={brakeUp}
                  onPointerCancel={brakeUp}
                >
                  {reversing ? "رجوع" : "فرملة"}
                </button>
                <button
                  type="button"
                  aria-label="تسريع"
                  className="grid h-[76px] w-[76px] place-items-center rounded-full border text-[13px] font-bold"
                  style={{ backgroundColor: "#f2c14e", borderColor: "#fdf3d7", color: "#1b1c1e" }}
                  onPointerDown={() => setInput({ throttle: 1 })}
                  onPointerUp={() => setInput({ throttle: 0 })}
                  onPointerLeave={() => setInput({ throttle: 0 })}
                >
                  امشي
                </button>
              </div>
            </div>
          </>
        )}

        {status !== "ready" && (
          <div className="absolute inset-0 grid place-items-center bg-[#071b24]/85 p-6 text-center">
            <div>
              <p className="text-sm text-amber-100/90">
                {status === "loading" ? "بتحميل محطة الرمل من OpenStreetMap…" : "المشهد ثلاثي الأبعاد لم يبدأ."}
              </p>
              {status === "error" && <p className="mt-2 text-xs text-rose-200">{error}</p>}
            </div>
          </div>
        )}

        <p className="pointer-events-none absolute bottom-20 right-2 rounded bg-black/45 px-1.5 py-0.5 text-[8px] leading-tight text-amber-100/80">
          © OpenStreetMap · ODbL
        </p>
      </div>
    </KidsGameStage>
  );
}
