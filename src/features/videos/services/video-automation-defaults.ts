/**
 * تشغيل الأتمتة — which programme the automatic run produces, how often promo videos go
 * out, in which timezone, and the social publish cutoff.
 *
 * Stored in admin_settings (key `video_automation_defaults`) and read by the
 * background-jobs runner, which writes the values into the environment the worker
 * already reads. The environment stays the fallback for a deployment that sets these
 * itself, so a row only ever expresses a deliberate choice.
 */

/**
 * The cap on the weekly promo target an operator may store.
 *
 * It used to come from the promo concept module, which is gone (19 Dec 2026): promos are rendered
 * from the library now, so nothing seeds a weekly promo request. The cap stays because the stored
 * row still carries the field and a value above it must still be refused rather than stored.
 */
export const MAX_WEEKLY_PROMO_VIDEO_TARGET = 2;

/** The two programmes the worker actually implements; anything else produces nothing. */
export const VIDEO_AUTOMATION_PROGRAMS = ["all-types", "quran-adhkar-series"] as const;
export type VideoAutomationProgram = (typeof VIDEO_AUTOMATION_PROGRAMS)[number];

export type VideoAutomationDefaults = {
  program: VideoAutomationProgram;
  promoWeeklyTarget: number;
  promoTimeZone: string;
  /** ISO instant; null means the deployment default is used. */
  socialPublishAfter: string | null;
};

export function isKnownVideoAutomationProgram(value: unknown): value is VideoAutomationProgram {
  return typeof value === "string" && (VIDEO_AUTOMATION_PROGRAMS as readonly string[]).includes(value);
}

function isKnownTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/**
 * Validates a stored row. A programme the worker does not implement is refused rather
 * than stored, because an unknown value silently produces no videos at all.
 */
export function parseVideoAutomationDefaults(value: unknown): VideoAutomationDefaults | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;

  const program = isKnownVideoAutomationProgram(record.program) ? record.program : null;
  if (!program) return null;

  const rawTarget = record.promoWeeklyTarget;
  const target =
    typeof rawTarget === "number" && Number.isFinite(rawTarget)
      ? Math.min(MAX_WEEKLY_PROMO_VIDEO_TARGET, Math.max(0, Math.floor(rawTarget)))
      : null;
  if (target === null) return null;

  const rawTimeZone = typeof record.promoTimeZone === "string" ? record.promoTimeZone.trim() : "";
  if (!rawTimeZone || !isKnownTimeZone(rawTimeZone)) return null;

  let socialPublishAfter: string | null = null;
  if (typeof record.socialPublishAfter === "string" && record.socialPublishAfter.trim()) {
    const parsed = new Date(record.socialPublishAfter.trim());
    if (!Number.isFinite(parsed.getTime())) return null;
    socialPublishAfter = parsed.toISOString();
  }

  return { program, promoWeeklyTarget: target, promoTimeZone: rawTimeZone, socialPublishAfter };
}

/** The environment value the worker compares against for the series programme. */
export function videoAutomationProgramEnv(program: VideoAutomationProgram): string {
  return program;
}
