"use client";

/**
 * The thing a game can run out of, drawn as itself.
 *
 * Every game now spends something, and a number in a HUD chip is not a way to
 * feel it. This draws what is left: chances as lanterns, water as drops, tries as
 * marks, and time as a ring that empties. A child who cannot read the number can
 * still see the shape of what remains, which is the point of putting it on screen.
 *
 * Presentational on purpose: no hooks, no state, no language lookup. The caller
 * passes the label, so the same meter can be rendered in a test or a preview.
 */

export type ScarcityKind = "chance" | "drop" | "lantern" | "try" | "clock";

const TONES: Record<Exclude<ScarcityKind, "clock">, { fill: string; ring: string; spent: string }> = {
  chance: { fill: "#f3c969", ring: "#f3c96966", spent: "#ffffff14" },
  drop: { fill: "#8ab6e2", ring: "#8ab6e266", spent: "#ffffff14" },
  lantern: { fill: "#f0b45a", ring: "#f0b45a66", spent: "#ffffff14" },
  try: { fill: "#9c86e8", ring: "#9c86e866", spent: "#ffffff14" },
};

function Token({ kind, spent }: { kind: Exclude<ScarcityKind, "clock">; spent: boolean }) {
  const tone = TONES[kind];
  const fill = spent ? tone.spent : tone.fill;
  const ring = spent ? "#ffffff10" : tone.ring;
  const common = { fill, stroke: ring, strokeWidth: 1.5 } as const;
  return (
    <svg width="18" height="22" viewBox="0 0 18 22" aria-hidden="true" className={"shrink-0 transition-all duration-300 " + (spent ? "opacity-45" : "")} style={{ transform: spent ? "scale(.82)" : "none" }}>
      {kind === "lantern" ? (
        <>
          <path d="M6 2h6" stroke={ring} strokeWidth="1.5" fill="none" />
          <path d="M4.5 4h9l1.2 12.5a2 2 0 0 1-2 2.2H5.3a2 2 0 0 1-2-2.2Z" {...common} />
          <circle cx="9" cy="11" r="2.4" fill={spent ? "#ffffff14" : "#fff6d8"} opacity={spent ? 1 : 0.85} />
        </>
      ) : kind === "drop" ? (
        <path d="M9 2c3.6 4.6 5.6 7.6 5.6 10.4A5.6 5.6 0 0 1 9 18a5.6 5.6 0 0 1-5.6-5.6C3.4 9.6 5.4 6.6 9 2Z" {...common} />
      ) : kind === "chance" ? (
        <>
          <path d="M9 2.2 16 6v6.4L9 16 2 12.4V6Z" {...common} />
          <path d="M9 6.4 12 8.2v3.2L9 13.2 6 11.4V8.2Z" fill={spent ? "#ffffff10" : "#071b24"} opacity=".55" />
        </>
      ) : (
        <>
          <circle cx="9" cy="11" r="6.4" {...common} />
          <path d="M6 11.2 8.2 13.4 12.2 8.8" fill="none" stroke={spent ? "#ffffff2e" : "#071b24"} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" opacity={spent ? 1 : 0.8} />
        </>
      )}
    </svg>
  );
}

export function ScarcityMeter({
  kind,
  total,
  remaining,
  label,
  isEnglish = false,
}: {
  kind: ScarcityKind;
  total: number;
  remaining: number;
  label: string;
  isEnglish?: boolean;
}) {
  // Counters are Arabic-Indic in Arabic and Latin in English, which is the project
  // rule for every quantity on the site. Direction is set separately, because a
  // number pair in an RTL container reverses ("8 / 5" for five of eight) whatever
  // its digits are.
  const digits = (value: number) => new Intl.NumberFormat(isEnglish ? "en-US" : "ar-EG", { maximumFractionDigits: 0 }).format(Math.max(0, Math.round(value)));
  const secondsSuffix = isEnglish ? "s" : "ث";
  const safeTotal = Math.max(1, Math.min(12, Math.round(Number.isFinite(total) ? total : 1)));
  const safeRemaining = Math.max(0, Math.min(safeTotal, Math.round(Number.isFinite(remaining) ? remaining : 0)));
  const low = safeRemaining <= Math.max(1, Math.ceil(safeTotal / 4));

  if (kind === "clock") {
    const clockTotal = Math.max(1, Math.round(Number.isFinite(total) ? total : 1));
    const clockRemaining = Math.max(0, Math.min(clockTotal, Math.round(Number.isFinite(remaining) ? remaining : 0)));
    const ratio = clockRemaining / clockTotal;
    const circumference = 2 * Math.PI * 13;
    return (
      <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-black/25 px-3 py-2" role="img" aria-label={label + ": " + clockRemaining + " / " + clockTotal}>
        <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true" className="shrink-0">
          <circle cx="17" cy="17" r="13" fill="none" stroke="#ffffff14" strokeWidth="4" />
          <circle
            cx="17"
            cy="17"
            r="13"
            fill="none"
            stroke={clockRemaining <= Math.max(2, Math.ceil(clockTotal / 4)) ? "#fb7185" : "#8ab6e2"}
            strokeWidth="4"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={circumference * (1 - ratio)}
            transform="rotate(-90 17 17)"
            className="transition-[stroke-dashoffset] duration-500"
          />
        </svg>
        <div className="min-w-0">
          <p className="text-[11px] font-bold text-brand-cream/50">{label}</p>
          <p className={"text-sm font-black tabular-nums " + (clockRemaining <= Math.max(2, Math.ceil(clockTotal / 4)) ? "text-rose-200" : "text-brand-cream")} dir="ltr">{digits(clockRemaining)}{secondsSuffix}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-black/25 px-3 py-2" role="img" aria-label={label + ": " + safeRemaining + " / " + safeTotal}>
      <div className="flex items-center gap-1" aria-hidden="true">
        {Array.from({ length: safeTotal }, (_, index) => (
          <Token key={index} kind={kind} spent={index >= safeRemaining} />
        ))}
      </div>
      <div className="min-w-0">
        <p className="text-[11px] font-bold text-brand-cream/50">{label}</p>
        <p className={"text-sm font-black tabular-nums " + (low ? "text-rose-200" : "text-brand-cream")} dir="ltr">
          {digits(safeRemaining)}
          <span className="text-brand-cream/35"> / {digits(safeTotal)}</span>
        </p>
      </div>
    </div>
  );
}
