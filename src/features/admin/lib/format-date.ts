// One way to write a date in the admin.
//
// `new Date(value).toLocaleString("ar-EG-u-nu-latn")` renders in the runtime's own timezone: the
// server formats in UTC and the browser re-formats in the reader's zone on hydration, the two
// strings differ, and React reports a hydration mismatch (#418/#419). The reader then sees a
// control behave differently after the client takes over. Pinning the zone makes both sides
// produce the same text, and it makes the admin say the time in the zone the project runs on.
export const ADMIN_TIME_ZONE = "Africa/Cairo";
const LOCALE = "ar-EG-u-nu-latn";

export function formatAdminDateTime(value: string | number | Date | null | undefined): string {
  if (!value) return "—";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(LOCALE, {
    dateStyle: "short",
    timeStyle: "medium",
    timeZone: ADMIN_TIME_ZONE,
  }).format(date);
}

export function formatAdminDate(value: string | number | Date | null | undefined): string {
  if (!value) return "—";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(LOCALE, { dateStyle: "short", timeZone: ADMIN_TIME_ZONE }).format(date);
}
