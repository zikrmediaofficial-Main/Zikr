/**
 * Whether a film may go out without a person looking at it.
 *
 * The owner's instruction is that approval is his and no film waits for him, so a film that generated
 * successfully is approved and scheduled to its slot by itself. The whole safety of that rests on what
 * "successfully generated" means, and it cannot mean "the render finished": today a film rendered, the
 * publisher reported success, and nothing published, which is the same false green in the other direction.
 * It means the gates passed, and each gate is a refusal rather than a warning, because a warning in an
 * unattended run at 04:30 is a film on the channel.
 *
 * Four gates, and every one records what it measured beside the threshold it measured against - not only
 * the failing ones. A record that says "verses ok" and nothing about what was compared cannot be
 * re-examined when the mushaf source or the motion floor changes, and re-examining it is the point of
 * keeping it.
 *
 * This function is pure: it takes measurements and returns a decision. The caller does the effects - the
 * record, the scheduled_at, the queue row - because approval and enqueue have to be one step, or a film is
 * placed and never published.
 */
import {
  TTS_NARRATION_SOURCE_ID,
  assertFilmAudioRights,
  type FilmAudioProvenance,
} from "../../media/services/video-audio-source";
import { type RenderLengthClass } from "./legacy-render-envelope";
import { MEDIA_MAX_DURATION_SECONDS, MEDIA_MAX_LONG_FORM_SECONDS } from "./video-frame-diversity";
import { QURAN_MIN_NARRATION_SECONDS } from "./quran-verse-span";

export type AutoApprovalGateId = "verses" | "audioRights" | "copy" | "media";

export type AutoApprovalGate = {
  id: AutoApprovalGateId;
  ok: boolean;
  /**
   * True when no re-render can change this gate's answer.
   *
   * A length refusal is the case that made this necessary: a film measured at 18.2 seconds against a
   * 25-30s envelope will be 18.2 seconds on the third attempt too, so a bounded retry still spends
   * three renders to learn what the first one measured. A permanent refusal fails the row once, names
   * the measurement and the threshold, and stops. Absent means the gate is worth another attempt.
   */
  permanent?: boolean;
  /** What was measured, in words a person can check: "3 of 3 verses matched". */
  measured: string;
  /** What it was measured against: "every verse matches the mushaf". */
  threshold: string;
  /** Present when the gate repaired the film instead of refusing it, with the original kept here. */
  repaired?: AutoApprovalCopyRepair;
};

export type AutoApprovalRecord = {
  engine: "zikr_video_factory";
  version: string;
  gates: readonly AutoApprovalGate[];
};

export type AutoApprovalDecision =
  | { approved: true; record: AutoApprovalRecord }
  | { approved: false; gate: AutoApprovalGateId; record: AutoApprovalRecord; reason: string; permanent?: boolean };

/**
 * The version is bumped whenever a gate measures something different, because a record is only worth keeping
 * if a reader can tell which rule produced it. v3 is the quran window: a v2 record on a quran film was judged
 * against the 25-30 second shorts window, and reading it as if it had been judged against the quran one would
 * say a film passed a rule it never met.
 */
export const AUTO_APPROVAL_VERSION = "2026-12-21-auto-approval-v3";
/**
 * The ceiling the factory films at, and the floor under it.
 *
 * These are a measurement, not an instruction. On 17 December a views reading across twenty factory films put
 * length first: films of 25 seconds or less had a median of 28.5 views, films longer than 25 a median of 3.0,
 * and that day's own batch differed in length alone - 30, 41 and 49 seconds against 345, 120 and 72 views.
 * The window below is that evidence turned into a threshold (commit 666ea3af, PR #938).
 *
 * It said "the owner's numbers, not mine" until 21 December, and nothing supported that: no message, no
 * instruction, and a search of the memory vault returned nothing. A comment that manufactures his authority
 * for a number he never gave is how a measurement becomes a briefing, so it now says what it is.
 */
