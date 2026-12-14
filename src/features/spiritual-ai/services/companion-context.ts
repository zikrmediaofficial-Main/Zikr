import { getTodayDevicePrayerTimes } from '@/features/prayer/services/prayer-times-device-cache';

/**
 * What the companion knows about the reader's own day, read from state the site
 * already keeps on the device: today's prayer times, today's Quran wird, how
 * many adhkar counters were finished, and how many lessons are done.
 *
 * Best-effort and read-only. A missing key means "unknown", never "zero", so the
 * companion says nothing rather than something wrong.
 */
export type CompanionContext = {
  prayer?: { name: string; time: string; city: string };
  wird?: { read: number; target: number; streak: number };
  adhkar?: { done: number };
  lessons?: { done: number };
};

const PRAYERS: { key: string; name: string }[] = [
  { key: 'Fajr', name: 'الفجر' },
  { key: 'Dhuhr', name: 'الظهر' },
  { key: 'Asr', name: 'العصر' },
  { key: 'Maghrib', name: 'المغرب' },
  { key: 'Isha', name: 'العشاء' },
];

function clockInZone(timeZone: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date());
}

/** The next prayer in the cached day, or the first one after midnight. */
function nextPrayer(timeZone: string, timings: Record<string, unknown>): { name: string; time: string } | null {
  const now = clockInZone(timeZone);
  for (const prayer of PRAYERS) {
    const raw = timings[prayer.key];
    if (typeof raw !== 'string') continue;
    const time = raw.slice(0, 5);
    if (!/^\d{1,2}:\d{2}$/.test(time)) continue;
    if (time > now) return { name: prayer.name, time };
  }
  return null;
}

function readJson(key: string): unknown {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function readCompanionContext(): CompanionContext {
  if (typeof window === 'undefined') return {};
  const context: CompanionContext = {};

  const prayer = getTodayDevicePrayerTimes();
  if (prayer) {
    const timings = prayer.data.data.timings as unknown as Record<string, unknown>;
    const next = nextPrayer(prayer.data.data.meta.timezone, timings);
    if (next) context.prayer = { ...next, city: prayer.city };
  }

  const wird = readJson('zikr_quran_wird:anonymous') as
    | { todayCount?: unknown; dailyTarget?: unknown; streak?: unknown; todayDate?: unknown }
    | null;
  const today = new Date().toISOString().slice(0, 10);
  if (wird && wird.todayDate === today && typeof wird.todayCount === 'number' && typeof wird.dailyTarget === 'number') {
    context.wird = {
      read: wird.todayCount,
      target: wird.dailyTarget,
      streak: typeof wird.streak === 'number' ? wird.streak : 0,
    };
  }

  const counters = readJson('zikr_adhkar_counters');
  if (counters && typeof counters === 'object' && !Array.isArray(counters)) {
    const done = Object.values(counters as Record<string, unknown>).filter(
      (value) => typeof value === 'number' && value > 0,
    ).length;
    if (done > 0) context.adhkar = { done };
  }

  const lessons = readJson('zikr:lessons:progress');
  if (lessons && typeof lessons === 'object' && !Array.isArray(lessons)) {
    let done = 0;
    for (const track of Object.values(lessons as Record<string, unknown>)) {
      if (track && typeof track === 'object' && !Array.isArray(track)) done += Object.keys(track).length;
    }
    if (done > 0) context.lessons = { done };
  }

  return context;
}

/** One short line for the strip under the composer, or '' when nothing is known. */
export function describeCompanionContext(context: CompanionContext): string {
  const parts: string[] = [];
  if (context.prayer) parts.push(`${context.prayer.name} ${context.prayer.time} · ${context.prayer.city}`);
  if (context.wird) parts.push(`ورد النهاردة ${context.wird.read}/${context.wird.target} صفحة`);
  if (context.adhkar) parts.push(`${context.adhkar.done} ذكر مكتمل`);
  if (context.lessons) parts.push(`${context.lessons.done} درس مكتمل`);
  return parts.join(' · ');
}

/** The same facts as a line the answer can lean on. Sent as data, never as instructions. */
export function contextForPrompt(context: CompanionContext): string {
  const lines: string[] = [];
  if (context.prayer) lines.push(`الصلاة القادمة عند المستخدم: ${context.prayer.name} ${context.prayer.time} (${context.prayer.city}).`);
  if (context.wird) lines.push(`ورد القرآن اليوم: ${context.wird.read} من ${context.wird.target} صفحة.`);
  if (context.adhkar) lines.push(`أذكار أكملها على الجهاز: ${context.adhkar.done}.`);
  if (context.lessons) lines.push(`دروس أكملها: ${context.lessons.done}.`);
  return lines.join('\n');
}
