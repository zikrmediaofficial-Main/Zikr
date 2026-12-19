/**
 * The هادي approval: one record per episode, produced by the gate, stating what was measured and
 * what was not.
 *
 * There used to be a single `HADY_REVIEW` constant. Recording it approved all eight scripts at once,
 * so a reviewer who read three was attesting to eight, and nothing in the record said which text
 * they had seen. The season then moved to a list of per-episode review records - but nothing
 * produced them, so the list stayed empty and no episode ever reached the renderer.
 *
 * This produces them. An episode is approved when its own record is complete, and the record is
 * built from measurements taken here, segment by segment, not from a name typed into a constant.
 * A person reading week 5's record sees what week 5 was checked for; week 2's record says nothing
 * about week 5.
 *
 * THE RULE THE RECORD ENCODES. A segment may rest on the verse in three ways, and each one is
 * measured differently:
 *
 *  - `quoted`    a stretch of the verse's words. Checked exactly - present in the verse, present in
 *                the segment, at least three words - because this is the one claim a string
 *                comparison can settle. A stretch that is not the verse's words refuses the week.
 *  - `retelling` the verse's story in the show's words. Checked by the verse's own identifying
 *                words. A retelling the check can see is `anchored`; one it cannot see is
 *                `unanchored` and NAMED ON THE RECORD as unmeasured, because a paraphrase in
 *                Egyptian Arabic shares almost nothing with the Uthmani text and calling that a
 *                pass would be the green tick this gate exists to avoid. The one retelling that
 *                may not be unanchored is the story: it is the episode's claim about the verse,
 *                and a story sharing none of its verse's words is a story the record cannot place.
 *  - `craft`     the show's own voice. On the record as such; forcing a verse onto «اتصل بأمك بدري»
 *                would mean inventing a source to satisfy a schema.
 *
 * A segment with no markup entry refuses the week, because nobody decided what it rests on, and
 * that is the failure mode a hand-written markup invites: a new segment added to a script that the
 * markup never learned about.
 *
 * THE CONTRADICTION SCREEN refuses rather than notes. It used to flag a clause for a human to read;
 * with the gate approving, there is no human in that loop, so a flagged clause is a refusal.
 *
 * THE TAFSIR IS NOT WIRED, and the reason is on every record. The Muyassar was in the tree and made
 * the retelling check look better - 17 of 24 anchored instead of 9 - until the control was run
 * against eight unrelated passages: 20 of 24 anchored anyway. A check that finds a two-word match in
 * any passage it is pointed at measures nothing, so wiring it would have turned the record green
 * while proving less. The record says so, per week, instead of leaving the gap to be discovered.
 *
 * WHAT THIS DOES NOT DO. It reads text, not sound and not pixels: a swapped recitation under the
 * same card, or a card that fails to draw the string it was given, is outside what this can see.
 */
import { HADY_EPISODES, type HadyEpisodeReviewRecord } from "../data/hady-episodes";
import {
  HADY_EPISODE_SEGMENT_MARKUP,
  type HadyScriptMarkup,
  type HadySegmentId,
} from "../data/hady-episode-segment-markup";
import { hadyScriptSha256, type EpisodeSegment } from "../shows/episode-contract";
import type {
  HadyApprovalAuthority,
  HadyEpisodeApprovalRecord,
  HadyEpisodeMeasurement,
  HadyEpisodeRecord,
  HadyEpisodeRefusalRecord,
  HadySegmentVerdict,
} from "../shows/hady-approval-types";
import { resolveHadyEpisodeReview } from "./hady-episode-review";
import {
  screenForContradiction,
  verifyQuotedStretch,
  verifyRetellingAnchors,
} from "./hady-script-verification";
import type { MushafCorpus } from "./verse-gate";

export const HADY_GATE_ID = "hady-script-verification";
export const HADY_GATE_VERSION = 1;

export const HADY_SEGMENT_ORDER: readonly HadySegmentId[] = ["hook", "advice", "story", "reflection", "closing"];

export type {
  HadyApprovalAuthority,
  HadyEpisodeApprovalRecord,
  HadyEpisodeMeasurement,
  HadyEpisodeRecord,
  HadyEpisodeRefusalRecord,
  HadySegmentVerdict,
} from "../shows/hady-approval-types";

