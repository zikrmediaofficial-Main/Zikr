import type { ReactNode } from "react";

/**
 * Where a post actually is, per platform, in one line.
 *
 * The queue used to answer this with a single status chip ("published",
 * "partial", "failed") plus a comma-joined list of targets, so a row that
 * reached YouTube and failed on Facebook looked the same as one that reached
 * neither. The owner asked for the real state of each platform on the row.
 *
 * Two rules hold this together:
 *  - every state carries a glyph and a word, never colour alone: the greens and
 *    reds are for people who can separate them, the glyph and the label are for
 *    everyone else;
 *  - a platform that was never attempted says "لم يُحاول", which is a different
 *    fact from "failed" and must never read as one.
 */

export type PlatformState = "published" | "failed" | "pending" | "not_attempted" | "deferred";

export type PlatformStateEntry = {
  /** "youtube" | "facebook" | "facebook_reels" | "tiktok" */
  platform: string;
  label: string;
  state: PlatformState;
  /** The platform's own error, shown on the chip's title, never invented. */
  detail?: string | null;
};

const STATE: Record<PlatformState, { glyph: string; word: string; chip: string }> = {
  published: {
    glyph: "✓",
    word: "نُشر",
    chip: "border-emerald-400/25 bg-emerald-400/10 text-emerald-200",
  },
  failed: {
    glyph: "✕",
    word: "فشل",
    chip: "border-red-400/25 bg-red-400/10 text-red-200",
  },
  pending: {
    glyph: "…",
    word: "قيد الانتظار",
    chip: "border-sky-400/25 bg-sky-400/10 text-sky-200",
  },
  not_attempted: {
    glyph: "○",
    word: "لم يُحاول",
    chip: "border-brand-cream/20 bg-brand-cream/5 text-brand-cream/60",
  },
  deferred: {
    glyph: "⏸",
    word: "مؤجل",
    chip: "border-amber-400/25 bg-amber-400/10 text-amber-200",
  },
};

export function PlatformStateChip({ entry }: { entry: PlatformStateEntry }): ReactNode {
  const tone = STATE[entry.state];
  const detail = entry.detail?.trim() ? ` — ${entry.detail.trim()}` : "";
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold ${tone.chip}`}
      title={`${entry.label}: ${tone.word}${detail}`}
    >
      <span aria-hidden="true">{tone.glyph}</span>
      <span className="sr-only">{`${entry.label}: ${tone.word}${detail}`}</span>
      <span aria-hidden="true">{entry.label}</span>
      <span aria-hidden="true" className="font-normal opacity-80">
        {tone.word}
      </span>
    </span>
  );
}

export function PlatformStateStrip({ entries }: { entries: PlatformStateEntry[] }) {
  if (!entries.length) {
    return <span className="text-[11px] text-brand-cream/40">لا منصات مستهدفة</span>;
  }
  return (
    <ul className="flex flex-wrap gap-1" aria-label="حالة النشر على كل منصة">
      {entries.map((entry) => (
        <li key={entry.platform}>
          <PlatformStateChip entry={entry} />
        </li>
      ))}
    </ul>
  );
}
