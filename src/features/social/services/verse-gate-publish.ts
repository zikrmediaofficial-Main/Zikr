import { execFile } from "node:child_process";
import { access } from "node:fs/promises";
import { join } from "node:path";

import type { SocialPublishQueueItem } from "./social-publishing";

/**
 * The publish-path verse gate for clay films.
 *
 * The build gate refuses a manifest whose on-screen verses are not the canonical ayahs, but a queue
 * row can name a film built before that gate existed, and a build-time check covers only new work.
 * The publisher is the last place every film passes through, so the same gate runs here, on the
 * row's own manifest, immediately before the platform call.
 *
 * Three rules shape this file:
 *
 * 1. Two different noes. "The gate ran and refused this film" and "the gate could not run" are not
 *    the same answer and must not become the same row. A refusal is a content verdict: the film is
 *    wrong, a person fixes the manifest, and the row must not retry itself forever. A gate that
 *    could not run - no python3 on the runner, the twenty second timeout, a manifest absent from
 *    the checkout - is a broken instrument: retrying costs nothing and burning the row costs a
 *    film. So a refusal is terminal and an unavailable gate holds the row and retries it, with the
 *    reason written down. The distinction is carried as a verdict, not as prose in an error string.
 * 2. Fail closed, never silent. checkVerseGateForItem never throws: every path returns a verdict.
 *    A throw would be caught by the worker's outer handler and retried without a written reason.
 * 3. The check that counts happens at the moment of publishing, not in an earlier sweep. A row that
 *    becomes due between the sweep and the claim is checked here, and a sweep that failed changes
 *    nothing about this call.
 *
 * publishRowThroughVerseGate is the seam the acceptance test uses: it takes the gate and the
 * publish callback as parameters, so a test can force each verdict and observe that publish was
 * never called - without a database, a platform, or a mock framework.
 */

export const CLAY_MANIFEST_PREFIX = "scripts/clay-series/manifests/";
export const CLAY_CONTENT_TYPE = "clay_video";

/**
 * What the gate says about one row.
 *
 * - allow: the manifest passed, or the row is not clay and has no manifest to check.
 * - refuse: the gate ran and the verses on the cards are not the ayahs they name. Content verdict.
 * - unavailable: the gate could not be run, so nothing was decided about the content.
 */
export type VerseGateVerdict =
  | { verdict: "allow" }
  | { verdict: "refuse"; reason: string }
  | { verdict: "unavailable"; reason: string };

/**
 * What execFile hands back on failure. `code` is the errno string for a spawn failure (ENOENT) and
 * the numeric exit status for a process that ran and failed, so it is typed as either rather than
 * as NodeJS.ErrnoException, which only allows the string.
 */
export type GateProcessError = {
  message?: string;
  code?: string | number;
  killed?: boolean;
  signal?: string;
};

export type VerseGateRefusal = {
  ok: false;
  providerCallSkipped: true;
  verseGateBlocked?: true;
  verseGateUnavailable?: true;
  error: string;
};

export type VerseGatePublishOutcome<T> =
  | { attempted: false; held: boolean; result: VerseGateRefusal }
  | { attempted: true; result: T };

export function isClayVerseGatedRow(item: Pick<SocialPublishQueueItem, "content_type">): boolean {
  return item.content_type === CLAY_CONTENT_TYPE;
}

/** The manifest path the placement wrote into the approval, or "" when the row names none. */
export function clayManifestPathForItem(item: Pick<SocialPublishQueueItem, "metadata">): string {
  // Three shapes, one fact. The tie is written by whoever placed the row, and there is more than one
  // such writer: placeManualEpisodeForPublish writes it inside the approval, and the reconciler that
  // re-ties a film to a master writes it at the top of metadata beside a manifestTie. This used to
  // read the approval only, with a comment explaining that the top level would find nothing - which
  // was true of the writer its author had in mind and false of the one that ran on 2026-12-26. Row
  // 73208a63 carried a complete tie (path, file sha256, manifest commit) at the top level and was
  // held on every tick for a fact it stated plainly.
  //
  // Order matters: the approval is the placement's own statement and wins when it exists, so a
  // reconciled row cannot be dragged back to an older path by a stale top-level field.
  const fromRecord = (value: unknown, key: string): string => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return "";
    const path = (value as Record<string, unknown>)[key];
    return typeof path === "string" ? path.trim() : "";
  };
  const fromApproval = fromRecord(item.metadata?.manualEpisodeApproval, "manifestPath");
  if (fromApproval) return fromApproval;
  const fromMetadata = fromRecord(item.metadata, "manifestPath");
  if (fromMetadata) return fromMetadata;
  return fromRecord(item.metadata?.manifestTie, "manifestPath");
}

