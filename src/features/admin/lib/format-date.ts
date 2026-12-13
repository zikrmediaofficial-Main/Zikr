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
  return new Intl.DateTimeFormat(locale, { ...base, ...rest }).format(date);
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
