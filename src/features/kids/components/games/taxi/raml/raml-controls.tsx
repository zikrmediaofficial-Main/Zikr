"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * The controls, as parts of a car rather than buttons with words on them.
 *
 * The ask was plain: «شيل الكتابة و غير رمز امشي و رجوع لشكل كفة البنزين و الفرامل
 * الحقيقية و خلي الاتجاهات تبقي دركسيون» - take the words off, make the throttle
 * and brake look like a real pedal pad, and make the directions a steering wheel.
 *
 * So: a wheel that turns under the thumb and springs back to centre, and two
 * pedals shaped and ribbed like the ones in the footwell. Nothing here carries a
 * label; the shapes are the labels. The keyboard binding is untouched and still
 * runs alongside - it is the better instrument for testing, and a desktop player
 * expects it.
 */

/** How far the rim turns each way, in degrees. Past this a thumb is stretching. */
export const WHEEL_LIMIT = 110;

/** Degrees of rim to a unit of steer: the scene wants -1..1. */
export function steerFromDegrees(degrees: number): number {
  const clamped = Math.max(-WHEEL_LIMIT, Math.min(WHEEL_LIMIT, degrees));
  return Math.round((clamped / WHEEL_LIMIT) * 100) / 100;
}

/** The angle of a pointer about a centre, in degrees, measured from the top. */
export function angleFromCentre(x: number, y: number, centreX: number, centreY: number): number {
  return (Math.atan2(y - centreY, x - centreX) * 180) / Math.PI;
}

/** The shortest signed way round from one angle to another, in degrees. */
export function angleDelta(from: number, to: number): number {
  let delta = to - from;
  while (delta > 180) delta -= 360;
  while (delta < -180) delta += 360;
  return delta;
}

