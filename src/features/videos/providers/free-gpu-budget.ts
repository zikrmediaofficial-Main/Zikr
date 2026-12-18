/**
 * The daily free GPU budget the public Hugging Face Spaces run on.
 *
 * The ZeroGPU free quota is per account per day. A provider that reserves quota and returns
 * nothing is the waste the owner ruled out, and a provider that is told "the budget is spent"
 * stops retrying where a provider that is told "the call failed" starts again. So the count is
 * kept in one row per UTC day, the reservation is a single statement, and the refusal names the
 * budget and the hour it resets.
 *
 * The worker is a fresh process every run, so nothing here may live in memory.
 */
import { supabaseServerAdminRequest } from "@/lib/supabase/admin-rest";

/** Five minutes of GPU a day is the free ZeroGPU quota this account has. */
export const DEFAULT_FREE_GPU_SECONDS_PER_DAY = 300;

/** What one Wan 2.2 call is charged against the day, before the Space reports what it used. */
export const DEFAULT_GPU_SECONDS_PER_WAN_CALL = 120;

export type FreeGpuBudget = {
  /** The UTC day the counter belongs to, as yyyy-mm-dd. */
  day: string;
  secondsReserved: number;
  budgetSeconds: number;
  /** When the counter starts again: the next UTC midnight, as an ISO instant. */
  resetsAt: string;
};

export type FreeGpuReservation =
  | { allowed: true; budget: FreeGpuBudget; message: null }
  | { allowed: false; budget: FreeGpuBudget | null; message: string };

export type FreeGpuBudgetConfig = {
  budgetSeconds: number;
  secondsPerCall: number;
};

function positiveInteger(value: string | undefined, fallback: number) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
}

export function freeGpuBudgetConfig(env: NodeJS.ProcessEnv = process.env): FreeGpuBudgetConfig {
  return {
    budgetSeconds: positiveInteger(env.HF_FREE_GPU_SECONDS_PER_DAY, DEFAULT_FREE_GPU_SECONDS_PER_DAY),
    secondsPerCall: positiveInteger(env.HF_WAN_GPU_SECONDS_PER_CALL, DEFAULT_GPU_SECONDS_PER_WAN_CALL),
  };
}

/** The UTC day a moment belongs to. Exported so a test can pin the day without a clock. */
export function freeGpuBudgetDay(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** The sentence the panel shows and the refusal carries. Never reworded at a call site. */
export function freeGpuBudgetSpentMessage(resetsAt: string | null): string {
  return "daily free GPU budget spent, resets at " + (resetsAt ?? "the next UTC midnight");
}

function normalizeRow(row: Record<string, unknown> | undefined): FreeGpuBudget | null {
  if (!row) return null;
  const reserved = Number(row.seconds_reserved);
  const budget = Number(row.budget_seconds);
  const day = typeof row.budget_day === "string" ? row.budget_day : typeof row.day === "string" ? row.day : "";
  const resetsAt = typeof row.resets_at === "string" ? row.resets_at : "";
  if (!Number.isFinite(reserved) || !Number.isFinite(budget) || !day) return null;
  return { day, secondsReserved: reserved, budgetSeconds: budget, resetsAt };
}

/**
 * Reserve this call's share of the day before the call is made.
 *
 * One RPC does the increment and the read back, so two workers cannot both see the same number
 * and both decide they have room. A reservation that would overshoot is refused, and the refusal
 * is what the caller returns instead of a provider error.
 */
type AdminRequest = (
  path: string,
  init?: { method?: string; body?: string },
) => Promise<unknown>;

export async function reserveFreeGpuSeconds(
  seconds: number,
  config: FreeGpuBudgetConfig = freeGpuBudgetConfig(),
  request: AdminRequest = supabaseServerAdminRequest as unknown as AdminRequest,
): Promise<FreeGpuReservation> {
  try {
    const rows = (await request(
      "/rest/v1/rpc/reserve_video_free_gpu_seconds",
      {
        method: "POST",
        body: JSON.stringify({ p_seconds: seconds, p_budget_seconds: config.budgetSeconds }),
      },
    )) as Array<Record<string, unknown>>;
    const row = Array.isArray(rows) ? rows[0] : undefined;
    const budget = normalizeRow(row);
    if (!budget || row?.allowed !== true) {
      return {
        allowed: false,
        budget,
        message: freeGpuBudgetSpentMessage(budget?.resetsAt ?? null),
      };
    }
    return { allowed: true, budget, message: null };
  } catch (error) {
    // Fail closed. An uncounted GPU call is the one outcome this counter exists to prevent, so a
    // budget that cannot be read refuses the call and says why instead of spending it blind.
    const reason = error instanceof Error ? error.message : String(error);
    return {
      allowed: false,
      budget: null,
      message:
        "daily free GPU budget could not be checked (" +
        reason.slice(0, 200) +
        "), so no free GPU call was made",
    };
  }
}

/** Read today's counter without reserving anything, for the admin panel. */
export async function readFreeGpuBudget(
  config: FreeGpuBudgetConfig = freeGpuBudgetConfig(),
  now: Date = new Date(),
): Promise<FreeGpuBudget | null> {
  const day = freeGpuBudgetDay(now);
  try {
    const rows = await supabaseServerAdminRequest<Array<Record<string, unknown>>>(
      "/rest/v1/video_free_gpu_budget?budget_day=eq." + day + "&select=budget_day,seconds_reserved",
    );
    const row = Array.isArray(rows) ? rows[0] : undefined;
    if (!row) {
      return {
        day,
        secondsReserved: 0,
        budgetSeconds: config.budgetSeconds,
        resetsAt: new Date(Date.parse(day + "T00:00:00Z") + 86_400_000).toISOString(),
      };
    }
    return normalizeRow({ ...row, budget_seconds: config.budgetSeconds, resets_at: new Date(Date.parse(day + "T00:00:00Z") + 86_400_000).toISOString() });
  } catch {
    return null;
  }
}
