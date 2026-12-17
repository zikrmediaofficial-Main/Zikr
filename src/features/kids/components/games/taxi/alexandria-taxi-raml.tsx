"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLanguage } from "@/components/layout/language-provider";
import type { GameDifficulty } from "@/lib/games/registry";
import type { GameSoundEvent } from "@/lib/games/tone-feedback";
import type { WorldHud } from "@/features/kids/components/games/world-game-stage";
import { KidsGameHeader, KidsGameStage } from "@/features/kids/components/games/kids-game-kit";
import type { RamlScene } from "@/features/kids/components/games/taxi/raml/raml-scene";
import type { RamlChunk } from "@/features/kids/components/games/taxi/raml/raml-drive";

export type RamlTaxiProps = {
  difficulty: GameDifficulty;
  restartToken: number;
  paused: boolean;
  onHud: (hud: WorldHud) => void;
  onResult: (result: WorldHud) => void;
  onSound: (event: GameSoundEvent) => void;
};

type Hud = {
  money: number;
  target: number;
  fuel: number;
  damage: number;
  seconds: number;
  street: string;
  destination: string;
  /** Radians to turn, positive is right: the arrow's angle on screen. */
  bearing: number;
  cruise: number | null;
  speed: number;
  distance: number;
  delivered: number;
  district: string;
};

const EMPTY: Hud = {
  bearing: 0,
  cruise: null,
  speed: 0,
  money: 0,
  target: 8,
  fuel: 100,
  damage: 0,
  seconds: 0,
  street: "",
  destination: "",
  distance: 0,
  delivered: 0,
  district: "",
};

/**
 * Alexandria Taxi, slice 1: محطة الرمل.
 *
 * The world is the OpenStreetMap extract in `raml/raml.json` - real footprints,
 * real heights where OSM has them, real street names and real carriageway
 * widths. The drive is `raml-drive.ts`, which is pure. This component is the
 * shell: a canvas, the shared HUD, and the thumb controls.
 */