/**
 * The floor moved from 25 to 20 on 2027-01-01, and the reason is arithmetic rather than taste.
 *
 * The window has to be wider than the voice's variance or the gate is refusing arithmetic, not films. This
 * voice has been measured at 8.5 and 9.8 characters a second on the pipeline's own audio, a spread of about
 * 15%, and 25-30 is a window 20% wide. So the band of text lengths that landed inside at both readings was
 * about eleven characters wide (237-248), and nothing in the corpus sits there on purpose: of the 45 rows the
 * factory has to rebuild, 13 read at 20.4 to 27.7 seconds - under the floor at one pass, past the ceiling at
 * two - and every one of them was refused for a length its own text could not avoid. The floor is 20 so a
 * dhikr or a dua that reads in 20 to 24 seconds becomes a film rather than a refusal, and a doubled
 * repetition lands inside the window instead of overshooting it.
 *
 * The quran floor (60, QURAN_MIN_NARRATION_SECONDS) and the long-form ceiling (300,
 * MEDIA_MAX_LONG_FORM_SECONDS) are untouched: a quran film is recitation measured against its own floor, and
 * a long-form film is measured against the render's ceiling. They are different questions.
 */
export const AUTO_FILM_MIN_SECONDS = 20;
export const AUTO_FILM_MAX_SECONDS = 30;
/**
 * The quran window, which cannot be the shorts one, and where its floor lands.
 *
 * The same pipeline requires at least QURAN_MIN_NARRATION_SECONDS of recitation in a quran film, so a film
 * that satisfies its own floor sits at the shorts ceiling and any tail puts it over: the two rules could not
 * both be met, and on 21 December one film failed in one direction on its first render (33.4s) and the other
 * on its second (10.0s). A quran film is measured from its own floor to the ceiling the P08 technical QA
 * already applies to every render, which is the same 135 the render envelope uses.
 *
 * The floor is a floor on a span, not on a film, and that is the short-surah rule. A span is a passage the
 * seeder chose out of a chapter - joined to the next ayah, and to a third when the join is measured short -
 * and a passage under the recitation floor is the thing QURAN_MIN_NARRATION_SECONDS
 * exists to refuse: too little recitation to be worth a film. A whole chapter is not a choice, it is the
 * surah - Al-Ikhlas is 25.4 seconds and Al-Kawthar 26.6 - and holding those to a one-minute floor would
 * refuse three of the bundled chapters for being the length they are. So a whole chapter is filmed whole and
 * measured only against the ceiling, and a span that cannot reach the floor is refused at the seeder rather
 * than rendered and refused here.
 */
/** The floor is the recitation floor itself, not a second number that happens to match it. */
export const QURAN_FILM_MIN_SECONDS = QURAN_MIN_NARRATION_SECONDS;
export const QURAN_FILM_MAX_SECONDS = MEDIA_MAX_DURATION_SECONDS;
/**
 * The length class a row declares at the door, from the length it intends to be.
 *
 * The media gate reads a row's class and, when the row declares none, measures it against the shorts
 * envelope and says so. That default was the whole of the defect on 21 December: two finished 35-second
 * films were refused four times each as "35.3s long" against "25-30s (the row declares no length class, so
 * the shorts envelope applies)". Nothing about those films was wrong; the gate was answering a question the
 * row had declined to answer, and the default was wrong. So the writer states the fact and the gate has
 * nothing left to guess.
 *
 * The threshold is the short envelope of the row's own category, because that is the number the class is
 * about: a quran film is long-form past the 135 the render applies to a short-format render, and every other
 * film is long-form past the 25-30 the approval gate measures shorts against. Null means the intended length
 * is unknown, and an unknown length is a refusal at the writer - not a row the gate has to classify.
 */
export function declaredLengthClass(
  intendedSeconds: number,
  category: string | undefined,
): "long" | "short" | null {
  if (!Number.isFinite(intendedSeconds) || intendedSeconds <= 0) return null;
  const shortEnvelopeSeconds = category === "quran" ? QURAN_FILM_MAX_SECONDS : AUTO_FILM_MAX_SECONDS;
  return intendedSeconds > shortEnvelopeSeconds ? "long" : "short";
}

