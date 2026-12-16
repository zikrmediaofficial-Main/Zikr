"use client";
/**
 * The letter, drawn rather than styled.
 *
 * The mark that separates one letter from its neighbours - the dot, how many, and where
 * it sits - is drawn under, over or inside the letter, because that is the thing the
 * level is teaching and a child who cannot read the cue sentence still has to see it.
 *
 * This is drawn geometry, not illustration. Real calligraphic letterforms would need an
 * illustrator or a licensed font with the marks broken out; until then the plate uses the
 * product's own type at display size with the marks drawn beside it, which is honest and
 * legible at 390 but is not the same thing as lettering.
 */
import { letterCue, kidsCream, kidsGold, kidsInk, kidsLine, kidsMotion, kidsRadius } from "@/lib/games/kids-visual-language";

function Dots({ count, where }: { count: number; where: "above" | "below" | "inside" | "none" }) {
  if (count === 0 || where === "none") return null;
  const position =
    where === "above" ? { top: "0.35rem" } : where === "below" ? { bottom: "0.35rem" } : { top: "50%", transform: "translateY(-50%)" };
  return (
    <span aria-hidden="true" className="pointer-events-none absolute left-1/2 flex -translate-x-1/2 gap-2" style={position}>
      {Array.from({ length: count }).map((_, i) => (
        <span key={i} className="block h-3 w-3 rounded-full" style={{ background: kidsGold, boxShadow: `0 0 0 3px ${kidsInk}55` }} />
      ))}
    </span>
  );
}

export function LetterPlate({
  letter,
  hidden,
  label,
  hint,
}: {
  letter: string;
  hidden: boolean;
  label: string;
  hint?: string;
}) {
  const cue = letterCue(letter);
  return (
    <figure className="mx-auto flex w-full max-w-sm flex-col items-center gap-3">
      <div
        role="img"
        aria-label={label}
        className="relative grid aspect-square w-40 place-items-center sm:w-48"
        style={{
          borderRadius: kidsRadius.card,
          background: hidden ? "rgba(255,255,255,0.03)" : "linear-gradient(160deg, rgba(243,201,105,0.16), rgba(95,209,166,0.10))",
          border: `1px solid ${hidden ? kidsLine : "rgba(243,201,105,0.45)"}`,
          boxShadow: hidden ? "none" : "inset 0 1px 0 rgba(255,255,255,0.08), 0 18px 40px rgba(0,0,0,0.35)",
          transition: `background ${kidsMotion.reveal} ${kidsMotion.easing}, border-color ${kidsMotion.reveal} ${kidsMotion.easing}`,
        }}
      >
        <span
          lang="ar"
          className="select-none leading-none"
          style={{
            fontFamily: "var(--font-arabic, inherit)",
            fontSize: "5.5rem",
            fontWeight: 900,
            color: hidden ? "rgba(246,239,221,0.45)" : kidsCream,
            transition: `color ${kidsMotion.reveal} ${kidsMotion.easing}`,
          }}
        >
          {hidden ? "؟" : letter}
        </span>
        {!hidden && <Dots count={cue.dots} where={cue.where} />}
      </div>
      {hint && (
        <figcaption className="text-center text-xs font-bold" style={{ color: "rgba(246,239,221,0.68)" }}>
          {hint}
        </figcaption>
      )}
    </figure>
  );
}
