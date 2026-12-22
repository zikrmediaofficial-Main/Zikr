/**
 * The shape of one video type's settings row, and the rules its writer must obey.
 *
 * Kept apart from the page and the route so both can be tested without a database: the screen sends a patch,
 * the route parses it with this, and a test proves that what the screen can send is what the route accepts.
 * A parser that lives inside a route handler is a parser nothing can check.
 *
 * The wiring map is the part worth reading twice. He asked for one surface that sets the plan, the
 * background, the template and both sets of times, and half of those are read by the factory today while
 * half are stored for the step that will read them. A screen that renders a stored value exactly like a
 * working one is a screen that lies by layout, so every control carries its own state and the page prints
 * it next to the field rather than in a footnote.
 */

export const TYPE_PLAN_KINDS = ["khatmah", "series", "library", "manual"] as const;
export type TypePlanKind = (typeof TYPE_PLAN_KINDS)[number];

export const PLAN_KIND_LABELS_AR: Record<TypePlanKind, string> = {
  khatmah: "خطة الختمة (المصحف كله بالترتيب)",
  series: "سلاسل الاستوديو",
  library: "مكتبة المحتوى الموجودة",
  manual: "يدوي — يوفّرها شخص",
};

/** The plate families the background store actually holds (src/features/videos/data/background-store.json). */
export const BACKGROUND_FAMILIES = ["painted", "paper-cut", "clay", "ink-wash", "kids", "shadow"] as const;
export type BackgroundFamily = (typeof BACKGROUND_FAMILIES)[number];

export const BACKGROUND_FAMILY_LABELS_AR: Record<BackgroundFamily, string> = {
  painted: "مرسومة",
  "paper-cut": "قصاصات ورق",
  clay: "صلصال",
  "ink-wash": "حبر مائي",
  kids: "أطفال",
  shadow: "ظلال",
};

export const PUBLISH_PLATFORMS = ["site", "youtube", "facebook", "tiktok", "instagram"] as const;
export type PublishPlatform = (typeof PUBLISH_PLATFORMS)[number];

/** One publish time for a type, on the weekdays it runs. Stored as one row per weekday. */
export type TypePublishTime = {
  /** `HH:MM` in the studio timezone. */
  time: string;
  /** 0 = Sunday .. 6 = Saturday, the encoding video_publish_slots and studio_publish_slots both use. */
  weekdays: number[];
  platforms: PublishPlatform[];
};

export type TypeSettingsPatch = {
  active?: boolean;
  planKind?: TypePlanKind;
  planRef?: string | null;
  templateSlug?: string | null;
  backgroundFamily?: BackgroundFamily | null;
  generationLeadMinutes?: number;
  dailyTarget?: number | null;
  platforms?: PublishPlatform[];
  publishTimes?: TypePublishTime[];
};

export type ParsedPatch = { ok: true; patch: TypeSettingsPatch } | { ok: false; errorAr: string };

const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

/**
 * Reads a patch from the screen, and refuses anything it cannot store.
 *
 * Only the keys present are touched: a patch that omits the template leaves the stored template alone, so a
 * screen that saves one field cannot silently clear four. An unknown plan kind or a time that is not `HH:MM`
 * is an error rather than a coerced default, because a schedule that quietly became midnight is worse than a
 * save that refused.
 */