/** A frame this dark is a poster frame a viewer swipes past; the shipped card films measured 3.8. */
export const AUTO_FILM_MIN_FIRST_FRAME_LUMA = 12;
/** Below this share of moving frames a film measures as a still. */
export const AUTO_FILM_MIN_MOTION_SHARE = 0.5;
/**
 * The first line has to survive a collapsed description on a phone. This number is a target, not a
 * measurement.
 *
 * It was written on 2026-12-18 in the same commit that created this gate (666ea3af, PR #938), and the only
 * thing that commit says about it is that it replaced "a 560 figure nobody could locate". No collapsed
 * description on a phone was ever measured against it, and nothing in the repository records what one
 * actually shows. Until somebody measures one, it does not get to kill a film: a caption is fixable in a
 * way a bad render is not, so the copy gate cuts the first line to fit and records what it cut, keeping the
 * original. On 2026-12-21 three characters over this number discarded two finished 35-second films.
 */
export const AUTO_FILM_MAX_FIRST_LINE = 100;

/** What the copy gate changed, and what it changed it from. */
export type AutoApprovalCopyRepair = {
  field: "firstLine";
  original: string;
  value: string;
  originalCharacters: number;
  characters: number;
};

/**
 * Cut a line at a word boundary so it fits, or null when it already fits or there is no boundary to cut at.
 *
 * Never mid-word, and never to nothing: a caption cut inside a word reads as a mistake and a caption cut to
 * an empty string is no caption at all, so a line with no boundary inside the limit is left for the gate to
 * report rather than mangled.
 */
export function truncateFirstLineAtWordBoundary(line: string, limit: number): string | null {
  const text = (line ?? "").trim();
  if (text.length <= limit) return null;
  const within = text.slice(0, limit);
  const lastSpace = within.search(/\s\S*$/u);
  const cut = lastSpace > 0 ? within.slice(0, lastSpace).trim() : "";
  return cut.length > 0 ? cut : null;
}

export type AutoApprovalInput = {
  verses: { state: "match" | "mismatch" | "not_measured"; detail: string };
  audio: {
    sourceId: unknown;
    urls: readonly unknown[];
    /**
     * What the producing step wrote about the audio it made. Absent means nobody recorded it, and that is a
     * refusal: the gate cannot tell a narration it owns from a recording it has no licence for.
     */
    provenance?: FilmAudioProvenance | null;
  };
  copy: {
    title: string;
    description: string;
    credit: string;
    /** Each platform's own ceiling for the caption it will accept. */
    platforms: readonly { platform: string; limit: number }[];
  };
  /**
   * `lengthClass` is the row's own declaration of what kind of film it is, read by `renderLengthClass`
   * and never guessed from the duration: absent is `unknown`, and unknown is measured against the
   * stricter envelope.
   */
  media: {
    seconds: number;
    firstFrameLuma: number;
    motionShare: number;
    lengthClass?: RenderLengthClass;
    /** The row's category, which decides which duration envelope applies: quran has its own. */
    category?: string;
    /**
     * Whether this film is a span cut out of a chapter rather than the chapter itself. A quran span is held
     * to the recitation floor; a whole chapter is not, because its length is the surah's.
     */
    quranSpan?: boolean;
  };
};

function verseGate(verses: AutoApprovalInput["verses"]): AutoApprovalGate {
  return {
    id: "verses",
    ok: verses.state === "match",
    measured: verses.state === "not_measured" ? `not measured: ${verses.detail}` : `${verses.state}: ${verses.detail}`,
    threshold: "every verse matches the mushaf; an unmeasured verse counts as a refusal",
  };
}

function audioGate(audio: AutoApprovalInput["audio"]): AutoApprovalGate {
  const verdict = assertFilmAudioRights(audio);
  return {
    id: "audioRights",
    ok: verdict.ok,
    measured: verdict.ok
      ? verdict.sourceId === TTS_NARRATION_SOURCE_ID
        ? "the film's audio is narration our voice step produced, so there is no recording to license"
        : `source ${verdict.sourceId} in the register, every URL on its host`
      : verdict.reason,
    threshold:
      "a film that plays a recording names a source in the rights register and plays only on that source's hosts; " +
      "a film whose audio our voice step produced passes; a film that records neither is refused",
  };
}

