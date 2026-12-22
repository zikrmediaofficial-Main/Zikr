import { supabaseServerAdminRequest } from "@/lib/supabase/admin-rest";

/**
 * Whether production is serving older code than the repository has.
 *
 * Every reading of a deploy's colour failed on 2026-12-22, one after another: a red run that had
 * shipped, a green run that had not, a cancelled run that had shipped everything, a half deploy that
 * skipped two Workers, and a guard that was green because a secret existed. Each of those is a fact
 * about a run. The fact a person cares about is one line lower: what is the site serving, and is it
 * what main holds?
 *
 * So the condition is the difference itself, read from the site's own answer (/api/health's commit)
 * and from main's head. It survives a cancelled run, a hung run, a red run that shipped and a green
 * run that did not, because none of those can change what the site serves.
 *
 * The difference has to persist. A deploy in flight looks exactly like a lag for a few minutes, and
 * an issue opened every time main moves would be noise that hides the real lag. The state records
 * the commit production is serving and when it was first seen serving it: as long as that commit
 * stays the same, the clock keeps running, however many commits land on main.
 */

export const DEPLOY_LAG_STATE_KEY = "deploy_lag_state";

/** Long enough to outlast a deploy in flight, short enough that a real lag is reported the same hour. */
export const DEPLOY_LAG_GRACE_MS = 30 * 60 * 1000;

export type DeployLagState = {
  /** The commit production was serving when the lag was first seen. */
  servedCommit: string;
  /** When that commit was first seen, ISO. */
  firstSeenAt: string;
};

export type DeployLagVerdict = {
  /** True when production is serving something other than main's head. */
  behind: boolean;
  /** True when the guard should open or keep the condition: behind, and behind for longer than the grace. */
  report: boolean;
  /** The commit production serves, when it could be read. */
  servedCommit: string | null;
  /** Main's head, when it could be read. */
  mainCommit: string | null;
  /** When production was first seen serving this commit. */
  firstSeenAt: string | null;
  /** What to store for the next run; null means the condition is clear. */
  state: DeployLagState | null;
  /** One sentence for the issue body or the log. */
  reason: string;
};

function shortSha(value: string): string {
  return value.slice(0, 12);
}

/** The commit the site says it is serving, from /api/health's body. */
export function readServedCommit(health: unknown): string | null {
  if (!health || typeof health !== "object" || Array.isArray(health)) return null;
  const commit = (health as { commit?: unknown }).commit;
  if (typeof commit !== "string") return null;
  const trimmed = commit.trim();
  return /^[0-9a-f]{7,40}$/i.test(trimmed) ? trimmed : null;
}

/**
 * The verdict for this run.
 *
 * An unreadable commit on either side is not a lag and not a pass: the guard says nothing, and it
 * does not clear a state it could not check. Only a served commit that equals main's head clears it.
 */
export function evaluateDeployLag(input: {
  servedCommit: string | null;
  mainCommit: string | null;
  previous: DeployLagState | null;
  now: number;
  graceMs?: number;
}): DeployLagVerdict {
  const grace = Number.isFinite(input.graceMs) ? Number(input.graceMs) : DEPLOY_LAG_GRACE_MS;
  const served = input.servedCommit;
  const main = input.mainCommit;
  if (!served || !main) {
    return {
      behind: false,
      report: false,
      servedCommit: served,
      mainCommit: main,
      firstSeenAt: input.previous?.firstSeenAt ?? null,
      state: input.previous,
      reason: "the served commit or main's head could not be read, so production cannot be compared to the repository",
    };
  }
  if (served === main) {
    return {
      behind: false,
      report: false,
      servedCommit: served,
      mainCommit: main,
      firstSeenAt: null,
      state: null,
      reason: "production serves main's head (" + shortSha(served) + ")",
    };
  }
  const previousFirstSeen = input.previous && input.previous.servedCommit === served
    ? Date.parse(input.previous.firstSeenAt)
    : Number.NaN;
  const firstSeen = Number.isFinite(previousFirstSeen) ? previousFirstSeen : input.now;
  const firstSeenAt = new Date(firstSeen).toISOString();
  const state: DeployLagState = { servedCommit: served, firstSeenAt };
  const forMs = input.now - firstSeen;
  const report = forMs >= grace;
  const forMinutes = Math.max(0, Math.round(forMs / 60_000));
  const reason = "production serves " + shortSha(served) + " and main is " + shortSha(main) +
    "; it has served " + shortSha(served) + " for " + forMinutes + " minute(s) since " + firstSeenAt +
    (report ? "" : ", which is inside the " + Math.round(grace / 60_000) + "-minute grace a deploy in flight needs");
  return { behind: true, report, servedCommit: served, mainCommit: main, firstSeenAt, state, reason };
}