export type HadySeasonTotals = { segments: number; unmeasuredSegments: number; clausesRead: number; flagged: number };

export type HadyApprovalVerdict =
  | { approved: true; record: HadyEpisodeApprovalRecord }
  | { approved: false; week: number; reason: string; record: HadyEpisodeRefusalRecord; measurement: HadyEpisodeMeasurement };

const TAFSIR_REFUSED =
  "غير موصول: قيس على التفسير الميسّر فسُند 17 من 24 إعادة حكي، لكن الضابط على ثمانية مقاطع تفسير " +
  "لا علاقة لها بالآية أسند 20 من 24 — قاعدة بكلمتين تطابق أي مقطع لا تثبت شيئًا، فتُركت المقارنة " +
  "بدل أن تُقدَّم كأنها تغطية";

function ayahOf(corpus: MushafCorpus, reference: string): { surahId: number; ayahNumber: number; text: string } | null {
  const match = /^quran:(\d+):(\d+)$/.exec(reference);
  if (!match) return null;
  const surahId = Number(match[1]);
  const ayahNumber = Number(match[2]);
  const text = corpus.ayah(surahId, ayahNumber);
  return text ? { surahId, ayahNumber, text } : null;
}

/**
 * Measure one week, segment by segment. Pure: the mushaf comes in as a corpus, because the worker
 * reads it from disk and the admin route reads it from the app's public assets, and neither wants
 * this module to decide how.
 */
