/**
 * What a deploy actually shipped, read from the run's own record of its steps.
 *
 * On 2026-12-22 the deploy failed at "Provision the cache purge secret" and the steps that follow it
 * were skipped: the public worker had already shipped at "Deploy", and the admin worker and the
 * cron-trigger worker did not deploy at all. The run's conclusion said only "failure", and the guard
 * beside it was green because the thing it asserted - that the purge secret is set - was true. A
 * check that is right about something adjacent to the thing it claims is how a half deploy passes for
 * a healthy one.
 *
 * So the guard reads this instead: the last completed deploy run, and for each of the three workers,
 * whether its deploy step succeeded. "Shipped" is a conclusion, not an intention, and a skipped step
 * is not a shipped worker - that is exactly the shape that hid the missing admin and cron deploys.
 *
 * If the deploy workflow carries its own summary line ("SHIPPED" naming the three workers, or "HALF
 * A DEPLOY" naming the one that did not go), that line wins: it is the deploy's own account of
 * itself, written where a person reads it, and it should not have to be re-derived from step names.
 */

export const DEPLOY_WORKER_STEPS = [
  { worker: "public", step: "Deploy" },
  { worker: "admin", step: "Deploy the admin worker" },
  { worker: "cron", step: "Deploy the cron-trigger worker" },
] as const;

/**
 * Step names come back from the API masked in places - "Deploy the cron-trigger worker" arrives as
 * "Deploy the cron***trigger worker", and other steps lose tokens the same way. Comparing the names
 * literally therefore reported the cron Worker as never deployed on a run that deployed it, which is
 * the same class of mistake this module exists to catch. So the comparison is on letters and digits
 * only: masking cannot hide a step, and a differently punctuated name still matches.
 */
function normalizeStepName(value: string | null | undefined): string {
  return (value ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "");
}

export function sameStepName(candidate: string | null | undefined, expected: string): boolean {
  const normalized = normalizeStepName(candidate);
  return normalized.length > 0 && normalized === normalizeStepName(expected);
}

export type DeployWorkerState = {
  worker: string;
  step: string;
  /** The step's conclusion as the run recorded it, or null when the step is not in the run at all. */
  conclusion: string | null;
  shipped: boolean;
};

export type DeployShipment = {
  runId: number | null;
  createdAt: string | null;
  conclusion: string | null;
  workers: DeployWorkerState[];
  shipped: boolean;
  /** The workers whose deploy step did not succeed, in the order they deploy. */
  missing: string[];
  /** One sentence naming the run and what it left behind, for the issue body. */
  reason: string;
};

type RunLike = {
  id?: number;
  status?: string | null;
  conclusion?: string | null;
  created_at?: string | null;
};

type StepLike = { name?: string | null; conclusion?: string | null; status?: string | null };

/**
 * The shipment a completed deploy run represents, or null when there is no run to judge.
 *
 * Null is not a pass: a guard that cannot read the deploy must say nothing about it rather than
 * close a half-deploy issue because the read failed.
 */
export function readDeployShipment(input: {
  run: RunLike | null | undefined;
  steps: readonly StepLike[] | null | undefined;
  /** The deploy's own summary line, when it writes one. */
  markerText?: string | null;
}): DeployShipment | null {
  const run = input.run;
  if (!run || (run.status && run.status !== "completed")) return null;
  const steps = input.steps ?? [];
  const workers: DeployWorkerState[] = DEPLOY_WORKER_STEPS.map(({ worker, step }) => {
    const found = steps.find((candidate) => sameStepName(candidate.name, step));
    const conclusion = found ? (found.conclusion ?? found.status ?? null) : null;
    return { worker, step, conclusion, shipped: conclusion === "success" };
  });
  const missing = workers.filter((entry) => !entry.shipped).map((entry) => entry.worker);
  const marker = (input.markerText ?? "").trim();
  const markerSaysHalf = /HALF A DEPLOY/i.test(marker);
  const markerSaysShipped = !markerSaysHalf && /\bSHIPPED\b/i.test(marker);
  const shipped = markerSaysHalf ? false : markerSaysShipped ? true : missing.length === 0;
  const runLabel = run.id ? "deploy run " + run.id : "the last deploy";
  const when = run.created_at ? " created " + run.created_at : "";
  const reason = shipped
    ? runLabel + when + " shipped the public, admin and cron workers."
    : runLabel + when + " left " + (missing.length ? missing.join(" and ") : "a worker") +
      " undeployed" + (run.conclusion ? " (the run concluded " + run.conclusion + ")" : "") + ".";
  return {
    runId: typeof run.id === "number" ? run.id : null,
    createdAt: run.created_at ?? null,
    conclusion: run.conclusion ?? null,
    workers,
    shipped,
    missing,
    reason,
  };
}
