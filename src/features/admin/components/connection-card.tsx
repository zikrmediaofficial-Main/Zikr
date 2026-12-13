import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";

/**
 * One card per connected account, wherever an admin screen shows a connection.
 *
 * The linking surface was the least consistent thing in the panel: YouTube had
 * a header button, a card button and, on the analytics page, a bare text link
 * to an API route, each with its own label and its own mechanics. Nothing said
 * which account was behind the connection, what the link actually grants, or
 * when it was last checked.
 *
 * This component fixes the shape, not the wiring: the screen still owns the
 * handlers and the copy for its own messages, and passes them in. What it gets
 * back is the same card everywhere: who is connected, in what state, what the
 * link grants, the facts that came with it, and the one action that fits the
 * state it is in.
 */

export type ConnectionState =
  | "connected"
  | "degraded"
  | "action_required"
  | "not_configured"
  | "unknown";

const STATE: Record<ConnectionState, { label: string; chip: string; dot: string }> = {
  connected: {
    label: "متصل",
    chip: "border-emerald-400/20 bg-emerald-400/10 text-emerald-300",
    dot: "bg-emerald-400",
  },
  degraded: {
    label: "متصل بصلاحيات ناقصة",
    chip: "border-amber-400/20 bg-amber-400/10 text-amber-200",
    dot: "bg-amber-300",
  },
  action_required: {
    label: "يحتاج إعادة ربط",
    chip: "border-red-400/20 bg-red-400/10 text-red-300",
    dot: "bg-red-400",
  },
  not_configured: {
    label: "غير مضبوط",
    chip: "border-slate-400/20 bg-slate-400/10 text-slate-300",
    dot: "bg-slate-400",
  },
  unknown: {
    label: "لم يُختبر",
    chip: "border-brand-gold/20 bg-brand-gold/10 text-brand-gold",
    dot: "bg-brand-gold",
  },
};

export type ConnectionFact = { label: string; value: string };

export function ConnectionCard({
  platform,
  platformNote,
  state,
  stateLabel,
  identity,
  identityNote,
  message,
  facts,
  grants,
  actions,
}: {
  platform: string;
  /** Where the connection is used, e.g. "الرفع + التقارير". */
  platformNote?: string;
  state: ConnectionState;
  /** Overrides the state's default wording when the screen knows better. */
  stateLabel?: string;
  identity: string;
  identityNote?: string;
  message?: string | null;
  facts?: ConnectionFact[];
  /** What the OAuth grant actually permits. Stated, not implied. */
  grants?: string;
  actions?: ReactNode;
}) {
  const tone = STATE[state];
  return (
    <Card className="space-y-3">
      {/* The chip is wide and the card can be a third of the screen: without wrap the
          name is squeezed into whatever the chip leaves and breaks inside a word. */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs text-brand-cream/50">
            {platform}
            {platformNote ? <span className="text-ink-faint"> · {platformNote}</span> : null}
          </p>
          <p className="mt-1 line-clamp-2 break-normal font-semibold text-brand-cream">{identity}</p>
          {identityNote ? <p className="mt-0.5 text-xs text-brand-cream/45">{identityNote}</p> : null}
        </div>
        <span
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] ${tone.chip}`}
        >
          <span className={`h-1.5 w-1.5 rounded-full ${tone.dot}`} aria-hidden="true" />
          {stateLabel ?? tone.label}
        </span>
      </div>

      {message ? <p className="text-xs leading-5 text-brand-cream/55">{message}</p> : null}

      {facts?.length ? (
        <dl className="grid grid-cols-1 gap-2">
          {/* One fact per row: these cards sit three across on a 1280 screen, and a
              two- or three-column grid squeezes a scope list or a phrase until it
              runs into the next cell. Stacked rows stay readable at every width. */}
          {facts.map((fact) => (
            <div key={fact.label} className="min-w-0 rounded-xl border border-brand-gold/10 p-2.5">
              <dt className="text-[10px] text-brand-cream/40">{fact.label}</dt>
              {/* A fact value can be a scope list or a phrase, not just a number: wrap it
                  inside its own cell instead of letting it run over the next one. */}
              <dd className="mt-1 break-words text-sm font-bold tabular-nums text-brand-cream">{fact.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      {grants ? (
        <p className="rounded-xl border border-brand-gold/10 bg-brand-gold/5 p-2.5 text-[11px] leading-5 text-brand-cream/55">
          {grants}
        </p>
      ) : null}

      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </Card>
  );
}
