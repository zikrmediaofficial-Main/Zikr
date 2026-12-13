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

function format(
  value: string | number | Date | null | undefined,
  fallback: Intl.DateTimeFormatOptions,
  options?: AdminDateFormatOptions,
): string {
  if (!value) return "—";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  const { locale = DEFAULT_LOCALE, ...rest } = options ?? {};
  return new Intl.DateTimeFormat(locale, { timeZone: ADMIN_TIME_ZONE, ...fallback, ...rest }).format(date);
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