export function RamlWheel({ onSteer }: { onSteer: (steer: number) => void }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const grab = useRef<{ angle: number; degrees: number } | null>(null);
  const [degrees, setDegrees] = useState(0);
  // The transition is decided in render, and a ref cannot be read there. This mirrors the ref so the
  // wheel has no spring-back animation while it is being held, without reaching into grab.current
  // from the style.
  const [grabbing, setGrabbing] = useState(false);

  const release = useCallback(() => {
    grab.current = null;
    setGrabbing(false);
    setDegrees(0);
    onSteer(0);
  }, [onSteer]);

  const move = useCallback(
    (event: PointerEvent) => {
      const held = grab.current;
      const box = ref.current?.getBoundingClientRect();
      if (!held || !box) return;
      const angle = angleFromCentre(event.clientX, event.clientY, box.left + box.width / 2, box.top + box.height / 2);
      const next = Math.max(-WHEEL_LIMIT, Math.min(WHEEL_LIMIT, held.degrees + angleDelta(held.angle, angle)));
      setDegrees(next);
      onSteer(steerFromDegrees(next));
    },
    [onSteer],
  );

  useEffect(() => {
    const up = () => release();
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, [move, release]);

  const down = (event: React.PointerEvent) => {
    const box = ref.current?.getBoundingClientRect();
    if (!box) return;
    const angle = angleFromCentre(event.clientX, event.clientY, box.left + box.width / 2, box.top + box.height / 2);
    grab.current = { angle, degrees };
    setGrabbing(true);
  };

  return (
    <div
      ref={ref}
      role="slider"
      aria-label="دركسيون"
      aria-valuemin={-1}
      aria-valuemax={1}
      aria-valuenow={steerFromDegrees(degrees)}
      onPointerDown={down}
      className="touch-none select-none"
      style={{ width: 138, height: 138, display: "grid", placeItems: "center" }}
    >
      <svg
        width="138"
        height="138"
        viewBox="0 0 138 138"
        style={{
          transform: `rotate(${degrees}deg)`,
          transition: grabbing ? "none" : "transform 160ms ease-out",
          filter: "drop-shadow(0 6px 10px rgba(0,0,0,0.45))",
        }}
      >
        <defs>
          <radialGradient id="wheel-rim" cx="50%" cy="35%" r="70%">
            <stop offset="0%" stopColor="#4a5459" />
            <stop offset="55%" stopColor="#232a2e" />
            <stop offset="100%" stopColor="#12171a" />
          </radialGradient>
          <linearGradient id="wheel-spoke" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#3b4348" />
            <stop offset="100%" stopColor="#1b2125" />
          </linearGradient>
        </defs>
        {/* the rim */}
        <circle cx="69" cy="69" r="57" fill="none" stroke="url(#wheel-rim)" strokeWidth="17" />
        <circle cx="69" cy="69" r="57" fill="none" stroke="rgba(253,243,215,0.16)" strokeWidth="1.5" />
        {/* the spokes: one either side and one down, as a real wheel has */}
        <path d="M20 78 L58 72 L58 88 L24 92 Z" fill="url(#wheel-spoke)" />
        <path d="M118 78 L80 72 L80 88 L114 92 Z" fill="url(#wheel-spoke)" />
        <path d="M63 96 L75 96 L77 120 L61 120 Z" fill="url(#wheel-spoke)" />
        {/* the hub, and a mark at the top so the rim's angle reads at a glance */}
        <circle cx="69" cy="80" r="17" fill="#161c1f" stroke="rgba(253,243,215,0.22)" strokeWidth="1.5" />
        <circle cx="69" cy="80" r="6" fill="#2b3338" />
        <rect x="66" y="10" width="6" height="10" rx="3" fill="#f2c14e" opacity="0.85" />
      </svg>
    </div>
  );
}

export function RamlPedals({
  onThrottle,
  onBrakeDown,
  onBrakeUp,
  reversing,
}: {
  onThrottle: (on: boolean) => void;
  onBrakeDown: () => void;
  onBrakeUp: () => void;
  reversing: boolean;
}) {
  const [throttle, setThrottle] = useState(false);
  const [brake, setBrake] = useState(false);

  const throttleDown = () => {
    setThrottle(true);
    onThrottle(true);
  };
  const throttleUp = () => {
    setThrottle(false);
    onThrottle(false);
  };
  const brakeDown = () => {
    setBrake(true);
    onBrakeDown();
  };
  const brakeUp = () => {
    setBrake(false);
    onBrakeUp();
  };

  // The pedal used to be released by this effect's cleanup, and the cleanup ran
  // whenever `onThrottle` changed identity - which is every render, because the
  // parent passes a fresh arrow. So the accelerator was pressed and released a
  // few milliseconds later, every time, and the pedal that never worked was the
  // one with the cleanup. The brake has no such effect, which is why the brake
  // worked and the accelerator did not.
  const releaseThrottle = useRef(onThrottle);
  useEffect(() => {
    releaseThrottle.current = onThrottle;
  }, [onThrottle]);
  useEffect(() => () => releaseThrottle.current(false), []);

  return (
    <div className="flex items-end gap-3" dir="ltr">
      {/* Brake: wider, ribbed, and it sits a little higher - the pedal a foot
          finds without looking. */}
      <button
        type="button"
        aria-label={reversing ? "رجوع" : "فرملة"}
        className="touch-none select-none"
        style={{ padding: 0, border: 0, background: "transparent", transform: brake ? "translateY(4px)" : "none", transition: "transform 90ms ease-out" }}
        onPointerDown={brakeDown}
        onPointerUp={brakeUp}
        onPointerLeave={(event) => { if (event.pointerType === "mouse") brakeUp(); }}
        onPointerCancel={brakeUp}
      >
        <Pedal width={84} height={94} pressed={brake} tint={reversing ? "#f2c14e" : "#8f2f2a"} />
      </button>
      {/* Accelerator: taller and narrower, the way the right-hand pedal is. */}
      <button
        type="button"
        aria-label="تسريع"
        className="touch-none select-none"
        style={{ padding: 0, border: 0, background: "transparent", transform: throttle ? "translateY(6px)" : "none", transition: "transform 90ms ease-out" }}
        onPointerDown={throttleDown}
        onPointerUp={throttleUp}
        onPointerLeave={(event) => { if (event.pointerType === "mouse") throttleUp(); }}
        onPointerCancel={throttleUp}
      >
        <Pedal width={66} height={114} pressed={throttle} tint="#6d7a2f" />
      </button>
    </div>
  );
}

/**
 * One pedal: a tapered rubber pad on an arm that goes up behind the dashboard.
 *
 * Drawn as a trapezoid with a bevel and diagonal ribs, because that is what a
 * pedal pad looks like in the footwell - a flat rectangle with horizontal lines
 * reads as a list, not as something a foot presses.
 */
function Pedal({ width, height, pressed, tint }: { width: number; height: number; pressed: boolean; tint: string }) {
  const armHeight = Math.round(height * 0.12);
  const padTop = armHeight;
  const padBottom = height - 2;
  const topInset = 4;
  const bottomInset = Math.round(width * 0.12);
  const pad = `M ${topInset} ${padTop + 8} Q ${topInset} ${padTop} ${topInset + 8} ${padTop} L ${width - topInset - 8} ${padTop} Q ${width - topInset} ${padTop} ${width - topInset} ${padTop + 8} L ${width - bottomInset} ${padBottom - 8} Q ${width - bottomInset} ${padBottom} ${width - bottomInset - 8} ${padBottom} L ${bottomInset + 8} ${padBottom} Q ${bottomInset} ${padBottom} ${bottomInset} ${padBottom - 8} Z`;
  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
      style={{ display: "block", filter: "drop-shadow(0 5px 8px rgba(0,0,0,0.5))" }}
    >
      <defs>
        <linearGradient id={`pad-${width}-${height}`} x1="0" y1="0" x2="0.3" y2="1">
          <stop offset="0%" stopColor={pressed ? "#4b5357" : "#343b3f"} />
          <stop offset="55%" stopColor={pressed ? "#2b3235" : "#20262a"} />
          <stop offset="100%" stopColor={pressed ? "#22282b" : "#151b1e"} />
        </linearGradient>
        <linearGradient id={`arm-${width}-${height}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#2f373d" />
          <stop offset="100%" stopColor="#171d20" />
        </linearGradient>
      </defs>
      {/* the arm, running up out of the pad and off the top of the control */}
      <rect x={width / 2 - 7} y="0" width="14" height={padTop + 10} rx="2" fill={`url(#arm-${width}-${height})`} />
      <rect x={width / 2 - 12} y={padTop - 5} width="24" height="6" rx="3" fill="#11171a" />
      {/* the pad */}
      <path d={pad} fill={`url(#pad-${width}-${height})`} stroke="rgba(253,243,215,0.26)" strokeWidth="1.5" />
      {/* the bevel: light on the top edge, shadow along the bottom */}
      <path d={`M ${topInset + 6} ${padTop + 3} L ${width - topInset - 6} ${padTop + 3}`} stroke="rgba(255,255,255,0.16)" strokeWidth="2" strokeLinecap="round" />
      <path d={`M ${bottomInset + 8} ${padBottom - 2} L ${width - bottomInset - 8} ${padBottom - 2}`} stroke="rgba(0,0,0,0.5)" strokeWidth="3" strokeLinecap="round" />
      {/* diagonal ribs */}
      {[0.22, 0.4, 0.58, 0.76].map((at, index) => (
        <rect
          key={at}
          x={width * 0.16}
          y={padTop + (padBottom - padTop) * at}
          width={width * 0.68}
          height="4"
          rx="2"
          fill={pressed ? "rgba(253,243,215,0.34)" : "rgba(253,243,215,0.15)"}
          transform={`skewX(-6)`}
          style={{ transformOrigin: `${width / 2}px ${padTop + (padBottom - padTop) * at}px` }}
        />
      ))}
      {/* the rubber's edge, in the colour of the pedal it is */}
      <path
        d={`M ${bottomInset + 3} ${padBottom - 13} L ${width - bottomInset - 3} ${padBottom - 13}`}
        stroke={tint}
        strokeWidth="6"
        strokeLinecap="round"
        opacity={pressed ? 0.95 : 0.6}
      />
    </svg>
  );
}
