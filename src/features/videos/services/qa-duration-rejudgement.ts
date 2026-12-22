/**
 * A QA verdict that refused a film for its length is re-judged when the class's ceiling moves.
 *
 * WHY
 *
 * On 2026-12-22 the duration ceilings became one table (`duration-ceilings.ts`), and two of them
 * moved: layl 120 → 180 and story 60 → 90. Every film that had already been refused by the OLD
 * number keeps that refusal forever, because a QA verdict is written once onto the request and the
 * publisher reads the stored verdict rather than re-running the gate. So a ceiling fix leaves a scar
 * of permanently blocked rows: `346b9e99` is one, refused at 90.51 seconds against a 60-second
 * ceiling for a class that now allows 180.
 *
 * That is the versioned-verdict rule applied to the QA record. A verdict is evidence about the film
 * under the rules that were in force when it was written. When a rule it depended on has changed,
 * the verdict is not inherited: the one condition that depended on that rule is decided again.
 *
 * WHAT IS AND IS NOT RE-JUDGED
 *
 * Only a verdict whose SOLE visual failure was the duration ceiling, and only when the ceiling that
 * refused it is not the ceiling in force now. Everything else stands untouched:
 *
 *   - a verdict that failed any other visual condition is not re-judged, because the ceiling has
 *     nothing to do with it;
 *   - a verdict refused under the ceiling that is still in force is not re-judged, because nothing
 *     moved and a film that does not fit today did not fit then;
 *   - a verdict with no readable duration is not re-judged, because there is no fact to decide on.
 *
 * This function decides only the duration condition. It does not approve a film: the caller must
 * already know that every other required check passed, and it is the caller's job to refuse when
 * they did not. A re-judged film is approved by the same rule that would have approved it at review
 * time, applied to the same film under the number that is in force now.
 */
import {
  type VideoDurationClass,
  renderEnvelopeSeconds,
  resolveVideoDurationClass,
  reviewedCeilingSeconds,
} from "./duration-ceilings";

/** The one visual condition this module is allowed to decide again. */
export const DURATION_ONLY_VISUAL_FAILURE = "durationWithinReviewedCeiling";

/**
 * A readable fingerprint of the ceilings in force, written onto each QA verdict.
 *
 * A verdict that carries no fingerprint was written before this existed, which is the same situation
 * as one written under a different ceiling: it cannot show that it used the current numbers, so the
 * duration condition is decided again rather than inherited. The string is deliberately readable -
 * a hash would make the next reader go and find the table.
 */
export function durationCeilingVersion(): string {
  const classes: VideoDurationClass[] = ["layl", "hady", "story", "quran", "auto"];
  return classes.map((videoClass) => `${videoClass}:${renderEnvelopeSeconds(videoClass)}`).join("|");
}

export type DurationRejudgement =
  | { kind: "unchanged"; why: string }
  | {
      kind: "rejudged";
      videoClass: VideoDurationClass;
      /** The ceiling the stored verdict was written under, when it recorded one. */
      fromCeilingSeconds: number | null;
      /** The ceiling in force now. */
      toCeilingSeconds: number;
      durationSeconds: number;
      reason: string;
    };

/**
 * Decide whether a stored verdict's duration refusal still holds.
 *
 * `storedCeilingSeconds` is the ceiling the verdict recorded, or null when it recorded none.
 */
export function rejudgeDurationOnlyQaFailure(input: {
  approvalStatus: unknown;
  visualFailures: unknown;
  storedCeilingSeconds: unknown;
  durationSeconds: unknown;
  videoClass: VideoDurationClass;
}): DurationRejudgement {
  if (input.approvalStatus !== "qa_failed") {
    return { kind: "unchanged", why: "the verdict did not refuse the film" };
  }
  const failures = Array.isArray(input.visualFailures)
    ? input.visualFailures.filter((entry): entry is string => typeof entry === "string")
    : null;
  if (!failures || failures.length !== 1 || failures[0] !== DURATION_ONLY_VISUAL_FAILURE) {
    return { kind: "unchanged", why: "the verdict failed something other than the duration ceiling" };
  }
  const durationSeconds = Number(input.durationSeconds);
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    return { kind: "unchanged", why: "the film's duration is not readable, so there is no fact to decide on" };
  }
  const storedCeilingSeconds = Number(input.storedCeilingSeconds);
  const stored = Number.isFinite(storedCeilingSeconds) && storedCeilingSeconds > 0 ? storedCeilingSeconds : null;
  const current = reviewedCeilingSeconds(input.videoClass);
  if (stored !== null && stored === current) {
    return { kind: "unchanged", why: "the ceiling that refused it is the ceiling in force" };
  }
  if (durationSeconds > current) {
    return {
      kind: "unchanged",
      why: `the film is ${durationSeconds.toFixed(2)}s and the ${input.videoClass} ceiling is ${current}s, so it still does not fit`,
    };
  }
  return {
    kind: "rejudged",
    videoClass: input.videoClass,
    fromCeilingSeconds: stored,
    toCeilingSeconds: current,
    durationSeconds,
    reason:
      `the ${input.videoClass} ceiling was ${stored === null ? "not recorded" : `${stored}s`} when this verdict was written ` +
      `and is ${current}s now; the film is ${durationSeconds.toFixed(2)}s, so the duration condition passes`,
  };
}

/** Resolve the class for a stored verdict from the request's own content, the same way the gate does. */
export function videoDurationClassForStoredVerdict(input: {
  category: string | null | undefined;
  content: Record<string, unknown> | null | undefined;
  verifiedHadyEditorial?: boolean;
}): VideoDurationClass {
  return resolveVideoDurationClass({
    category: input.category,
    content: input.content,
    verifiedHadyEditorial: input.verifiedHadyEditorial ?? false,
  });
}
