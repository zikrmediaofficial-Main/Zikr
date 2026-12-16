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

/**
 * The lead, derived from the settings rows and the queue, in one place.
 *
 * Both callers used to assemble these inputs themselves, and they assembled different ones: the screen
 * passed one render per slot and no repair term, the scheduler passed the batch size and the repair
 * delay. Same function, different arithmetic, so the screen told the owner generation would start at
 * 11:48 for a slot the scheduler had already started at 11:27. The inputs are now read here once, from
 * the rows both callers already have, and the measurement window is one constant rather than a number
 * each caller picked.
 */

/** How many recent renders the p90 is measured over. The screen reads more rows for its counts. */
export const LEAD_MEASUREMENT_WINDOW = 200;

export type LeadSettings = {
  /** Videos one slot needs, from video_automation_batch_size. */
  batchSize: number;
  /** Wait before the automatic retry, from video_automation_repair_delay_minutes. */
  repairDelayMinutes: number;
  /** Room for the publish decision, from video_automation_lead_margin_minutes. */
  marginMinutes: number;
};

const DEFAULTS = { batchSize: 3, repairDelayMinutes: 11, marginMinutes: 10, renderP90Seconds: 78 } as const;

/** One admin_settings row, as both the REST read and the Supabase select return it. */
export type SettingRow = { key: string; value: unknown };

function numberSetting(rows: SettingRow[], key: string, fallback: number): number {
  const raw = rows.find((row) => row.key === key)?.value;
  const value = typeof raw === "number" ? raw : Number(raw);
  return Number.isFinite(value) ? value : fallback;
}

/** p90 of the measured render durations in seconds, by one index rule. 0 means nothing was measured. */
export function measuredRenderP90Seconds(durationsMs: Array<number | string | null | undefined>): number {
  const measured = durationsMs
    .map((value) => Number(value))
    .filter((value) => Number.isFinite(value) && value > 0)
    .sort((a, b) => a - b);
  if (!measured.length) return 0;
  return measured[Math.min(measured.length - 1, Math.ceil(measured.length * 0.9) - 1)] / 1000;
}

export function leadSettingsFromRows(rows: SettingRow[]): LeadSettings {
  return {
    batchSize: Math.max(1, Math.floor(numberSetting(rows, "video_automation_batch_size", DEFAULTS.batchSize))),
    repairDelayMinutes: numberSetting(rows, "video_automation_repair_delay_minutes", DEFAULTS.repairDelayMinutes),
    marginMinutes: numberSetting(rows, "video_automation_lead_margin_minutes", DEFAULTS.marginMinutes),
  };
}

export function deriveLeadFromSettingRows(input: {
  settings: SettingRow[];
  /** render_duration_ms values, newest first; the first LEAD_MEASUREMENT_WINDOW are used. */
  renderDurationsMs: Array<number | string | null | undefined>;
}): PublishLead & { measuredP90Seconds: number; usedP90Seconds: number; settings: LeadSettings } {
  const settings = leadSettingsFromRows(input.settings);
  const measuredP90Seconds = measuredRenderP90Seconds(input.renderDurationsMs.slice(0, LEAD_MEASUREMENT_WINDOW));
  // A quiet queue falls back to the stored estimate, and only then to the constant: a lead built on a
  // remembered number is still better than one built on nothing, as long as it says which it used.
  const storedP90Seconds = numberSetting(input.settings, "video_automation_render_p90_seconds", DEFAULTS.renderP90Seconds);
  // The seconds the terms were actually built from, after the floor: the screen prints this beside the
  // term, so the equation and the minute figure can never disagree.
  const usedP90Seconds = Math.max(MIN_RENDER_P90_SECONDS, measuredP90Seconds || storedP90Seconds);
  const lead = derivePublishLead({
    rendersPerSlot: settings.batchSize,
    renderP90Seconds: measuredP90Seconds || storedP90Seconds,
    repairDelayMinutes: settings.repairDelayMinutes,
    marginMinutes: settings.marginMinutes,
  });
  return { ...lead, measuredP90Seconds, usedP90Seconds, settings };
}
