/**
 * Plan engine: turns a target and a pace into a day-by-day schedule.
 *
 * One engine serves every plan the site offers: a juz, a surah, a verse range,
 * a full khatm, a daily wird (a fixed amount every day), and the children's
 * plans (which differ only in pace and look).
 */
export type PlanTarget =
  | { kind: "juz"; juz: number }
  | { kind: "surah"; surah: number; ayahs: number }
  | { kind: "range"; surah: number; from: number; to: number }
  | { kind: "khatm" }
  /** Daily wird: a fixed number of mushaf pages every day, wrapping at 604. */
  | { kind: "wird"; perDay: number };

export type PlanPace =
  | { kind: "pages_per_day"; pages: number }
  | { kind: "ayahs_per_day"; ayahs: number }
  | { kind: "days"; days: number };

export type PlanDay = {
  index: number;
  date: string;
  amount: number;
  unit: "page" | "ayah";
  /** Human label such as "الجزء ٣ · صفحة ٤٢". */
  label: string;
  /** First mushaf page of the day, when the plan counts pages. */
  page?: number;
  /** True on the day that revisits what the days before it covered. */
  review?: boolean;
};

/** Arabic-Indic digits, so a plan's labels read like the rest of the page. */
export function arabicDigits(value: number | string): string {
  const digits = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];
  return String(value).replace(/\d/g, (digit) => digits[Number(digit)]);
}

export const TOTAL_PAGES = 604;
export const TOTAL_AYAHS = 6236;
const AYAHS_PER_PAGE = TOTAL_AYAHS / TOTAL_PAGES;