function copyGate(copy: AutoApprovalInput["copy"]): AutoApprovalGate {
  const firstLine = copy.description.split("\n")[0]?.trim() ?? "";
  const problems: string[] = [];
  if (!copy.title.trim()) problems.push("no title");
  if (!copy.description.trim()) problems.push("no description");
  if (!copy.credit.trim()) problems.push("no credit line");
  // The first line is repaired, not judged: the target is unmeasured (see AUTO_FILM_MAX_FIRST_LINE) and a
  // caption may not kill a film. Only a line with no word boundary inside the limit is refused, because
  // cutting it there would be the mangling this gate exists to prevent.
  const overLimit = firstLine.length > AUTO_FILM_MAX_FIRST_LINE;
  const repairedFirstLine = overLimit ? truncateFirstLineAtWordBoundary(firstLine, AUTO_FILM_MAX_FIRST_LINE) : null;
  if (overLimit && !repairedFirstLine) {
    problems.push(`first line ${firstLine.length} characters with no word boundary inside ${AUTO_FILM_MAX_FIRST_LINE}`);
  }
  const longest = Math.max(copy.description.length, copy.title.length + copy.description.length);
  for (const platform of copy.platforms) {
    if (longest > platform.limit) problems.push(`${platform.platform} cuts at ${platform.limit}`);
  }
  const repaired: AutoApprovalCopyRepair | undefined = repairedFirstLine
    ? {
        field: "firstLine",
        original: firstLine,
        value: repairedFirstLine,
        originalCharacters: firstLine.length,
        characters: repairedFirstLine.length,
      }
    : undefined;
  return {
    id: "copy",
    ok: problems.length === 0,
    measured:
      problems.length === 0
        ? repaired
          ? `title ${copy.title.length} and description ${copy.description.length} characters, credit present, first line cut from ${firstLine.length} to ${repaired.characters} characters at a word boundary (the original is kept in the record)`
          : `title ${copy.title.length} and description ${copy.description.length} characters, credit present, first line ${firstLine.length}`
        : problems.join(", "),
    threshold:
      `title, description and credit present; first line at most ${AUTO_FILM_MAX_FIRST_LINE} characters, and a ` +
      "first line over it is cut at a word boundary rather than refused; " +
      "the description inside every platform's own cut",
    ...(repaired ? { repaired } : {}),
  };
}

/**
 * The duration envelope for the kind of film this is.
 *
 * The 25-30s window is the shorts envelope, and applying it to a long-form episode fails the film for
 * being the kind of film it is. On 2026-12-20 three long-form films of 113.8s, 118.0s and 156.5s were
 * refused by it, which reads as a quality judgement and is not one. A long-form film is measured against
 * the long-form ceiling the technical QA already applies to every render, and the gate says plainly that
 * the shorts window does not apply to it. The picture measurements below still apply to both: a poster
 * frame and a still film are defects in either class.
 */