/**
 * Read what the gate process said.
 *
 * The gate prints `REFUSED: <reason> on <card>` per refused card and exits non-zero; anything else
 * that goes wrong is the gate failing to run, not the gate judging a film. That single line is the
 * whole difference between a terminal row and a held one, so it is decided here, in one place, and
 * tested directly rather than inferred at the call site.
 */
export function classifyGateRun(
  error: GateProcessError | null,
  stdout: string,
  stderr: string,
): VerseGateVerdict {
  if (!error) return { verdict: "allow" };
  const lines = `${stderr}\n${stdout}`
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const refused = lines.find((line) => line.startsWith("REFUSED"));
  if (refused) return { verdict: "refuse", reason: refused };
  if (error.killed || error.signal === "SIGTERM") {
    return { verdict: "unavailable", reason: "the verse gate did not finish within 20 seconds" };
  }
  if (error.code === "ENOENT") {
    return { verdict: "unavailable", reason: "python3 is not available on this runner, so the verse gate could not run" };
  }
  const last = lines[lines.length - 1];
  return {
    verdict: "unavailable",
    reason: last || error.message || "the verse gate exited without saying why",
  };
}

export function runVerseGate(manifestAbsolutePath: string): Promise<VerseGateVerdict> {
  return new Promise((resolve) => {
    execFile(
      process.env.PYTHON_BIN || "python3",
      [
        join(process.cwd(), "scripts/clay-series/verse_gate.py"),
        "--manifest",
        manifestAbsolutePath,
        "--offline",
      ],
      { cwd: process.cwd(), timeout: 20_000, maxBuffer: 1 << 20 },
      (error, stdout, stderr) => {
        resolve(classifyGateRun((error as GateProcessError | null) ?? null, String(stdout ?? ""), String(stderr ?? "")));
      },
    );
  });
}

/** What the gate says about this row. Never throws. */
export async function checkVerseGateForItem(
  item: Pick<SocialPublishQueueItem, "content_type" | "metadata">,
): Promise<VerseGateVerdict> {
  if (!isClayVerseGatedRow(item)) return { verdict: "allow" };
  const manifestPath = clayManifestPathForItem(item);
  if (!manifestPath) {
    // Nothing was decided about the verses: the row does not say which manifest to check. Held
    // rather than failed, because the fix is a placement that names its manifest, not a film.
    return {
      verdict: "unavailable",
      reason: "the row does not name the manifest its film was built from, so its verse cards cannot be checked",
    };
  }
  if (!manifestPath.startsWith(CLAY_MANIFEST_PREFIX) || manifestPath.includes("..")) {
    return {
      verdict: "unavailable",
      reason: `the manifestPath «${manifestPath}» is not a path under ${CLAY_MANIFEST_PREFIX}`,
    };
  }
  const absolute = join(process.cwd(), manifestPath);
  try {
    await access(absolute);
  } catch {
    return { verdict: "unavailable", reason: `the manifest «${manifestPath}» is not in this checkout` };
  }
  return runVerseGate(absolute);
}

/**
 * The old shape, kept for the sweep: null when the row may publish, otherwise the reason it may not.
 *
 * A refusal and an unavailable gate both stop the row here, and the sweep only writes a reason, so
 * the two are the same answer at this layer. The publish path uses checkVerseGateForItem, which
 * keeps them apart.
 */
export async function verseGateRefusalForItem(
  item: Pick<SocialPublishQueueItem, "content_type" | "metadata">,
): Promise<string | null> {
  const outcome = await checkVerseGateForItem(item);
  if (outcome.verdict === "allow") return null;
  return outcome.verdict === "refuse" ? `Verse gate refused this film: ${outcome.reason}` : `Verse gate held: ${outcome.reason}.`;
}

/**
 * Run the gate, then the platform call - and only if the gate allowed it.
 *
 * `attempted` and `held` are kept separate from `result` on purpose: "the gate refused the film",
 * "the gate could not run" and "we tried and the platform said no" are three different rows in a
 * queue history. The first needs a person, the second needs a retry, the third needs the platform.
 */
export async function publishRowThroughVerseGate<T>(
  item: Pick<SocialPublishQueueItem, "content_type" | "metadata">,
  publish: () => Promise<T>,
  gate: (row: Pick<SocialPublishQueueItem, "content_type" | "metadata">) => Promise<VerseGateVerdict> = checkVerseGateForItem,
): Promise<VerseGatePublishOutcome<T>> {
  const outcome = await gate(item);
  if (outcome.verdict === "refuse") {
    return {
      attempted: false,
      held: false,
      result: { ok: false, providerCallSkipped: true, verseGateBlocked: true, error: `Verse gate refused this film: ${outcome.reason}` },
    };
  }
  if (outcome.verdict === "unavailable") {
    return {
      attempted: false,
      held: true,
      result: { ok: false, providerCallSkipped: true, verseGateUnavailable: true, error: `Verse gate could not check this film: ${outcome.reason}.` },
    };
  }
  return { attempted: true, result: await publish() };
}