export function AlexandriaTaxiRaml({ restartToken, paused, onHud, onResult, onSound }: RamlTaxiProps) {
  const { isEnglish } = useLanguage();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sceneRef = useRef<RamlScene | null>(null);
  const chunkRef = useRef<RamlChunk | null>(null);
  const callbacksRef = useRef({ onHud, onResult, onSound });
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const [hud, setHud] = useState<Hud>(EMPTY);
  const [cost, setCost] = useState({ calls: 0, triangles: 0, buildings: 0, roads: 0 });
  const [toast, setToast] = useState("");
  const [report, setReport] = useState<{
    delivered: number;
    target: number;
    taken: number;
    spent: number;
    profit: number;
    accidents: number;
    stars: number;
  } | null>(null);
  const pausedRef = useRef(paused);

  useEffect(() => {
    callbacksRef.current = { onHud, onResult, onSound };
  }, [onHud, onResult, onSound]);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    let cancelled = false;
    let scene: RamlScene | null = null;
    setStatus("loading");
    setHud(EMPTY);
    (async () => {
      try {
        const [chunkModule, sceneModule] = await Promise.all([
          import("@/features/kids/components/games/taxi/raml/raml.json"),
          import("@/features/kids/components/games/taxi/raml/raml-scene"),
        ]);
        if (cancelled || !canvasRef.current) return;
        const chunk = (chunkModule.default ?? chunkModule) as unknown as RamlChunk;
        chunkRef.current = chunk;
        scene = new sceneModule.RamlScene({
          canvas: canvasRef.current,
          chunk,
          callbacks: {
            onReady: () => {
              if (cancelled) return;
              setStatus("ready");
              setCost(scene?.cost() ?? { calls: 0, triangles: 0, buildings: 0, roads: 0 });
            },
            onHud: (value) => {
              setHud(value);
              callbacksRef.current.onHud({
                score: value.money,
                collectibles: value.delivered,
                distance: value.distance,
                combo: 0,
                level: 1,
                completed: false,
                timeSeconds: value.seconds,
                mistakes: value.damage,
              });
            },
            onDayReport: (report) => {
              // The day's report is drawn here rather than by the shared result
              // card: that card is translucent and carries another game's copy,
              // and a report the player cannot read is not a report.
              setReport(report);
            },
            onArrived: (fare) => {
              setToast(isEnglish ? `Fare paid: ${fare}` : `الأجرة: ${fare}`);
              callbacksRef.current.onSound("success");
            },
            onError: (message) => {
              setError(message);
              setStatus("error");
            },
          },
        });
        sceneRef.current = scene;
        // Verification hook, development only: the collision tests drive the
        // real scene and read its numbers rather than trusting a frame.
        if (process.env.NODE_ENV !== "production") {
          (window as unknown as { __ramlScene?: RamlScene }).__ramlScene = scene;
          // The atlas itself, so the drawing can be looked at without a
          // building in front of it.
          (window as unknown as { __ramlAtlas?: () => string }).__ramlAtlas = () =>
            (sceneModule.facadeAtlas().image as HTMLCanvasElement).toDataURL("image/png");
        }
        scene.start();
      } catch (cause) {
        if (cancelled) return;
        setError(cause instanceof Error ? cause.message : "unknown");
        setStatus("error");
      }
    })();
    return () => {
      cancelled = true;
      scene?.dispose();
      sceneRef.current = null;
    };
    // A restart rebuilds the scene; the chunk itself never changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restartToken]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 1800);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    const handle = (event: KeyboardEvent) => {
      const scene = sceneRef.current;
      if (!scene || pausedRef.current) return;
      if (event.key === "ArrowUp" || event.key === "w" || event.key === "W") scene.setInput({ throttle: 1 });
      else if (event.key === "ArrowDown" || event.key === "s" || event.key === "S") scene.setInput({ brake: 1 });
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
  const setInput = useCallback((input: { throttle?: number; brake?: number; steer?: number }) => {
    sceneRef.current?.setInput(input);
  }, []);

  useEffect(() => {
    const onResize = () => sceneRef.current?.resize();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // The thumb controls are the game: hold to go, hold either side to turn.

  // Latin digits, deliberately. Arabic-Indic zero is a dot, so a fare of zero
  // and a clock at zero both read as a speck in the corner of the box (#kids-cards
  // had the same defect tonight). A number on screen has to be a number.
  const num = (value: number) => Math.round(value).toLocaleString("en-US");
  const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

  return (
    <KidsGameStage theme="oasis" ariaLabel={isEnglish ? "Alexandria Taxi, Raml" : "تاكسي الإسكندرية، محطة الرمل"}>
      <KidsGameHeader
        eyebrow="ALEXANDRIA TAXI · الرمل"
        title={isEnglish ? "Raml Station" : "محطة الرمل"}
        description={
          isEnglish
            ? "Real streets from OpenStreetMap. Pick up a fare and drive it to the named street."
            : "شوارع إسكندرية الحقيقية من OpenStreetMap. خد الراكب ووصّله للشارع المكتوب."
        }
        right={
          <div className="hidden w-52 sm:block">
            <div className="text-[11px] text-amber-100/80">
              {cost.buildings} {isEnglish ? "buildings" : "مبنى"} · {cost.roads} {isEnglish ? "streets" : "شارع"}
            </div>
          </div>
        }
      />

      {/* The game is the screen: the map fills the frame and the HUD sits on it,
          rather than the map being a card with dead space above and below it. */}
      <div className="relative mx-2 mt-2 h-[calc(100dvh-260px)] min-h-[520px] overflow-hidden rounded-[1.6rem] border border-white/10 bg-[#0b2a34] sm:mx-4 sm:h-[600px]">
        <canvas ref={canvasRef} className="absolute inset-0 h-full w-full touch-none" />

        {status === "ready" && (
          <>
            <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between gap-4 bg-gradient-to-b from-black/75 via-black/35 to-transparent px-4 pb-7 pt-3 text-[12px] text-amber-50">
              <span className="min-w-0 max-w-[42%] truncate">{hud.street || hud.district}</span>
              <span className="min-w-0 flex-1 truncate text-right text-brand-gold">→ {hud.destination}</span>
            </div>

            <div className="pointer-events-none absolute right-4 top-28 grid place-items-center">
              <div
                className="grid h-14 w-14 place-items-center rounded-full border"
                style={{ backgroundColor: "rgba(6, 20, 26, 0.8)", borderColor: "rgba(242,193,78,0.55)" }}
                aria-label={isEnglish ? "Direction to the drop-off" : "اتجاه النزول"}
              >
                <svg width="34" height="34" viewBox="0 0 24 24" style={{ transform: `rotate(${hud.bearing}rad)` }}>
                  <path d="M12 3 L18 20 L12 16 L6 20 Z" fill="#f2c14e" />
                </svg>
              </div>
            </div>

            {!report && (
            <div className="pointer-events-none absolute inset-x-0 top-11 flex justify-center gap-1.5 px-3">
              {[
                { label: isEnglish ? "Fare" : "الأجرة", value: num(hud.money) },
                { label: isEnglish ? "Fares" : "وصلات", value: `${num(hud.delivered)}/${num(hud.target)}` },
                { label: isEnglish ? "Left" : "الباقي", value: `${num(hud.distance)} م` },
                { label: isEnglish ? "Clock" : "الوقت", value: clock(hud.seconds) },
                { label: isEnglish ? "Fuel" : "بنزين", value: `${num(hud.fuel)}%` },
              ].map((item) => (
                <div
                  key={item.label}
                  className="rounded-xl border border-white/15 px-2 py-1 text-center leading-tight"
                  style={{ backgroundColor: "rgba(6, 20, 26, 0.82)", color: "#fdf3d7" }}
                >
                  <div className="text-[9px] opacity-80">{item.label}</div>
                  <div className="text-[12px] font-bold">{item.value}</div>
                </div>
              ))}
            </div>
            )}

            {/* Solid controls on the bottom edge. A translucent disc in the middle
                of the road reads as a stain on the tarmac, not as a pedal. */}
            <div dir="ltr" className={report ? "pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 px-3 pb-4 opacity-30" : "absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 px-3 pb-4"}>
              <div className="flex gap-2">
                <button
                  type="button"
                  aria-label={isEnglish ? "Turn left" : "شمال"}
                  className="grid h-16 w-16 place-items-center gap-0.5 rounded-2xl border"
                  style={{ backgroundColor: "#0d1f26", borderColor: "rgba(253,243,215,0.45)", color: "#fdf3d7" }}
                  onPointerDown={() => setInput({ steer: -1 })}
                  onPointerUp={() => setInput({ steer: 0 })}
                  onPointerLeave={() => setInput({ steer: 0 })}
                >
                  <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M15 4 L7 12 L15 20" fill="none" stroke="#fdf3d7" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  <span className="text-[10px] leading-none">{isEnglish ? "left" : "شمال"}</span>
                </button>
                <button
                  type="button"
                  aria-label={isEnglish ? "Turn right" : "يمين"}
                  className="grid h-16 w-16 place-items-center gap-0.5 rounded-2xl border"
                  style={{ backgroundColor: "#0d1f26", borderColor: "rgba(253,243,215,0.45)", color: "#fdf3d7" }}
                  onPointerDown={() => setInput({ steer: 1 })}
                  onPointerUp={() => setInput({ steer: 0 })}
                  onPointerLeave={() => setInput({ steer: 0 })}
                >
                  <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M9 4 L17 12 L9 20" fill="none" stroke="#fdf3d7" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  <span className="text-[10px] leading-none">{isEnglish ? "right" : "يمين"}</span>
                </button>
              </div>
              <div className="flex items-end gap-2">
                <button
                  type="button"
                  aria-label={isEnglish ? "Brake" : "فرامل"}
                  className="grid h-16 w-16 place-items-center gap-0.5 rounded-2xl border text-[11px] font-bold"
                  style={{ backgroundColor: "#7a1f1f", borderColor: "#fdf3d7", color: "#ffe9e2" }}
                  onPointerDown={() => setInput({ brake: 1 })}
                  onPointerUp={() => setInput({ brake: 0 })}
                  onPointerLeave={() => setInput({ brake: 0 })}
                >
                  <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M6 4 L18 4 L18 20 L6 20 Z" fill="none" stroke="#ffe9e2" strokeWidth="2.5" strokeLinejoin="round" />
                  </svg>
                  {isEnglish ? "brake" : "فرامل"}
                </button>
                <button
                  type="button"
                  aria-label={isEnglish ? "Accelerate" : "تسريع"}
                  className="grid h-[76px] w-[76px] place-items-center gap-0.5 rounded-full border text-[12px] font-bold"
                  style={{ backgroundColor: "#f2c14e", borderColor: "#fdf3d7", color: "#1b1c1e" }}
                  onPointerDown={() => setInput({ throttle: 1 })}
                  onPointerUp={() => setInput({ throttle: 0 })}
                  onPointerLeave={() => setInput({ throttle: 0 })}
                >
                  <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M6 20 L6 4 L18 20 L18 4" fill="none" stroke="#1b1c1e" strokeWidth="2.5" strokeLinejoin="round" />
                  </svg>
                  {isEnglish ? "gas" : "بنزين"}
                </button>
              </div>
            </div>

            {hud.damage > 0 && (
              <div className="pointer-events-none absolute left-3 top-24 rounded-lg px-2 py-1 text-[11px] font-bold" style={{ backgroundColor: "rgba(120, 20, 20, 0.85)", color: "#ffe9e2" }}>
                {isEnglish ? `Damage ${num(hud.damage)}` : `ضرر ${num(hud.damage)}`}
              </div>
            )}

            {report && (
              <div
                className="absolute inset-x-3 bottom-[104px] top-4 grid place-items-center rounded-2xl border px-4"
                style={{ backgroundColor: "#071b24", borderColor: "rgba(242,193,78,0.45)", color: "#fdf3d7" }}
              >
                <div className="w-full text-center">
                  <div className="text-lg font-black text-brand-gold">{isEnglish ? "The day is done" : "خلص اليوم"}</div>
                  <div className="mt-1 text-[13px] leading-6">
                    {isEnglish
                      ? `${num(report.delivered)} fares today, against a target of ${num(report.target)}.`
                      : `وصّلت ${num(report.delivered)} ركاب، والهدف كان ${num(report.target)}.`}
                  </div>
                  <div className="mt-3 text-2xl text-brand-gold" aria-label={`${report.stars}/3`}>
                    {"★".repeat(report.stars)}
                    <span className="text-white/15">{"★".repeat(3 - report.stars)}</span>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2 text-[12px]">
                    <div className="rounded-xl border border-white/15 px-2 py-2">
                      <div className="opacity-70">{isEnglish ? "Taken" : "دخل"}</div>
                      <div className="text-[15px] font-bold">{num(report.taken)}</div>
                    </div>
                    <div className="rounded-xl border border-white/15 px-2 py-2">
                      <div className="opacity-70">{isEnglish ? "Spent" : "خرج"}</div>
                      <div className="text-[15px] font-bold">{num(report.spent)}</div>
                    </div>
                    <div className="rounded-xl border border-white/15 px-2 py-2">
                      <div className="opacity-70">{isEnglish ? "Profit" : "المكسب"}</div>
                      <div className="text-[15px] font-bold">{num(report.profit)}</div>
                    </div>
                    <div className="rounded-xl border border-white/15 px-2 py-2">
                      <div className="opacity-70">{isEnglish ? "Accidents" : "حوادث"}</div>
                      <div className="text-[15px] font-bold">{num(report.accidents)}</div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            <button
              type="button"
              aria-pressed={hud.cruise !== null}
              className="absolute bottom-[104px] right-3 rounded-xl border px-3 py-1.5 text-[11px] font-bold"
              style={
                hud.cruise !== null
                  ? { backgroundColor: "#f2c14e", borderColor: "#fdf3d7", color: "#1b1c1e" }
                  : { backgroundColor: "#0d1f26", borderColor: "rgba(253,243,215,0.45)", color: "#fdf3d7" }
              }
              onClick={() => sceneRef.current?.setCruise(hud.cruise === null ? Math.max(6, Math.round(hud.speed)) : null)}
            >
              {hud.cruise !== null
                ? `${isEnglish ? "cruise" : "مثبت"} ${num(hud.cruise)}`
                : isEnglish ? "cruise" : "مثبت سرعة"}
            </button>

            {toast && (
              <div className="pointer-events-none absolute inset-x-0 top-24 mx-auto w-fit rounded-full bg-brand-emerald/90 px-4 py-2 text-sm text-white">
                {toast}
              </div>
            )}
          </>
        )}

        {status !== "ready" && (
          <div className="absolute inset-0 grid place-items-center bg-[#071b24]/85 p-6 text-center">
            <div>
              <p className="text-sm text-amber-100/90">
                {status === "loading"
                  ? isEnglish
                    ? "Loading محطة الرمل from OpenStreetMap…"
                    : "بتحميل محطة الرمل من OpenStreetMap…"
                  : isEnglish
                    ? "The 3D scene did not start."
                    : "المشهد ثلاثي الأبعاد لم يبدأ."}
              </p>
              {status === "error" && <p className="mt-2 text-xs text-rose-200">{error}</p>}
            </div>
          </div>
        )}

        <p className="pointer-events-none absolute bottom-20 right-2 rounded bg-black/45 px-1.5 py-0.5 text-[8px] leading-tight text-amber-100/80">
          {isEnglish
            ? "© OpenStreetMap (ODbL)"
            : "© OpenStreetMap · ODbL"}
        </p>
      </div>
    </KidsGameStage>
  );
}