function durationEnvelope(
  lengthClass: RenderLengthClass,
  quran?: { span: boolean },
): { min: number; max: number; words: string } {
  // A quran SPAN is asked first, and that order is the rule: the span floor is about how much recitation
  // the film carries, not about what length class its row declares. Asked the other way, a long-form row
  // had min 0 before the floor was consulted, so a 15-second span was approved as a film.
  //
  // Only the span is asked first. A quran CHAPTER is a film whose length is the surah's, so it is measured
  // against the long-form ceiling when the row declares long-form and against the quran ceiling otherwise -
  // asking every quran film first made a long chapter answer to the quran ceiling and lost it its ceiling.
  if (quran?.span) {
    return {
      min: QURAN_FILM_MIN_SECONDS,
      max: QURAN_FILM_MAX_SECONDS,
      words: `quran span ${QURAN_FILM_MIN_SECONDS}-${QURAN_FILM_MAX_SECONDS}s (its recitation floor to the render ceiling)`,
    };
  }
  if (lengthClass === "long") {
    return {
      min: 0,
      max: MEDIA_MAX_LONG_FORM_SECONDS,
      words: `long-form film: at most ${MEDIA_MAX_LONG_FORM_SECONDS}s (the ${AUTO_FILM_MIN_SECONDS}-${AUTO_FILM_MAX_SECONDS}s shorts envelope does not apply)`,
    };
  }
  if (quran) {
    // The quran window is not the shorts window and it is not a quality judgement either: the recitation
    // floor puts a quran film past 25-30s by construction, so the film is measured against the render
    // ceiling instead.
    return {
      min: 0,
      max: QURAN_FILM_MAX_SECONDS,
      words: `quran chapter up to ${QURAN_FILM_MAX_SECONDS}s (a whole chapter is filmed whole, so the ${QURAN_FILM_MIN_SECONDS}s span floor does not apply)`,
    };
  }
  return {
    min: AUTO_FILM_MIN_SECONDS,
    max: AUTO_FILM_MAX_SECONDS,
    words:
      `${AUTO_FILM_MIN_SECONDS}-${AUTO_FILM_MAX_SECONDS}s` +
      (lengthClass === "unknown" ? " (the row declares no length class, so the shorts envelope applies)" : ""),
  };
}

function mediaGate(media: AutoApprovalInput["media"]): AutoApprovalGate {
  const lengthClass: RenderLengthClass = media.lengthClass ?? "unknown";
  const envelope = durationEnvelope(
    lengthClass,
    media.category === "quran" ? { span: media.quranSpan === true } : undefined,
  );
  const problems: string[] = [];
  // Whether the length itself is outside the envelope. That answer cannot move on a re-render of the
  // same row, which is what makes the refusal permanent; luminance and motion can.
  const lengthOutOfEnvelope = !(media.seconds >= envelope.min && media.seconds <= envelope.max);
  if (lengthOutOfEnvelope) {
    problems.push(
      lengthClass === "long"
        ? `${media.seconds.toFixed(1)}s long, over the ${MEDIA_MAX_LONG_FORM_SECONDS}s long-form ceiling`
        : `${media.seconds.toFixed(1)}s long`,
    );
  }
  if (!(media.firstFrameLuma >= AUTO_FILM_MIN_FIRST_FRAME_LUMA)) {
    problems.push(`first frame luminance ${media.firstFrameLuma.toFixed(1)}`);
  }
  if (!(media.motionShare >= AUTO_FILM_MIN_MOTION_SHARE)) {
    problems.push(`${(media.motionShare * 100).toFixed(0)}% of frames move`);
  }
  return {
    id: "media",
    ok: problems.length === 0,
    permanent: problems.length > 0 && lengthOutOfEnvelope,
    measured:
      problems.length === 0
        ? `${media.seconds.toFixed(1)}s${lengthClass === "long" ? " (long-form)" : ""}, first frame ${media.firstFrameLuma.toFixed(1)}, ${(media.motionShare * 100).toFixed(0)}% of frames move`
        : problems.join(", "),
    threshold:
      `${envelope.words}, first frame at least ${AUTO_FILM_MIN_FIRST_FRAME_LUMA} ` +
      `luminance, at least ${(AUTO_FILM_MIN_MOTION_SHARE * 100).toFixed(0)}% of frames moving`,
  };
}

export function evaluateAutoApproval(input: AutoApprovalInput): AutoApprovalDecision {
  const gates = [verseGate(input.verses), audioGate(input.audio), copyGate(input.copy), mediaGate(input.media)];
  const record: AutoApprovalRecord = { engine: "zikr_video_factory", version: AUTO_APPROVAL_VERSION, gates };
  const failed = gates.find((gate) => !gate.ok);
  if (!failed) return { approved: true, record };
  return { approved: false, gate: failed.id, record, reason: `${failed.id}: ${failed.measured}`, permanent: failed.permanent === true };
}
