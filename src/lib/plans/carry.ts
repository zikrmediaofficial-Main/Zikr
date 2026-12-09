/**
 * Carry-over limit: a missed day piles onto the day after it, and once the pile
 * passes the limit the user set on the plan, the plan closes instead of asking
 * for a wird nobody can catch up on. Kept pure so the rule is testable without
 * a database.
 */

export const DEFAULT_CARRY_LIMIT = 7;

/** The limits the form offers, in carried days. */
export const CARRY_LIMIT_OPTIONS = [3, 5, 7, 10, 14] as const;

export type Backlog = { days: number; amount: number };

/** The limit the user set on their plan, or the default when they never set one. */
export function carryLimitOf(pace: unknown): number {
  const value = (pace as { carryLimit?: unknown } | null)?.carryLimit;
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 60
    ? value
    : DEFAULT_CARRY_LIMIT;
}

/** Every day due before today that is still not done. */
export function planBacklog(
  days: { index: number; date: string; amount: number }[],
  completed: number[],
  today: string,
): Backlog {
  const done = new Set(completed);
  return days.reduce<Backlog>(
    (sum, day) =>
      day.date < today && !done.has(day.index)
        ? { days: sum.days + 1, amount: sum.amount + day.amount }
        : sum,
    { days: 0, amount: 0 },
  );
}

/** The plan closes once the carried days pass the limit, never at the limit itself. */
export function planShouldClose(backlog: Backlog, limit: number): boolean {
  return backlog.days > limit;
}

export type ClosedPlan = {
  title: string;
  doneDays: number;
  totalDays: number;
  backlogDays: number;
  limit: number;
};

/**
 * A plan that closed itself because of its carry limit, read back from what
 * was written onto it at the moment it closed.
 */
export function closedPlanOf(row: { title?: string | null; pace?: unknown } | null): ClosedPlan | null {
  const pace = row?.pace as
    | { closedReason?: unknown; closedBacklogDays?: unknown; closedLimit?: unknown; closedDoneDays?: unknown; closedTotalDays?: unknown }
    | null
    | undefined;
  if (!pace || pace.closedReason !== "carry-limit") return null;
  const number = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : 0);
  return {
    title: row?.title ?? "خطتك",
    doneDays: number(pace.closedDoneDays),
    totalDays: number(pace.closedTotalDays),
    backlogDays: number(pace.closedBacklogDays),
    limit: number(pace.closedLimit),
  };
}
