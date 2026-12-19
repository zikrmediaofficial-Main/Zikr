"use client";

import { useLanguage } from "@/components/layout/language-provider";

/**
 * The end of a level, not the end of the run.
 *
 * A learning game used to have no way to be lost, so a child could tap through
 * all thirty levels without ever meeting the thing the game was teaching. Now a
 * level can run out of what it spends, and this card is the whole of the
 * consequence: the same board, the same level, one calm sentence about what ran
 * out, and a button. The run score from earlier levels is untouched.
 */
/**
 * The other half of the same moment: the level was finished.
 *
 * A verse puzzle used to complete correctly and show nothing at all - the board simply became
 * the next level 650ms later, which from the child's side is the game ignoring them. This is
 * the card that says what happened, what it was worth, and what comes next. Same shell as the
 * retry card on purpose: one family, so the two states are recognised as the same kind of
 * event rather than as two different screens.
 */
export function LevelDoneCard({
  title,
  message,
  earned,
  actionLabel,
  onAction,
  paused,
}: {
  title: string;
  message: string;
  earned: string;
  actionLabel: string;
  onAction: () => void;
  paused: boolean;
}) {
  const { isEnglish } = useLanguage();
  return (
    <div
      role="status"
      aria-live="polite"
      dir={isEnglish ? "ltr" : "rtl"}
      className="relative z-30 mx-4 mt-4 overflow-hidden rounded-[1.75rem] border border-brand-emerald/30 bg-[#071d1a]/95 p-5 shadow-[0_20px_60px_rgba(0,0,0,.45)] sm:mx-6 sm:p-6"
    >
      <div className="pointer-events-none absolute -top-16 end-0 h-40 w-40 rounded-full bg-brand-emerald/10 blur-3xl" aria-hidden="true" />
      <div className="flex items-start gap-4">
        <div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl border border-brand-emerald/40 bg-brand-emerald/10 text-2xl text-brand-emerald" aria-hidden="true">
          ✓
        </div>
        <div className="min-w-0 flex-1">
          <h4 className="text-lg font-black leading-7 text-brand-cream sm:text-xl">{title}</h4>
          <p className="mt-1 text-sm leading-7 text-brand-cream/65">{message}</p>
          <p className="mt-2 inline-flex items-center rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs font-bold text-brand-emerald/90">
            {earned}
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={onAction}
        disabled={paused}
        className="mt-4 min-h-12 w-full rounded-2xl bg-brand-emerald px-5 py-3 text-sm font-black text-[#04120f] transition hover:brightness-105 disabled:opacity-50 sm:w-auto"
      >
        {actionLabel}
      </button>
    </div>
  );
}

export function LevelRetryCard({
  title,
  message,
  spent,
  retryLabel,
  onRetry,
  paused,
}: {
  title: string;
  message: string;
  spent: string;
  retryLabel: string;
  onRetry: () => void;
  paused: boolean;
}) {
  const { isEnglish } = useLanguage();
  return (
    <div
      role="status"
      aria-live="polite"
      dir={isEnglish ? "ltr" : "rtl"}
      className="relative z-30 mx-4 mt-4 overflow-hidden rounded-[1.75rem] border border-brand-gold/25 bg-[#081823]/95 p-5 shadow-[0_20px_60px_rgba(0,0,0,.45)] sm:mx-6 sm:p-6"
    >
      <div className="pointer-events-none absolute -top-16 end-0 h-40 w-40 rounded-full bg-brand-gold/10 blur-3xl" aria-hidden="true" />
      <div className="flex items-start gap-4">
        <div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl border border-brand-gold/35 bg-brand-gold/10 text-2xl text-brand-gold" aria-hidden="true">
          ↻
        </div>
        <div className="min-w-0 flex-1">
          <h4 className="text-lg font-black leading-7 text-brand-cream sm:text-xl">{title}</h4>
          <p className="mt-1 text-sm leading-7 text-brand-cream/65">{message}</p>
          <p className="mt-2 inline-flex items-center rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs font-bold text-brand-cream/55">
            {spent}
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={onRetry}
        disabled={paused}
        className="mt-4 min-h-12 w-full rounded-2xl bg-brand-gold px-5 py-3 text-sm font-black text-black transition hover:brightness-105 disabled:opacity-50 sm:w-auto"
      >
        {retryLabel}
      </button>
    </div>
  );
}