function addDays(start: string, offset: number): string {
  const date = new Date(`${start}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

function amountOfTarget(target: PlanTarget): { amount: number; unit: "page" | "ayah" } {
  switch (target.kind) {
    case "juz":
      if (!Number.isInteger(target.juz) || target.juz < 1 || target.juz > 30) throw new Error("juz must be 1..30");
      return { amount: 20, unit: "page" };
    case "surah":
      if (target.ayahs < 1) throw new Error("surah must have ayahs");
      return { amount: target.ayahs, unit: "ayah" };
    case "range":
      if (target.from < 1 || target.to < target.from) throw new Error("invalid verse range");
      return { amount: target.to - target.from + 1, unit: "ayah" };
    case "khatm":
      return { amount: TOTAL_PAGES, unit: "page" };
    case "wird":
      // A wird has no fixed total; generatePlan routes it to generateWird first.
      throw new Error("a wird has no fixed total");
  }
}

export type PlanOptions = {
  /** Memorised plans get a review day after every N content days. */
  reviewEveryDays?: number;
};

export function generatePlan(target: PlanTarget, pace: PlanPace, startDate: string, options: PlanOptions = {}): PlanDay[] {
  if (target.kind === "wird") return generateWird(target.perDay, pace, startDate);
  const days = buildContentDays(target, pace, startDate);
  return options.reviewEveryDays ? insertReviewDays(days, startDate, options.reviewEveryDays) : days;
}

function buildContentDays(target: PlanTarget, pace: PlanPace, startDate: string): PlanDay[] {
  const { amount, unit } = amountOfTarget(target);
  let perDay: number;
  let days: number;

  let balanced: number[] | null = null;
  if (pace.kind === "days") {
    if (pace.days < 1) throw new Error("days must be positive");
    days = Math.min(pace.days, amount);
    // Spread the target over exactly the requested number of days: every day
    // gets floor(amount/days) and the first days take one extra until the
    // remainder is used up.
    const base = Math.floor(amount / days);
    const remainder = amount - base * days;
    balanced = Array.from({ length: days }, (_, index) => base + (index < remainder ? 1 : 0));
    perDay = base + 1;
  } else if (pace.kind === "pages_per_day") {
    if (pace.pages < 1) throw new Error("pages per day must be positive");
    perDay = unit === "page" ? pace.pages : Math.round(pace.pages * AYAHS_PER_PAGE);
    days = Math.ceil(amount / perDay);
  } else {
    if (pace.ayahs < 1) throw new Error("ayahs per day must be positive");
    perDay = unit === "ayah" ? pace.ayahs : Math.max(1, Math.round(pace.ayahs / AYAHS_PER_PAGE));
    days = Math.ceil(amount / perDay);
  }

  if (!Number.isFinite(days) || days < 1) throw new Error("plan has no days");
  const out: PlanDay[] = [];
  let done = 0;
  for (let index = 0; index < days; index += 1) {
    const take = balanced ? balanced[index] : Math.min(perDay, amount - done);
    if (take <= 0) break;
    done += take;
    out.push({
      index: index + 1,
      date: addDays(startDate, index),
      amount: take,
      unit,
      label: labelFor(target, done - take, take, unit),
      ...(unit === "page" ? { page: pageFor(target, done - take) } : {}),
    });
  }
  return out;
}

/**
 * Memorisation is lost without going back over it, so a plan that is memorised
 * (not read) gets a review day after every N content days. The review day
 * repeats the same material, so it takes the same unit and the summed amount,
 * and every date after it moves by one day.
 */
function insertReviewDays(days: PlanDay[], startDate: string, every: number): PlanDay[] {
  if (!Number.isInteger(every) || every < 2 || days.length <= every) return days;
  const out: PlanDay[] = [];
  let sinceReview = 0;
  let spanStart = 0;
  for (let index = 0; index < days.length; index += 1) {
    const day = days[index];
    out.push(day);
    sinceReview += 1;
    if (sinceReview < every || index === days.length - 1) continue;
    const span = days.slice(spanStart, index + 1);
    const first = span[0];
    const last = span[span.length - 1];
    out.push({
      index: 0,
      date: "",
      amount: span.reduce((sum, row) => sum + row.amount, 0),
      unit: day.unit,
      label: `مراجعة ${arabicDigits(span.length)} أيام: ${first.label} ← ${last.label}`,
      ...(first.page ? { page: first.page } : {}),
      review: true,
    });
    sinceReview = 0;
    spanStart = index + 1;
  }
  return out.map((day, index) => ({ ...day, index: index + 1, date: addDays(startDate, index) }));
}

/**
 * A daily wird: the same amount every day, no finish line. It walks the mushaf
 * from page one and starts a new round after 604 instead of stopping, and a day
 * that would run past the end is shortened to the last page.
 */
function generateWird(perDay: number, pace: PlanPace, startDate: string): PlanDay[] {
  if (!Number.isInteger(perDay) || perDay < 1 || perDay > 20) throw new Error("wird must be 1..20 pages");
  const days = pace.kind === "days" ? pace.days : pace.kind === "pages_per_day" ? Math.floor(TOTAL_PAGES / perDay) : 30;
  if (!Number.isInteger(days) || days < 1) throw new Error("days must be positive");
  const out: PlanDay[] = [];
  // The cursor counts pages actually read, not days times amount: the day that
  // is shortened at the end of a round would otherwise push the next round
  // forward by the pages it did not take.
  let cursor = 0;
  for (let index = 0; index < days; index += 1) {
    const from = (cursor % TOTAL_PAGES) + 1;
    const take = Math.min(perDay, TOTAL_PAGES - from + 1);
    const round = Math.floor(cursor / TOTAL_PAGES) + 1;
    out.push({
      index: index + 1,
      date: addDays(startDate, index),
      amount: take,
      unit: "page",
      label: `صفحة ${arabicDigits(from)}–${arabicDigits(from + take - 1)}${round > 1 ? ` · دورة ${arabicDigits(round)}` : ""}`,
      page: from,
    });
    cursor += take;
  }
  return out;
}

/** First page of a page-counted day, so the reader can open it. */
export function pageFor(target: PlanTarget, offset: number): number {
  if (target.kind === "juz") return (target.juz - 1) * 20 + 1 + offset;
  return offset + 1;
}

function labelFor(target: PlanTarget, offset: number, take: number, unit: "page" | "ayah"): string {
  if (unit === "page") {
    const from = offset + 1;
    const to = offset + take;
    if (target.kind === "juz") {
      const juzStart = (target.juz - 1) * 20 + 1;
      return `الجزء ${arabicDigits(target.juz)} · صفحة ${arabicDigits(juzStart + offset)}–${arabicDigits(juzStart + offset + take - 1)}`;
    }
    return `صفحة ${arabicDigits(from)}–${arabicDigits(to)}`;
  }
  const from = offset + 1;
  const to = offset + take;
  if (target.kind === "surah" || target.kind === "range") {
    const base = target.kind === "range" ? target.from - 1 : 0;
    return `الآيات ${arabicDigits(base + from)}–${arabicDigits(base + to)}`;
  }
  return `الآيات ${arabicDigits(from)}–${arabicDigits(to)}`;
}

/** The day the user is on now, with everything before it either done or carried over. */
export function nextDay(days: PlanDay[], completed: number[], today: string): PlanDay | null {
  const done = new Set(completed);
  const missed = days.filter((day) => day.date < today && !done.has(day.index));
  const upcoming = days.find((day) => day.date >= today);
  if (!upcoming) return null;
  if (!missed.length) return upcoming;
  return { ...upcoming, amount: upcoming.amount + missed.reduce((sum, day) => sum + day.amount, 0), label: `${upcoming.label} + ${arabicDigits(missed.length)} يوم مرحّل` };
}
