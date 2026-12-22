/**
 * The vocabulary an episode's approval is written in.
 *
 * Types only, in their own module because three places need the same shape and none of them may
 * import the others' code: the episode contract (`HadyEpisode.review`) carries the record, the gate
 * produces it, and the renderer reads it back.
 *
 * The important property is that a record is not a boolean. `approved` is a status, and beside it
 * sits the measurement: what was looked at, what was found, and what no check could reach. A record
 * that says only "approved" is the thing this replaced.
 */
import type { HadySegmentId } from "../shows/hady-show";

/** One segment, as the gate saw it. `state` is the measurement, never a pass/fail on its own. */
export type HadySegmentVerdict =
  | { id: HadySegmentId; kind: "quoted"; state: "verified"; words: number; reference: string }
  | { id: HadySegmentId; kind: "quoted"; state: "refused"; reference: string; reason: string }
  | {
      id: HadySegmentId;
      kind: "retelling";
      state: "anchored";
      reference: string;
      anchors: string[];
      anchorsInVerse: number;
      quoted?: { words: number; reference: string };
    }
  | {
      id: HadySegmentId;
      kind: "retelling";
      state: "unanchored";
      reference: string;
      anchors: string[];
      anchorsInVerse: number;
    }
  | { id: HadySegmentId; kind: "retelling"; state: "refused"; reference: string; reason: string }
  | { id: HadySegmentId; kind: "craft"; state: "voice" }
  | { id: HadySegmentId; kind: "unmarked"; state: "refused"; reason: string };

export type HadyEpisodeMeasurement = {
  week: number;
  sourceId: string;
  segments: HadySegmentVerdict[];
  counts: {
    segments: number;
    quotedStretches: number;
    quotedWords: number;
    retellingAnchored: number;
    retellingUnanchored: number;
    craft: number;
    refused: number;
  };
  /** The contradiction screen: how much it read, and what it flagged. Empty is not a certificate. */
  screen: { clausesRead: number; flagged: string[] };
  /** Every segment the gate could not measure, named with the verse it rests on. */
  notMeasured: Array<{ id: HadySegmentId; reference: string; why: string }>;
  /** The comparison that was built, measured and refused. Recorded so nobody re-wires it blind. */
  tafsir: { wired: false; why: string };
  /** What this week's record says, in one sentence a reader can check against the segments above. */
  summary: string;
  /**
   * The answer to the question the summary provokes: "so what happens if one of the unmeasured
   * segments is wrong?" Not a promise - what is actually true of those segments, stated next to the
   * measurements rather than left to be inferred.
   */
  limits: string;
  /** The season the week sits in, so "fifteen of forty" is on the record and not in a chat. */
  season?: { segments: number; unmeasuredSegments: number; clausesRead: number; flagged: number };
};

export type HadyApprovalAuthority =
  | { kind: "gate"; gate: string; version: number }
  | { kind: "human"; reviewer: string };

/** The approval an episode carries. One week, one record, and the record names what it measured. */
export type HadyEpisodeApprovalRecord = {
  week: number;
  status: "approved";
  approvedBy: HadyApprovalAuthority;
  /** The human's name, when a human also read this week. Absent when only the gate approved it. */
  reviewer?: string;
  reviewedAt: string;
  shown: { scriptSha256: string; artifact: string; sourceId: string };
  measured: HadyEpisodeMeasurement;
};

/**
 * The refusal a week carries. One week, one record, and it says what refused it and what it measured.
 *
 * A refusal used to exist only as a console line in the Thursday run: the seed returned before its
 * POST, so a refused week left no row, and the panel showed the same empty page as a seed that never
 * ran at all. A record nobody can see attests to nothing, and "refused" and "never happened" are the
 * two states a reader most needs to tell apart. So the refusal is written down like the approval is,
 * in the same shape and on the same row, and the card renders it red.
 */
export type HadyEpisodeRefusalRecord = {
  week: number;
  status: "refused";
  refusedBy: HadyApprovalAuthority;
  reviewedAt: string;
  shown: { scriptSha256: string; artifact: string; sourceId: string };
  /** Every reason the week was refused, in the order the gate found them. Empty is not a refusal. */
  reasons: string[];
  measured: HadyEpisodeMeasurement;
};

/** What a row can carry: an approval or a refusal. Both are read the same way, and told apart by status. */
export type HadyEpisodeRecord = HadyEpisodeApprovalRecord | HadyEpisodeRefusalRecord;