export function measureHadyEpisode(input: {
  week: number;
  sourceId: string;
  segments: readonly EpisodeSegment[];
  markup: HadyScriptMarkup | undefined;
  corpus: MushafCorpus;
  season?: HadySeasonTotals;
}): { measurement: HadyEpisodeMeasurement; refusals: string[] } {
  const { week, sourceId, segments, markup, corpus } = input;
  const refusals: string[] = [];
  const verdicts: HadySegmentVerdict[] = [];
  const notMeasured: HadyEpisodeMeasurement["notMeasured"] = [];
  const flagged: string[] = [];
  let clausesRead = 0;
  // A verbatim stretch is counted wherever it lives: inside a `quoted` segment or inside a
  // `retelling` that carries one. The season's six fragments are all of the second kind, and a count
  // that only saw the first would report zero fragments over a script that quotes six.
  let quotedStretches = 0;
  let quotedWords = 0;

  for (const id of HADY_SEGMENT_ORDER) {
    const segment = segments.find((entry) => entry.id === id);
    if (!segment) {
      const reason = `الأسبوع ${week}: الحلقة ليس فيها مقطع ${id}`;
      refusals.push(reason);
      verdicts.push({ id, kind: "unmarked", state: "refused", reason });
      continue;
    }
    const mark = markup?.[id];
    if (!mark) {
      const reason = `الأسبوع ${week}: ${id} بلا مدخل في الترميز، فلا شيء في السجل يقول على ماذا يقوم`;
      refusals.push(reason);
      verdicts.push({ id, kind: "unmarked", state: "refused", reason });
      continue;
    }

    if (mark.kind === "craft") {
      verdicts.push({ id, kind: "craft", state: "voice" });
      continue;
    }

    if (mark.kind === "quoted") {
      const verse = ayahOf(corpus, mark.reference);
      if (!verse) {
        const reason = `الأسبوع ${week}: ${id} يقتبس ${mark.reference}، وليس آية في مصحف المستودع`;
        refusals.push(reason);
        verdicts.push({ id, kind: "quoted", state: "refused", reference: mark.reference, reason });
        continue;
      }
      const quote = verifyQuotedStretch({
        words: mark.words,
        reference: mark.reference,
        verseText: verse.text,
        segmentText: segment.text,
      });
      if (quote.status === "flagged") {
        const reason = `الأسبوع ${week}: ${id} يقتبس ${mark.reference} والفحص يرفضه — ${quote.reason}`;
        refusals.push(reason);
        verdicts.push({ id, kind: "quoted", state: "refused", reference: mark.reference, reason: quote.reason });
        continue;
      }
      quotedStretches += 1;
      quotedWords += quote.words;
      verdicts.push({ id, kind: "quoted", state: "verified", words: quote.words, reference: mark.reference });
      const screen = screenForContradiction({ segmentText: segment.text, verseText: verse.text });
      clausesRead += screen.checkedClauses;
      flagged.push(...screen.flagged.map((clause) => `${id}: ${clause}`));
      continue;
    }

    // A retelling names the verse it rests on, and is measured by that verse's own identifying words.
    const verse = ayahOf(corpus, mark.source);
    if (!verse) {
      const reason = `الأسبوع ${week}: ${id} يقوم على ${mark.source}، وليس آية في مصحف المستودع`;
      refusals.push(reason);
      verdicts.push({ id, kind: "retelling", state: "refused", reference: mark.source, reason });
      continue;
    }
    if (mark.quoted) {
      const quotedVerse = ayahOf(corpus, mark.quoted.reference);
      if (!quotedVerse) {
        const reason = `الأسبوع ${week}: ${id} يقتبس ${mark.quoted.reference}، وليس آية في مصحف المستودع`;
        refusals.push(reason);
        verdicts.push({ id, kind: "retelling", state: "refused", reference: mark.source, reason });
        continue;
      }
      const quote = verifyQuotedStretch({
        words: mark.quoted.words,
        reference: mark.quoted.reference,
        verseText: quotedVerse.text,
        segmentText: segment.text,
      });
      if (quote.status === "flagged") {
        const reason = `الأسبوع ${week}: ${id} يحمل اقتباسًا من ${mark.quoted.reference} يرفضه الفحص — ${quote.reason}`;
        refusals.push(reason);
        verdicts.push({ id, kind: "retelling", state: "refused", reference: mark.source, reason: quote.reason });
        continue;
      }
      quotedStretches += 1;
      quotedWords += quote.words;
    }

    const anchor = verifyRetellingAnchors({ segmentText: segment.text, verseText: verse.text });
    const screen = screenForContradiction({ segmentText: segment.text, verseText: verse.text });
    clausesRead += screen.checkedClauses;
    flagged.push(...screen.flagged.map((clause) => `${id}: ${clause}`));

    if (anchor.status === "anchored") {
      verdicts.push({
        id,
        kind: "retelling",
        state: "anchored",
        reference: mark.source,
        anchors: anchor.anchors,
        anchorsInVerse: anchor.verseAnchors,
        ...(mark.quoted ? { quoted: { words: mark.quoted.words.split(/\s+/).filter(Boolean).length, reference: mark.quoted.reference } } : {}),
      });
      continue;
    }

    // Unanchored. The story may not be: it is the episode's claim about the verse.
    if (id === "story") {
      const reason =
        `الأسبوع ${week}: الحكاية تقوم على ${mark.source} ولا تشترك في أي كلمة من كلماتها المميّزة ` +
        `(0 من ${anchor.verseAnchors})، فلا يمكن وضع دعوى الحلقة عن الآية`;
      refusals.push(reason);
      verdicts.push({ id, kind: "retelling", state: "refused", reference: mark.source, reason });
      continue;
    }
    verdicts.push({
      id,
      kind: "retelling",
      state: "unanchored",
      reference: mark.source,
      anchors: anchor.anchors,
      anchorsInVerse: anchor.verseAnchors,
    });
    notMeasured.push({
      id,
      reference: mark.source,
      why: `تشترك في ${anchor.anchors.length} من ${anchor.verseAnchors} من كلمات الآية المميّزة؛ إعادة حكي لا تصل إليها مقارنة كلمة بكلمة`,
    });
  }

  if (flagged.length) {
    refusals.push(
      `الأسبوع ${week}: أشار فحص التناقض إلى ${flagged.length} جملة في آية تقرأها هذه الحلقة — ` +
        flagged.join(" | ") +
        " (لا أحد يقرأ الفحص الآن، فالإشارة ترفض)",
    );
  }

  const counts = {
    segments: verdicts.length,
    quotedStretches,
    quotedWords,
    retellingAnchored: verdicts.filter((entry) => entry.state === "anchored").length,
    retellingUnanchored: verdicts.filter((entry) => entry.state === "unanchored").length,
    craft: verdicts.filter((entry) => entry.state === "voice").length,
    refused: verdicts.filter((entry) => entry.state === "refused").length,
  };

  const unanchoredIds = verdicts.filter((entry) => entry.state === "unanchored").map((entry) => entry.id);
  const summary =
    `الأسبوع ${week} (${sourceId}): ${counts.quotedStretches} مقطع مقتبس حرفيًا، ${counts.quotedWords} كلمة قوبلت بالمصحف؛ ` +
    `${counts.retellingAnchored} حكاية مسندة إلى كلمات آيتها؛ ` +
    `${counts.retellingUnanchored} إعادة حكي لا تصل إليها مقارنة كلمة بكلمة` +
    (unanchoredIds.length ? ` (${unanchoredIds.join("، ")})` : "") +
    `؛ ${counts.craft} مقطع بصوت البرنامج؛ قرأ فحص التناقض ${clausesRead} جملة وأشار إلى ${flagged.length}` +
    (flagged.length ? " — مرفوض" : "");

  // The question a reader will ask about the segments above, answered where they are reading it.
  const unmeasuredIds = verdicts.filter((entry) => entry.state === "unanchored").map((entry) => entry.id);
  const limits = unmeasuredIds.length
    ? `${unanchoredIds.length} من ${counts.segments} مقاطع هذا الأسبوع (${unanchoredIds.join("، ")}) تقوم على ${sourceId} ` +
      "بصوت البرنامج، ولا تصل إليها مقارنة كلمة بكلمة" +
      (input.season ? ` — وعلى امتداد الموسم ${input.season.unmeasuredSegments} من ${input.season.segments}` : "") +
      ". لا تجتاز فحصًا خاصًا بها. الفحص الوحيد الذي يقرأها هو فحص التناقض: قرأ " +
      `${clausesRead} جملة من هذا الأسبوع` +
      (input.season ? ` (${input.season.clausesRead} على امتداد الموسم)` : "") +
      " ولم يشر إلى شيء، وخلوّ الإشارات يعني أنه لم يجد جملة تناقض الآية — لا أن المقطع صحيح. " +
      "إعادة الحكي الخاطئة تُلتقط هنا فقط إذا ناقضت الآية في جملة يراها الفحص: دعوى خاطئة لا تنفي " +
      "شيئًا مما سمّته الآية تمرّ بلا قراءة، ولا شيء في هذا السجل يدّعي غير ذلك."
    : "كل مقطع في هذا الأسبوع إمّا اقتباس مُثبت، أو حكاية مسندة إلى كلمات آيتها، أو صوت البرنامج، " +
      "فليس في الأسبوع جزء لم يُفحص يحتاج فحص التناقض إلى تغطيته. قرأ " +
      `${clausesRead} جملة ولم يشر إلى شيء؛ وهذا فحص، لا شهادة.`;

  return {
    measurement: {
      week,
      sourceId,
      segments: verdicts,
      counts,
      screen: { clausesRead, flagged },
      notMeasured,
      tafsir: { wired: false, why: TAFSIR_REFUSED },
      summary,
      limits,
      ...(input.season ? { season: input.season } : {}),
    },
    refusals,
  };
}

