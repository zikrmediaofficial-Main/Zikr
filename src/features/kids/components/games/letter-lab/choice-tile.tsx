"use client";
/**
 * The control language, in one component.
 *
 * A tile is at least 64px on its short side, answers a press in 120ms, and says what
 * happened in 320ms: emerald and a lift when it is right, rose and a shake when it is
 * wrong. The same tile is meant to be the button the other games use, so a child learns
 * one response instead of thirteen.
 */
import { kidsEmerald, kidsGold, kidsMotion, kidsRadius, kidsRose, KIDS_TAP_MIN_PX } from "@/lib/games/kids-visual-language";

export type TileState = "idle" | "correct" | "wrong" | "dimmed";

const RING: Record<TileState, string> = {
  idle: "rgba(243,201,105,0.35)",
  correct: kidsEmerald,
  wrong: kidsRose,
  dimmed: "rgba(255,255,255,0.06)",
};

const FILL: Record<TileState, string> = {
  idle: "rgba(255,255,255,0.05)",
  correct: "rgba(95,209,166,0.16)",
  wrong: "rgba(242,141,155,0.14)",
  dimmed: "rgba(255,255,255,0.02)",
};

export function ChoiceTile({
  letter,
  state,
  disabled,
  onChoose,
  ariaLabel,
}: {
  letter: string;
  state: TileState;
  disabled: boolean;
  onChoose: () => void;
  ariaLabel: string;
}) {
  return (
    <button
      type="button"
      onClick={onChoose}
      disabled={disabled}
      aria-label={ariaLabel}
      className="relative grid place-items-center transition-transform active:scale-[0.97] disabled:cursor-default kids-tile"
      data-state={state}
      style={{
        minWidth: KIDS_TAP_MIN_PX,
        minHeight: KIDS_TAP_MIN_PX,
        borderRadius: kidsRadius.tile,
        border: "1.5px solid " + RING[state],
        background: FILL[state],
        color: state === "dimmed" ? "rgba(246,239,221,0.58)" : "#f6efdd",
        boxShadow: state === "correct" ? "0 0 0 4px rgba(95,209,166,0.18)" : "none",
        transition:
          "background " + kidsMotion.verdict + " " + kidsMotion.easing +
          ", border-color " + kidsMotion.verdict + " " + kidsMotion.easing +
          ", transform " + kidsMotion.press + " " + kidsMotion.easing,
      }}
    >
      <span lang="ar" style={{ fontSize: "2.5rem", fontWeight: 900, lineHeight: 1 }}>
        {letter}
      </span>
      {state === "correct" && (
        <span aria-hidden="true" className="absolute -right-1 -top-1 text-sm" style={{ color: kidsGold }}>
          ★
        </span>
      )}
    </button>
  );
}
