// One way to write a date in the admin.
//
// `new Date(value).toLocaleString("ar-EG-u-nu-latn")` renders in the runtime's own timezone: the
// server formats in UTC and the browser re-formats in the reader's zone on hydration, the two
// strings differ, and React reports a hydration mismatch (#418/#419). The reader then sees a
// control behave differently after the client takes over. Pinning the zone makes both sides
// produce the same text, and it makes the admin say the time in the zone the project runs on.
export const ADMIN_TIME_ZONE = "Africa/Cairo";
const DEFAULT_LOCALE = "ar-EG-u-nu-latn";

type AdminDateFormatOptions = Intl.DateTimeFormatOptions & { locale?: string };

// A style and an explicit component cannot both be given: Intl throws "Invalid option : option"
// and the whole page fails to render. Two screens passed `weekday` and `timeZone` alongside the
// default `dateStyle`, which crashed the analytics dashboard on its first row. So when a caller
// names the parts it wants, the parts win and the styles step aside.
const COMPONENT_KEYS = [
  "weekday",
  "era",
  "year",
  "month",
  "day",
  "dayPeriod",
  "hour",
  "minute",
  "second",
  "fractionalSecondDigits",
  "timeZoneName",
] as const;

/**
 * Building a formatter is the expensive half of formatting a date - far dearer than formatting with
 * one - and the panel calls these helpers from inside row loops, so a table of two hundred rows built
 * two hundred formatters. One per locale-and-options shape is built instead and reused.
 *
 * The key is the locale plus the resolved options, which are literals written in the panel rather than
 * per-row values, so the cache settles at a handful of entries. It is still bounded: a caller that
 * passed row-derived options would otherwise grow it without limit.
 */
const FORMATTER_CACHE_LIMIT = 64;
const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(locale: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `${locale}|${JSON.stringify(options)}`;
  const cached = formatters.get(key);
  if (cached) return cached;
  const built = new Intl.DateTimeFormat(locale, options);
  if (formatters.size >= FORMATTER_CACHE_LIMIT) formatters.clear();
  formatters.set(key, built);
  return built;
}

function format(
  value: string | number | Date | null | undefined,
  fallback: Intl.DateTimeFormatOptions,
  options?: AdminDateFormatOptions,
): string {
  if (!value) return "—";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  const { locale = DEFAULT_LOCALE, ...rest } = options ?? {};
  const namesComponents = COMPONENT_KEYS.some((key) => rest[key] !== undefined);
  const base = namesComponents ? { timeZone: ADMIN_TIME_ZONE } : { timeZone: ADMIN_TIME_ZONE, ...fallback };
  return formatterFor(locale, { ...base, ...rest }).format(date);
}

export function formatAdminDateTime(
  value: string | number | Date | null | undefined,
  options?: AdminDateFormatOptions,
): string {
  return format(value, { dateStyle: "short", timeStyle: "medium" }, options);
}

export function formatAdminDate(
  value: string | number | Date | null | undefined,
  options?: AdminDateFormatOptions,
): string {
  return format(value, { dateStyle: "short" }, options);
}

export function formatAdminTime(
  value: string | number | Date | null | undefined,
  options?: AdminDateFormatOptions,
): string {
  return format(value, { timeStyle: "medium" }, options);
}
