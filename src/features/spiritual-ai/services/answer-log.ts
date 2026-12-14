/**
 * A log of the answers the companion gave on this device, with the reader's own
 * verdict on each one.
 *
 * It exists so an answer that was wrong or unhelpful can be found again instead
 * of vanishing into the scroll: every entry keeps the question, the type, the
 * sources the answer used, and — once the reader taps — «مفيد» or «مش مفيد».
 * Nothing leaves the device; the weekly review of the unhelpful ones needs the
 * account-side table that is still to come.
 */
export type AnswerRating = 'useful' | 'not-useful';

export type AnswerLogEntry = {
  id: string;
  at: number;
  question: string;
  type: string;
  /** First line of the answer, so the log stays readable. */
  summary: string;
  /** References the answer cited. */
  sources: string[];
  confidence?: string;
  /** Why the model did not compose this answer, when it did not (no key, quota, auth...). */
  modelError?: string;
  rating?: AnswerRating;
};

const STORAGE_KEY = 'zikr-companion-answer-log-v1';
const MAX_ENTRIES = 100;

function read(): AnswerLogEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((entry): entry is AnswerLogEntry => {
      if (!entry || typeof entry !== 'object') return false;
      const row = entry as Record<string, unknown>;
      return (
        typeof row.id === 'string' &&
        typeof row.at === 'number' &&
        typeof row.question === 'string' &&
        typeof row.summary === 'string' &&
        Array.isArray(row.sources)
      );
    });
  } catch {
    return [];
  }
}

function write(entries: AnswerLogEntry[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(entries.slice(0, MAX_ENTRIES)));
  } catch {
    // A full or blocked store must not break the conversation.
  }
}

export function readAnswerLog(): AnswerLogEntry[] {
  return read();
}

export function logAnswer(entry: Omit<AnswerLogEntry, 'id' | 'at'>): AnswerLogEntry[] {
  const row: AnswerLogEntry = {
    ...entry,
    id: `a-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    at: Date.now(),
  };
  const next = [row, ...read()].slice(0, MAX_ENTRIES);
  write(next);
  return next;
}

export function rateAnswer(id: string, rating: AnswerRating): AnswerLogEntry[] {
  const next = read().map((entry) => (entry.id === id ? { ...entry, rating } : entry));
  write(next);
  return next;
}

export function clearAnswerLog(): AnswerLogEntry[] {
  write([]);
  return [];
}