/**
 * The season's totals, measured the same way as one week.
 *
 * A week's record says "fifteen of forty" so the reader of week 5 knows how much of the programme
 * is like what they are looking at. It is computed rather than typed, because a constant would drift
 * the first time a script changed.
 */
export function measureHadySeason(corpus: MushafCorpus): HadySeasonTotals {
  const totals: HadySeasonTotals = { segments: 0, unmeasuredSegments: 0, clausesRead: 0, flagged: 0 };
  for (const episode of HADY_EPISODES) {
    const segments: EpisodeSegment[] = HADY_SEGMENT_ORDER.map((id, index) => ({
      id,
      text: episode[id],
      ...(index === 2 ? { sourceRefs: [{ kind: episode.sourceKind, reference: episode.sourceId, verified: true }] } : {}),
    }));
    const { measurement } = measureHadyEpisode({
      week: episode.week,
      sourceId: episode.sourceId,
      segments,
      markup: HADY_EPISODE_SEGMENT_MARKUP[episode.week],
      corpus,
    });
    totals.segments += measurement.counts.segments;
    totals.unmeasuredSegments += measurement.counts.retellingUnanchored;
    totals.clausesRead += measurement.screen.clausesRead;
    totals.flagged += measurement.screen.flagged.length;
  }
  return totals;
}

