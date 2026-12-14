import type { ComponentType, ReactNode } from "react";
import { Card } from "@/components/ui/card";

/**
 * One metric card for every admin screen.
 *
 * Before this, the admin had three: a 2xl value with an icon chip in the
 * traffic panel, a 3xl value with a coloured top rule in the analytics
 * dashboard, and a clickable 2xl tile in the social centre. Three sizes, three
 * treatments of the same number, and three separate formatters deciding what
 * "غير متاح" looks like.
 *
 * The rule that survives all of them is the honest one: a number the source did
 * not return renders as غير متاح, never as a zero. `formatMetric` is the single
 * place that decision lives, so no screen can quietly invent a zero.
 */

export type StatTone = "neutral" | "positive" | "warning" | "danger" | "info";

export function formatMetric(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "غير متاح";
  return value.toLocaleString("ar-EG-u-nu-latn");
}

/** A ratio or percentage the source already computed, kept to two decimals. */
export function formatRatio(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "غير متاح";
  return Number(value.toFixed(2)).toLocaleString("ar-EG-u-nu-latn");
}

const TONE_VALUE: Record<StatTone, string> = {
  neutral: "text-brand-cream",
  positive: "text-emerald-300",
  warning: "text-amber-200",
  danger: "text-red-300",
  info: "text-sky-200",
};

const TONE_RULE: Record<StatTone, string> = {
  neutral: "bg-brand-gold",
  positive: "bg-emerald-400",
  warning: "bg-amber-300",
  danger: "bg-red-400",
  info: "bg-sky-400",
};

const TONE_CHIP: Record<StatTone, string> = {
  neutral: "border-brand-gold/15 bg-brand-gold/10 text-brand-gold",
  positive: "border-emerald-400/20 bg-emerald-400/10 text-emerald-300",
  warning: "border-amber-400/20 bg-amber-400/10 text-amber-200",
  danger: "border-red-400/20 bg-red-400/10 text-red-300",
  info: "border-sky-400/20 bg-sky-400/10 text-sky-200",
};

export function StatCard({
  label,
  value,
  /** Shown instead of the formatted number when the caller has a state to say
   *  that is not a number: "…" while the first read is in flight, for instance.
   *  A null value still renders غير متاح, because a number the source did not
   *  return is a different thing from a read that has not come back yet. */
  displayValue,
  note,
  unit,
  period,
  tone = "neutral",
  icon: Icon,
  size = "md",
  action,
}: {
  label: string;
  value: number | null | undefined;
  displayValue?: string;
  /** One short line saying what the number counts, not what it means. */
  note?: string;
  /** Rendered small and muted after the value, e.g. "%" or "ث". */
  unit?: string;
  /** The window the number covers, shown on the card so it never travels alone. */
  period?: string;
  tone?: StatTone;
  icon?: ComponentType<{ size?: number | string; className?: string }>;
  size?: "md" | "hero";
  action?: ReactNode;
}) {
  const unavailable = displayValue === undefined && (value === null || value === undefined || Number.isNaN(value));
  return (
    <Card className="relative overflow-hidden p-4 sm:p-5">
      <div className={`absolute inset-x-0 top-0 h-1 ${TONE_RULE[tone]}`} aria-hidden="true" />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs leading-5 text-brand-cream/60">{label}</p>
          <p
            className={`mt-2 font-bold tabular-nums ${size === "hero" ? "text-3xl" : "text-2xl"} ${
              unavailable ? "text-ink-faint" : TONE_VALUE[tone]
            }`}
          >
            {displayValue ?? formatMetric(value)}
            {unit && !unavailable ? (
              <span className="ms-1 text-sm font-semibold text-brand-cream/45">{unit}</span>
            ) : null}
          </p>
          {note ? <p className="mt-1 line-clamp-2 text-xs leading-5 text-brand-cream/45">{note}</p> : null}
        </div>
        {Icon ? (
          <span className={`shrink-0 rounded-xl border p-2 ${TONE_CHIP[tone]}`}>
            <Icon size={17} />
          </span>
        ) : null}
      </div>
      {period || action ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-brand-gold/10 pt-2">
          <span className="text-[11px] text-ink-faint">{period ?? ""}</span>
          {action}
        </div>
      ) : null}
    </Card>
  );
}

/**
 * The grid a set of StatCards goes in.
 *
 * `auto-fit` rather than a fixed column count: the old 4-column grid orphaned
 * the fifth card of a five-card set, which is what the traffic panel's first
 * row looked like. A set of any size now fills its rows.
 */
export function StatGrid({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={`grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(13rem,1fr))] ${className}`}
    >
      {children}
    </div>
  );
}