/**
 * The stored state, so the grace survives between runs. Unreadable storage is "no state", not "clear".
 *
 * `readable` is the difference between "nothing is stored" and "the store could not be read". The
 * caller must not treat the second as a fresh start: a guard whose store is unreachable would then
 * restart the clock on every run and a real lag would never outlast its grace, which is the failure
 * this whole module exists to name.
 */
export type DeployLagStateRead = { readable: boolean; state: DeployLagState | null };

export async function readDeployLagStateResult(): Promise<DeployLagStateRead> {
  try {
    const rows = await supabaseServerAdminRequest<Array<{ value?: unknown }>>(
      "/rest/v1/admin_settings?key=eq." + DEPLOY_LAG_STATE_KEY + "&select=value&limit=1",
    );
    const value = Array.isArray(rows) ? rows[0]?.value : null;
    if (!value || typeof value !== "object" || Array.isArray(value)) return { readable: true, state: null };
    const record = value as Partial<DeployLagState>;
    if (typeof record.servedCommit !== "string" || typeof record.firstSeenAt !== "string") return { readable: true, state: null };
    if (!Number.isFinite(Date.parse(record.firstSeenAt))) return { readable: true, state: null };
    return { readable: true, state: { servedCommit: record.servedCommit, firstSeenAt: record.firstSeenAt } };
  } catch (error) {
    console.log("[publish-stall-guard] deploy lag state unreadable: " + (error instanceof Error ? error.message : String(error)));
    return { readable: false, state: null };
  }
}

/**
 * What to do with the stored state, decided from the verdict and whether the store could be read.
 *
 * Pure on purpose: this is the rule that decides whether a run writes, leaves alone, or goes loud,
 * and it is the rule that was wrong in the first draft - an unreadable store looked exactly like a
 * first sighting, so a real lag restarted its clock on every run and never outlasted its grace.
 */
export type DeployLagPersistence = {
  /** The state to store: a value to write, null to clear, undefined to leave the store untouched. */
  write: DeployLagState | null | undefined;
  /** True when the run must not end green: it could not tell, or could not record, a real lag. */
  loud: boolean;
  /** One line for the run output, so the silence has a reason attached. */
  note: string | null;
};

export function planDeployLagPersistence(input: {
  verdict: DeployLagVerdict;
  stateReadable: boolean;
  hasStoredState: boolean;
}): DeployLagPersistence {
  const { verdict, stateReadable, hasStoredState } = input;
  if (!stateReadable) {
    return verdict.behind
      ? {
          write: undefined,
          loud: true,
          note: "production is behind main and the deploy lag state could not be read, so this run cannot say how long it has been behind and will not start a new clock. The stored state is left alone.",
        }
      : {
          write: undefined,
          loud: false,
          note: "the deploy lag state could not be read; nothing was written, so any stored grace is left as it was.",
        };
  }
  if (verdict.behind) {
    return { write: verdict.state, loud: false, note: null };
  }
  if (verdict.servedCommit && verdict.mainCommit && hasStoredState) {
    return { write: null, loud: false, note: null };
  }
  return { write: undefined, loud: false, note: null };
}

/** The stored state alone, for callers that only want the value. */
export async function readDeployLagState(): Promise<DeployLagState | null> {
  return (await readDeployLagStateResult()).state;
}

/**
 * Persist the state, or clear it when production has caught up.
 *
 * Returns false when the write failed. A failed write is not swallowed into a log line: the guard
 * treats it as loud, because a lag that cannot be stored can never outlast its grace and the
 * condition would stay silent for as long as the store stays broken.
 */
export async function writeDeployLagState(state: DeployLagState | null): Promise<boolean> {
  try {
    if (!state) {
      await supabaseServerAdminRequest("/rest/v1/admin_settings?key=eq." + DEPLOY_LAG_STATE_KEY, { method: "DELETE" });
      return true;
    }
    await supabaseServerAdminRequest("/rest/v1/admin_settings?on_conflict=key", {
      method: "POST",
      headers: { "Content-Type": "application/json", Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify({ key: DEPLOY_LAG_STATE_KEY, value: state, updated_at: new Date().toISOString() }),
    });
    return true;
  } catch (error) {
    console.log("[publish-stall-guard] deploy lag state could not be written: " + (error instanceof Error ? error.message : String(error)));
    return false;
  }
}
