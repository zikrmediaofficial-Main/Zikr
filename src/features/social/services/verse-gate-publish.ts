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
 * Two rules shape this file:
 *
 * 1. Fail closed, never silent. verseGateRefusalForItem never throws: every failure - no manifest
 *    named, a path outside the manifests directory, a manifest not in the checkout, the gate
 *    refusing, the gate not running - comes back as a reason string, and a reason blocks the row.
 *    A throw would be caught by the worker's outer handler and retried; a reason blocks it and says
 *    why.
 * 2. The check that counts happens at the moment of publishing, not in an earlier sweep. A row that
 *    becomes due between the sweep and the claim is checked here, and a sweep that failed changes
 *    nothing about this call.
 *
 * publishRowThroughVerseGate is the seam the acceptance test uses: it takes the gate and the
 * publish callback as parameters, so a test can force a refusal and observe that publish was never
 * called - without a database, a platform, or a mock framework.
 */

export const CLAY_MANIFEST_PREFIX = "scripts/clay-series/manifests/";
export const CLAY_CONTENT_TYPE = "clay_video";

export type VerseGateRefusal = {
  ok: false;
  providerCallSkipped: true;
  verseGateBlocked: true;
  error: string;
};

export type VerseGatePublishOutcome<T> =
  | { attempted: false; result: VerseGateRefusal }
  | { attempted: true; result: T };

export function isClayVerseGatedRow(item: Pick<SocialPublishQueueItem, "content_type">): boolean {
  return item.content_type === CLAY_CONTENT_TYPE;
}

/** The manifest path the placement wrote into the approval, or "" when the row names none. */
export function clayManifestPathForItem(item: Pick<SocialPublishQueueItem, "metadata">): string {
  // The tie lives inside the approval, not at the top of metadata: placeManualEpisodeForPublish
  // writes it there and every clay row on the queue carries it there (صالح, إبراهيم, لوط). Reading
  // the top level would find nothing and hold every row - a gate that refuses correct work, which is
  // how gates get disabled.
  const approval = item.metadata?.manualEpisodeApproval;
  if (!approval || typeof approval !== "object") return "";
  const path = (approval as Record<string, unknown>).manifestPath;
  return typeof path === "string" ? path.trim() : "";
}

export function runVerseGate(manifestAbsolutePath: string): Promise<{ ok: boolean; reason: string }> {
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
        if (!error) {
          resolve({ ok: true, reason: "" });
          return;
        }
        const lines = String(stderr || stdout || "")
          .trim()
          .split("\n")
          .filter(Boolean);
        // Name the reason, not the traceback: the gate prints "REFUSED: <reason> on <card>" per card
        // and a summary line after it. Prefer the first REFUSED line, then the last line, then the
        // process error when the gate produced no output at all.
        const text =
          lines.find((line) => line.startsWith("REFUSED")) ||
          lines[lines.length - 1] ||
          (error as NodeJS.ErrnoException).code ||
          "the gate failed without a message";
        resolve({ ok: false, reason: text });
      },
    );
  });
}

/** Returns null when this row may publish, or the reason it may not. Never throws. */
export async function verseGateRefusalForItem(
  item: Pick<SocialPublishQueueItem, "content_type" | "metadata">,
): Promise<string | null> {
  if (!isClayVerseGatedRow(item)) return null;
  const manifestPath = clayManifestPathForItem(item);
  if (!manifestPath) {
    return "Verse gate held: this row does not name the manifest its film was built from, so its verse cards cannot be checked.";
  }
  if (!manifestPath.startsWith(CLAY_MANIFEST_PREFIX) || manifestPath.includes("..")) {
    return `Verse gate held: the manifestPath «${manifestPath}» is not a path under ${CLAY_MANIFEST_PREFIX}.`;
  }
  const absolute = join(process.cwd(), manifestPath);
  try {
    await access(absolute);
  } catch {
    return `Verse gate held: the manifest «${manifestPath}» is not in this checkout.`;
  }
  const result = await runVerseGate(absolute);
  return result.ok ? null : `Verse gate refused this film: ${result.reason}`;
}

/**
 * Run the gate, then the platform call - and only if the gate allowed it.
 *
 * `attempted` is kept separate from `result` on purpose: "the gate refused and we never tried" and
 * "we tried and the platform said no" are different rows in a queue history - one needs a person,
 * the other needs a retry - and a caller that only received a result could not tell them apart.
 */
export async function publishRowThroughVerseGate<T>(
  item: Pick<SocialPublishQueueItem, "content_type" | "metadata">,
  publish: () => Promise<T>,
  gate: (row: Pick<SocialPublishQueueItem, "content_type" | "metadata">) => Promise<string | null> = verseGateRefusalForItem,
): Promise<VerseGatePublishOutcome<T>> {
  const refusal = await gate(item);
  if (refusal) {
    return {
      attempted: false,
      result: { ok: false, providerCallSkipped: true, verseGateBlocked: true, error: refusal },
    };
  }
  return { attempted: true, result: await publish() };
}
