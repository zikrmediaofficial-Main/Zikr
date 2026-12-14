/**
 * How long before a publish slot generation has to start.
 *
 * The number is derived, never stored. A fixed lead ("six hours") is a guess that is wrong on the
 * night a re-render needs a second attempt, and a lead nobody can reproduce cannot be argued with
 * when it fails. So the lead is a sum of named terms, each with the source it came from, and the
 * screen prints the same terms it used.
 *
 * What the terms cover, from the measured pipeline (production video_generation_requests, 76 rows):
 * render plus QA is 40s average, 78s at p90, 172s worst; a failed attempt is retried automatically
 * after 5-11 minutes (videoRetryDelayMinutes, attempt 1) and the second attempt renders again.
 *
 * The repair term is always included, even though it fires on roughly one row in seventy: the lead
 * exists for the night it fires, and a lead that only covers the happy path is the thing that
 * leaves a slot with nothing to publish.
 */

/** Floor for the render estimate. A quiet week must not shrink the lead to nothing. */
const MIN_RENDER_P90_SECONDS = 60;

export type PublishLeadTerms = {
  /** Videos the slot needs. */
  rendersPerSlot: number;
  /** Measured p90 of render_duration_ms, in seconds, read from the queue rather than remembered. */
  renderP90Seconds: number;
  /** Wait before the automatic retry, in minutes. */
  repairDelayMinutes: number;
  /** Room for the publish decision after the last render finishes. */
  marginMinutes: number;
};

export type PublishLeadTerm = {
  key: "renders" | "repair" | "margin";
  labelAr: string;
  minutes: number;
  /** Where the number came from, printed beside the term so it can be checked. */
  source: string;
};

export type PublishLead = {
  minutes: number;
  terms: PublishLeadTerm[];
  /** True when the lead is long enough that generation for the first slot starts the evening before. */
  overnight: boolean;
};

const finite = (value: number) => Number.isFinite(value);
const roundUp = (value: number) => Math.ceil(value - 1e-9);

export function derivePublishLead(terms: PublishLeadTerms): PublishLead {
  const renders = Math.max(1, Math.floor(finite(terms.rendersPerSlot) ? terms.rendersPerSlot : 1));
  const rawP90 = finite(terms.renderP90Seconds) ? terms.renderP90Seconds : MIN_RENDER_P90_SECONDS;
  const p90 = Math.max(MIN_RENDER_P90_SECONDS, rawP90);
  const repairDelay = Math.max(0, finite(terms.repairDelayMinutes) ? terms.repairDelayMinutes : 0);
  const margin = Math.max(0, finite(terms.marginMinutes) ? terms.marginMinutes : 0);

  const renderMinutes = (renders * p90) / 60;
  // One repair: the wait before the retry, plus the retry's own render.
  const repairMinutes = repairDelay + p90 / 60;

  const list: PublishLeadTerm[] = [
    {
      key: "renders",
      labelAr: "توليد الصفوف",
      minutes: renderMinutes,
      source: `${renders} × ${Math.round(p90)} ث (p90 من الطابور)`,
    },
    {
      key: "repair",
      labelAr: "إصلاح تلقائي واحد",
      minutes: repairMinutes,
      source: `انتظار ${Math.round(repairDelay)} د + إعادة توليد ${Math.round(p90)} ث`,
    },
    { key: "margin", labelAr: "هامش القرار", minutes: margin, source: `${Math.round(margin)} د` },
  ];

  const minutes = roundUp(list.reduce((total, term) => total + term.minutes, 0));
  return { minutes, terms: list, overnight: minutes >= 6 * 60 };
}

/** When generation must start for a slot, given the slot's time of day in minutes and the lead. */
export function generationStartForSlot(slotMinuteOfDay: number, leadMinutes: number): number {
  const day = 24 * 60;
  const start = slotMinuteOfDay - Math.max(0, Math.round(leadMinutes));
  return ((start % day) + day) % day;
}
