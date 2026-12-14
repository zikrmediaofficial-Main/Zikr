"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  PRAYER_MARKS_STORAGE_KEY,
  computeStreak,
  dayKey,
  isMarked,
  marksForDay,
  mergeMarksStates,
  normalizeMarksState,
  togglePrayerMark,
  type PrayerKey,
  type PrayerMarksState,
} from "@/features/prayer/services/prayer-marks";

function readStoredState(): PrayerMarksState {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(PRAYER_MARKS_STORAGE_KEY);
    return raw ? normalizeMarksState(JSON.parse(raw)) : {};
  } catch {
    return {};
  }
}

function writeStoredState(state: PrayerMarksState) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PRAYER_MARKS_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // A full or blocked storage quota must not break the prayer page; the mark stays in memory
    // for this visit and the next write will try again.
  }
}

/**
 * Today's prayer marks, held on the device.
 *
 * `ready` is false until the first read from storage lands, so the tracker can render its
 * empty shell instead of flashing "nothing marked" on someone who has a streak.
 */
export function usePrayerMarks(timeZone?: string) {
  const [state, setState] = useState<PrayerMarksState>({});
  const [ready, setReady] = useState(false);
  const [today, setToday] = useState<string>(() => dayKey(new Date(), timeZone));

  useEffect(() => {
    const stored = readStoredState();
    // Merge rather than replace: another tab may have marked something between render and now.
    setState((current) => mergeMarksStates(current, stored));
    setReady(true);
  }, []);

  // A session that spans midnight (or a timezone change) moves "today" with the clock.
  useEffect(() => {
    const tick = () => setToday(dayKey(new Date(), timeZone));
    tick();
    const timer = window.setInterval(tick, 60_000);
    return () => window.clearInterval(timer);
  }, [timeZone]);

  const toggle = useCallback(
    (prayer: PrayerKey) => {
      setState((current) => {
        const next = togglePrayerMark(current, dayKey(new Date(), timeZone), prayer);
        writeStoredState(next);
        return next;
      });
    },
    [timeZone],
  );

  const streak = useMemo(() => computeStreak(state, today), [state, today]);
  const todayMarks = useMemo(() => marksForDay(state, today), [state, today]);

  const marked = useCallback((prayer: PrayerKey) => isMarked(state, today, prayer), [state, today]);

  /**
   * Merge marks that came back from a saved file. Union rather than replace: a user who restores
   * an old copy after marking today must not lose today.
   */
  const importMarks = useCallback((incoming: PrayerMarksState) => {
    setState((current) => {
      const next = mergeMarksStates(current, normalizeMarksState(incoming));
      writeStoredState(next);
      return next;
    });
  }, []);

  const daysMarked = useMemo(() => Object.keys(state).length, [state]);

  return { state, ready, today, todayMarks, streak, marked, toggle, importMarks, daysMarked };
}