export function parseTypeSettingsPatch(body: unknown): ParsedPatch {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, errorAr: "تعذر قراءة الطلب." };
  }
  const row = body as Record<string, unknown>;
  const patch: TypeSettingsPatch = {};

  if ("active" in row) {
    if (typeof row.active !== "boolean") return { ok: false, errorAr: "حالة التشغيل يجب أن تكون نعم أو لا." };
    patch.active = row.active;
  }

  if ("planKind" in row) {
    const kind = asString(row.planKind);
    if (!kind || !TYPE_PLAN_KINDS.includes(kind as TypePlanKind)) {
      return { ok: false, errorAr: "نوع الخطة غير معروف." };
    }
    patch.planKind = kind as TypePlanKind;
  }

  if ("planRef" in row) {
    patch.planRef = asString(row.planRef);
  }

  if ("templateSlug" in row) {
    patch.templateSlug = asString(row.templateSlug);
  }

  if ("backgroundFamily" in row) {
    const family = asString(row.backgroundFamily);
    if (family && !BACKGROUND_FAMILIES.includes(family as BackgroundFamily)) {
      return { ok: false, errorAr: "عائلة الخلفية غير معروفة." };
    }
    patch.backgroundFamily = (family as BackgroundFamily | null) ?? null;
  }

  if ("generationLeadMinutes" in row) {
    const value = row.generationLeadMinutes;
    if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 1440) {
      return { ok: false, errorAr: "مهلة التوليد يجب أن تكون دقائق بين ٠ و ١٤٤٠." };
    }
    patch.generationLeadMinutes = value;
  }

  if ("dailyTarget" in row) {
    const value = row.dailyTarget;
    if (value === null) {
      patch.dailyTarget = null;
    } else if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 100) {
      return { ok: false, errorAr: "الهدف اليومي يجب أن يكون بين ٠ و ١٠٠، أو فراغًا ليرث الهدف العام." };
    } else {
      patch.dailyTarget = value;
    }
  }

  if ("platforms" in row) {
    const parsed = parsePlatforms(row.platforms);
    if (!parsed) return { ok: false, errorAr: "منصة غير معروفة." };
    patch.platforms = parsed;
  }

  if ("publishTimes" in row) {
    const parsed = parsePublishTimes(row.publishTimes);
    if (!parsed) return { ok: false, errorAr: "وقت نشر غير صالح. الوقت بصيغة HH:MM والأيام من ٠ إلى ٦." };
    patch.publishTimes = parsed;
  }

  if (Object.keys(patch).length === 0) {
    return { ok: false, errorAr: "لا يوجد ما يُحفظ." };
  }
  return { ok: true, patch };
}

function parsePlatforms(value: unknown): PublishPlatform[] | null {
  if (!Array.isArray(value)) return null;
  const seen = new Set<PublishPlatform>();
  for (const entry of value) {
    const platform = asString(entry);
    if (!platform || !PUBLISH_PLATFORMS.includes(platform as PublishPlatform)) return null;
    seen.add(platform as PublishPlatform);
  }
  return [...seen];
}

function parsePublishTimes(value: unknown): TypePublishTime[] | null {
  if (!Array.isArray(value)) return null;
  const times: TypePublishTime[] = [];
  const seen = new Set<string>();
  for (const entry of value) {
    if (!entry || typeof entry !== "object") return null;
    const row = entry as Record<string, unknown>;
    const time = asString(row.time);
    if (!time || !TIME_PATTERN.test(time)) return null;
    const weekdays = Array.isArray(row.weekdays) ? row.weekdays : [];
    const days = new Set<number>();
    for (const day of weekdays) {
      if (typeof day !== "number" || !Number.isInteger(day) || day < 0 || day > 6) return null;
      days.add(day);
    }
    if (days.size === 0) return null;
    const platforms = parsePlatforms(row.platforms ?? []);
    if (!platforms) return null;
    const key = `${time}|${[...days].sort((a, b) => a - b).join(",")}`;
    if (seen.has(key)) return null;
    seen.add(key);
    times.push({ time, weekdays: [...days].sort((a, b) => a - b), platforms });
  }
  return times.sort((a, b) => a.time.localeCompare(b.time));
}