/**
 * The approval one episode gets: its own record, produced here, refused when any segment rests on
 * nothing the gate can see.
 *
 * A human review for the same week, if one is recorded, is folded in as the approving authority -
 * and the gate's measurements travel with it, so a human's approval still says what was and was not
 * checked. Without one, the gate is the approver and the record says so.
 */
export function approveHadyEpisodeForRender(input: {
  week: number;
  sourceId: string;
  segments: readonly EpisodeSegment[];
  markup?: HadyScriptMarkup;
  corpus: MushafCorpus;
  humanReviews?: readonly HadyEpisodeReviewRecord[];
  season?: HadySeasonTotals;
  now: Date;
}): HadyApprovalVerdict {
  const markup = input.markup ?? HADY_EPISODE_SEGMENT_MARKUP[input.week];
  const { measurement, refusals } = measureHadyEpisode({
    week: input.week,
    sourceId: input.sourceId,
    segments: input.segments,
    markup,
    corpus: input.corpus,
    season: input.season,
  });
  if (refusals.length) {
    // The refusal is a record, not only a log line. A refused week has to be as visible after the
    // fact as an approved one, or the panel cannot tell it apart from a seed that never ran.
    const refused: HadyEpisodeRefusalRecord = {
      week: input.week,
      status: "refused",
      refusedBy: { kind: "gate", gate: HADY_GATE_ID, version: HADY_GATE_VERSION },
      reviewedAt: input.now.toISOString(),
      shown: {
        scriptSha256: hadyScriptSha256(input.segments),
        artifact:
          `hady verification gate ${HADY_GATE_ID} v${HADY_GATE_VERSION}: the episode's five segments, ` +
          "measured one by one against public/quran/mushaf-hafs.json",
        sourceId: input.sourceId,
      },
      reasons: refusals,
      measured: measurement,
    };
    return { approved: false, week: input.week, reason: refusals.join(" | "), record: refused, measurement };
  }
  const human = resolveHadyEpisodeReview(input.humanReviews ?? [], input.week, input.segments, input.sourceId);
  const approvedBy: HadyApprovalAuthority = human.approved
    ? { kind: "human", reviewer: human.review.reviewer }
    : { kind: "gate", gate: HADY_GATE_ID, version: HADY_GATE_VERSION };
  return {
    approved: true,
    record: {
      week: input.week,
      status: "approved",
      approvedBy,
      ...(human.approved ? { reviewer: human.review.reviewer } : {}),
      reviewedAt: input.now.toISOString(),
      shown: {
        scriptSha256: hadyScriptSha256(input.segments),
        artifact:
          `hady verification gate ${HADY_GATE_ID} v${HADY_GATE_VERSION}: the episode's five segments, ` +
          "measured one by one against public/quran/mushaf-hafs.json",
        sourceId: input.sourceId,
      },
      measured: measurement,
    },
  };
}

/**
 * The renderer's half: is this row's record the record of this row?
 *
 * The row is not trusted. The script is re-measured here, and a record whose counts, digest, week or
 * source do not match what the gate now measures is refused - a record cannot outlive the text it
 * was made for.
 */