/** `HH:MM` as minutes from midnight, the encoding both slot tables store. */
export function minutesOfDay(time: string): number | null {
  const match = TIME_PATTERN.exec(time.trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

/** Minutes from midnight back to `HH:MM`, and the time the generation has to start at. */
export function clockLabel(minuteOfDay: number): string {
  const normalized = ((minuteOfDay % 1440) + 1440) % 1440;
  return `${String(Math.floor(normalized / 60)).padStart(2, "0")}:${String(normalized % 60).padStart(2, "0")}`;
}

export function generationStartFor(publishTime: string, leadMinutes: number): string | null {
  const minute = minutesOfDay(publishTime);
  if (minute === null) return null;
  return clockLabel(minute - leadMinutes);
}

/** One row per weekday, which is how studio_publish_slots stores a repeating time. */
export function publishTimeRows(
  typeSlug: string,
  times: readonly TypePublishTime[],
  timezone = "Africa/Cairo",
): Array<{ type_slug: string; weekday: number; time_local: string; timezone: string; platforms: string[]; active: boolean }> {
  const rows: Array<{ type_slug: string; weekday: number; time_local: string; timezone: string; platforms: string[]; active: boolean }> = [];
  for (const time of times) {
    for (const weekday of time.weekdays) {
      rows.push({
        type_slug: typeSlug,
        weekday,
        time_local: `${time.time}:00`,
        timezone,
        platforms: time.platforms,
        active: true,
      });
    }
  }
  return rows;
}

/** Rows back into the shape the screen edits: one entry per time, with the weekdays it runs on. */
export function publishTimesFromRows(
  rows: ReadonlyArray<{ time_local?: string | null; weekday?: number | null; platforms?: string[] | null }>,
): TypePublishTime[] {
  const grouped = new Map<string, { time: string; weekdays: Set<number>; platforms: Set<PublishPlatform> }>();
  for (const row of rows) {
    const raw = typeof row.time_local === "string" ? row.time_local.slice(0, 5) : "";
    if (!TIME_PATTERN.test(raw)) continue;
    const entry = grouped.get(raw) ?? { time: raw, weekdays: new Set<number>(), platforms: new Set<PublishPlatform>() };
    if (typeof row.weekday === "number") entry.weekdays.add(row.weekday);
    for (const platform of row.platforms ?? []) {
      if (PUBLISH_PLATFORMS.includes(platform as PublishPlatform)) entry.platforms.add(platform as PublishPlatform);
    }
    grouped.set(raw, entry);
  }
  return [...grouped.values()]
    .map((entry) => ({
      time: entry.time,
      weekdays: [...entry.weekdays].sort((a, b) => a - b),
      platforms: [...entry.platforms],
    }))
    .sort((a, b) => a.time.localeCompare(b.time));
}

export const WEEKDAY_LABELS_AR = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"] as const;

/** `كل يوم` for seven days, otherwise the days named. */
export function weekdaysLabelAr(weekdays: readonly number[]): string {
  if (weekdays.length === 7) return "كل يوم";
  if (weekdays.length === 0) return "لا يوم";
  return weekdays.map((day) => WEEKDAY_LABELS_AR[day] ?? String(day)).join("، ");
}

/**
 * Whether the factory reads a control today.
 *
 * `wired` means something in the pipeline reads this value now. `stored` means the value is kept and shown
 * and nothing reads it yet - which the screen must say out loud, because a control that saves and does
 * nothing is the exact defect this centre exists to avoid.
 */
export type ControlWiring = "wired" | "stored";

export const CONTROL_WIRING: Record<"plan" | "template" | "background" | "generationLead" | "publishTimes" | "dailyTarget", ControlWiring> = {
  // The plan is read: the khatmah row walks quran_khatmah_progress and names the next unit.
  plan: "wired",
  // The worker reads studio_type_settings.template_slug and passes it to selectAutomatedVideoTemplate,
  // which uses it when the slug matches an eligible candidate and ranks as before when it does not.
  template: "wired",
  // The worker now reads studio_type_settings.background_family and passes it to pickFilmSequence, which
  // uses it when it is eligible for the film's topic and falls back to the rotation when it is not.
  background: "wired",
  // The scheduler reads this type's lead and starts its generation that long before the type's publish time.
  // It uses the larger of this number and the lead the queue derives, never the smaller: a type may start
  // earlier than the queue's estimate, but a number typed here must not start a render later than a render
  // needs, which is what leaves a slot with nothing to publish.
  generationLead: "wired",
  // The worker reads studio_publish_slots and publishes a type's film at the time it set, and the scheduler
  // starts that film's generation before it. A type with no times keeps the programme's four minutes.
  publishTimes: "wired",
  // The worker counts the films each type was asked for today from the rows it already reads for the daily
  // quota, and stops a type at its own number. A type with no number keeps the global ceiling, which is
  // unchanged and still caps the whole day.
  dailyTarget: "wired",
};

export const WIRING_LABELS_AR: Record<ControlWiring, string> = {
  wired: "يقرأه المصنع الآن",
  stored: "محفوظ — لا يقرأه المصنع بعد",
};