export function verifyHadyApprovalForRender(input: {
  review: unknown;
  week: number;
  sourceId: string;
  segments: readonly EpisodeSegment[];
  markup?: HadyScriptMarkup;
  corpus: MushafCorpus;
}): { ok: true; record: HadyEpisodeApprovalRecord } | { ok: false; reason: string } {
  const review = input.review && typeof input.review === "object" ? (input.review as Record<string, unknown>) : null;
  if (!review) return { ok: false, reason: "the row carries no approval record" };
  if (review.status !== "approved") return { ok: false, reason: "the row's approval record is not approved" };

  const approvedBy = review.approvedBy as HadyApprovalAuthority | undefined;
  if (!approvedBy || (approvedBy.kind !== "gate" && approvedBy.kind !== "human")) {
    return { ok: false, reason: "the row's approval record does not say who approved it" };
  }
  if (approvedBy.kind === "gate" && (!approvedBy.gate?.trim() || !Number.isInteger(approvedBy.version))) {
    return { ok: false, reason: "the row's approval names a gate without a gate id and version" };
  }
  if (approvedBy.kind === "human") {
    const name = String(approvedBy.reviewer ?? "").trim();
    if (!name) return { ok: false, reason: "the row's approval claims a human reviewer but names nobody" };
    if (name.startsWith("system:")) return { ok: false, reason: "a machine cannot be recorded as the human approver" };
  }

  const shown = review.shown && typeof review.shown === "object" ? (review.shown as Record<string, unknown>) : null;
  const digest = hadyScriptSha256(input.segments);
  if (!shown || typeof shown.scriptSha256 !== "string" || !/^[a-f0-9]{64}$/i.test(shown.scriptSha256)) {
    return { ok: false, reason: "the row's approval records no digest of the script it approved" };
  }
  if (String(shown.scriptSha256).toLowerCase() !== digest) {
    return { ok: false, reason: "the script has changed since it was approved; the record does not cover this text" };
  }
  if (shown.sourceId !== input.sourceId) {
    return { ok: false, reason: `the approval covers a different source (${String(shown.sourceId)})` };
  }

  const { measurement, refusals } = measureHadyEpisode({
    week: input.week,
    sourceId: input.sourceId,
    segments: input.segments,
    markup: input.markup ?? HADY_EPISODE_SEGMENT_MARKUP[input.week],
    corpus: input.corpus,
  });
  if (refusals.length) {
    return { ok: false, reason: "the script no longer passes the gate: " + refusals.join(" | ") };
  }

  const recorded = review.measured as HadyEpisodeMeasurement | undefined;
  if (!recorded || typeof recorded !== "object") {
    return { ok: false, reason: "the row's approval does not say what was measured; a bare approval approves nothing" };
  }
  if (recorded.week !== input.week || recorded.sourceId !== input.sourceId) {
    return { ok: false, reason: `the measurements on the row belong to week ${String(recorded.week)} (${String(recorded.sourceId)})` };
  }
  const recordedCounts = recorded.counts ?? ({} as HadyEpisodeMeasurement["counts"]);
  for (const key of Object.keys(measurement.counts) as Array<keyof HadyEpisodeMeasurement["counts"]>) {
    if (recordedCounts[key] !== measurement.counts[key]) {
      return {
        ok: false,
        reason:
          `the row says ${String(recordedCounts[key])} ${key} but the script measures ${measurement.counts[key]}; ` +
          "the record no longer describes this text",
      };
    }
  }

  const recordedScreen = recorded.screen ?? { clausesRead: -1, flagged: [] };
  if (recordedScreen.clausesRead !== measurement.screen.clausesRead) {
    return {
      ok: false,
      reason:
        `the row says the contradiction screen read ${String(recordedScreen.clausesRead)} clause(s) but the script has ` +
        `${measurement.screen.clausesRead}; the record was written for different text`,
    };
  }

  return { ok: true, record: review as unknown as HadyEpisodeApprovalRecord };
}

/**
 * The record a row carries, if it carries one - an approval or a refusal.
 *
 * The seed writes it into `content.hadyReview`; the admin page and any other reader of the row go
 * through here so that "is this a record?" is answered once. Structural on purpose: a row from
 * before this existed has none, and a row whose record is missing its measurements is read as no
 * record at all - an approval nobody can inspect is not one to present.
 *
 * A refusal is read the same way as an approval, because the panel has to show it: the state this
 * function used to return for a refused week was null, which the page rendered as an ordinary row
 * with no record - indistinguishable from a seed that never fired.
 */
export function readHadyApprovalRecord(content: unknown): HadyEpisodeRecord | null {
  if (!content || typeof content !== "object" || Array.isArray(content)) return null;
  const candidate = (content as Record<string, unknown>).hadyReview;
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) return null;
  const record = candidate as Record<string, unknown>;
  if (record.status !== "approved" && record.status !== "refused") return null;
  const authority = record.status === "approved" ? record.approvedBy : record.refusedBy;
  if (!authority || typeof authority !== "object") return null;
  const measured = record.measured;
  if (!measured || typeof measured !== "object") return null;
  if (!(measured as Record<string, unknown>).counts) return null;
  if (record.status === "refused") {
    const reasons = record.reasons;
    if (!Array.isArray(reasons) || reasons.length === 0) return null;
    if (!reasons.every((entry) => typeof entry === "string" && entry.trim().length > 0)) return null;
  }
  return record as unknown as HadyEpisodeRecord;
}
