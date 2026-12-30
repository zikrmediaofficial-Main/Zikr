import { countLaylNarrationWords } from "../data/layl-program";
import { MEASURED_NARRATION_RATE, secondsForWords } from "./narration-rate";

/**
 * One shape for every scripted ZIKR programme.
 *
 * «دقيقتين مع ليل» and «دقيقتين مع هادي» are the same thing twice: a topic, a source that is
 * quoted and never regenerated, and a fixed number of spoken sections that have to fill a
 * two-minute episode. Layl speaks it as one continuous narration; Hadi speaks it as five named
 * sections. Both are described here so a third and fourth programme can be added without
 * inventing a new structure.
 *
 * Two rules hold for every beat:
 * - The religious text is quoted from the mushaf or the hadith collection. A beat that cannot
 *   be written without inventing a ruling or a hadith stays empty, with a note, rather than
 *   filled with something plausible.
 * - The narration rate is the pinned one the render contract uses (90 words a minute), so a
 *   beat sheet's seconds are the seconds the video will actually run, not a guess.
 */

/**
 * The rate every programme is narrated at, from the one table that holds it.
 *
 * This was pinned at 90 words a minute, and nothing anywhere recorded why: it matched neither the
 * renderer's measured 11 characters a second (about 120 words a minute) nor the Hady show's 150. The
 * beat sheets are planning documents, so they take the measured rate and the table carries the reason.
 */
export const NARRATION_WORDS_PER_MINUTE = MEASURED_NARRATION_RATE.wordsPerMinute;

/**
 * What the clay character has to do. A beat marked `still` can be rendered from a single
 * frame with a slow camera push; every other cue needs the character rigged and moved, which
 * is the difference between a cheap episode and an expensive one.
 */
export type MovementCue = "still" | "to-camera" | "lantern" | "hand-on-chest" | "walk-in" | "seated";

export const MOVEMENT_LABELS_AR: Record<MovementCue, string> = {
  still: "ثابت — لقطة واحدة مع حركة كاميرا بطيئة",
  "to-camera": "بيلتفت للكاميرا ويكلّم المشاهد",
  lantern: "بيرفع الفانوس لفوق والنور بيزيد على وشه",
  "hand-on-chest": "بيحط إيده على صدره",
  "walk-in": "بيمشي داخل الكادر من بعيد",
  seated: "قاعد، بيتنفس بهدوء",
};

export type Beat = {
  id: string;
  labelAr: string;
  /** Word budget the beat has to land inside. */
  words: [number, number];
  movement: MovementCue;
};

/**
 * Layl's five beats, in the order he speaks them.
 *
 * The intent of this sheet is the duration, not the word count: «مع ليل» is a five-minute show and the
 * words are the means to it. The budgets are set from the duration at the measured rate - 445 to 605
 * words is 222 to 302 seconds at 120 words a minute - against a 300-second target and a 360-second
 * ceiling, so a script written slightly long is not trimmed.
 *
 * Seven movements, not five stretched. A five-minute episode is a different piece of work from a
 * two-minute one: it tells a story rather than announcing one, and it needs the turn inside that story
 * and the meaning drawn out afterwards. `turn` and `meaning` are the two beats that did not exist at two
 * minutes, and they are where the resolved hadith actually live - Bukhari 4418 alone holds a whole arc,
 * and the arc is the shape this sheet follows.
 */
/**
 * Layl's seven beats, with the budgets the owner set.
 *
 * Two of these numbers were wrong in the same way, and the way matters more than the numbers.
 *
 * The source band was 40 to 55, derived from episode 1, which quotes one short verse. It was then
 * applied as though it were a property of the show. Episode 2 quotes the du'a of Yunus in full and
 * the verse it belongs to, and lands at 107 words; episode 3 quotes a hadith of Ka'b ibn Malik and
 * the verse of at-Tawbah, and lands at 63. Neither is a badly shaped episode. They are differently
 * shaped episodes, and a band written for the one case its author had in front of them flags every
 * case that is not that one - the same defect as the 180-second ceiling and the 90-word narration
 * rate. So the source band now says what a source beat is: one to three short texts, whose length
 * follows the quotation rather than a word count. The floor is 40 because a beat with less than that
 * has not really read the text it names. The ceiling is 110, and a source beat over it means the
 * episode is quoting too much at once - three long texts stacked - not that the episode is wrong.
 *
 * The hook was 30 to 45, and two finished episodes came in at 46 and 51 words. A band that is a word
 * too tight is not catching writing that is a word too long; it is reporting itself. It is now 30 to
 * 55, which is the length of a spoken opening that sets up a five-minute episode without becoming
 * the episode.
 */
export const LAYL_BEATS: readonly Beat[] = [
  { id: "hook", labelAr: "الخطّاف", words: [30, 55], movement: "to-camera" },
  { id: "story", labelAr: "الحكاية", words: [150, 200], movement: "still" },
  { id: "turn", labelAr: "التحوّل", words: [70, 95], movement: "lantern" },
  // The band follows the quotation. Over 110 means the episode is quoting too much at once.
  { id: "source", labelAr: "النص والمرجع", words: [40, 110], movement: "lantern" },
  { id: "meaning", labelAr: "المعنى", words: [80, 105], movement: "hand-on-chest" },
  { id: "step", labelAr: "خطوة عملية", words: [50, 70], movement: "hand-on-chest" },
  { id: "close", labelAr: "الخاتمة", words: [25, 35], movement: "to-camera" },
];

/**
 * Hadi's five sections, with the budgets the owner set: opening 24 to 48 words, advice 55 to
 * 90, story 105 to 160, reflection 34 to 62, closing 18 to 38.
 */
export const HADY_BEATS: readonly Beat[] = [
  { id: "hook", labelAr: "الافتتاحية", words: [24, 48], movement: "to-camera" },
  { id: "advice", labelAr: "النصيحة", words: [55, 90], movement: "hand-on-chest" },
  { id: "story", labelAr: "القصة", words: [105, 160], movement: "still" },
  { id: "reflection", labelAr: "التأمل", words: [34, 62], movement: "seated" },
  { id: "closing", labelAr: "الخاتمة", words: [18, 38], movement: "to-camera" },
];

export function wordsToSeconds(words: number): number {
  return Math.round(secondsForWords(words) * 10) / 10;
}

export type BeatReading = Beat & {
  /** Words this section actually carries, 0 when it is empty. */
  count: number;
  seconds: number;
  /** Empty sections are named, never filled to hit a budget. */
  note: string | null;
};

function readBeat(beat: Beat, text: string): BeatReading {
  const trimmed = text.trim();
  const count = trimmed ? countLaylNarrationWords(trimmed) : 0;
  const [min, max] = beat.words;
  let note: string | null = null;
  if (!trimmed) {
    note = "فاضي بقصد: مفيش مادة موثّقة تكفي الجزء ده، وما ينفعش يتكتب من غير مصدر.";
  } else if (count < min) {
    note = `أقصر من الحد (${count} من ${min} كلمة) — الجزء محتاج مادة إضافية من نفس المصدر.`;
  } else if (count > max) {
    note = `أطول من الحد (${count} من ${max} كلمة) — لازم يتقصّر قبل التسجيل.`;
  }
  return { ...beat, count, seconds: wordsToSeconds(count), note };
}

/**
 * Layl's narration is one block of paragraphs, so the beats are read positionally: paragraph
 * one is the hook, the last is the close, and the middle three are the story, the source and
 * the step. A script that does not have five paragraphs is reported rather than guessed at.
 */
export function buildLaylBeatSheet(script: string): {
  beats: BeatReading[];
  totalSeconds: number;
  complete: boolean;
  paragraphCount: number;
} {
  const paragraphs = script.split(/\n{2,}/).map((part) => part.trim()).filter(Boolean);
  const complete = paragraphs.length === LAYL_BEATS.length;
  // A script written to the pattern has one paragraph per beat. One that does not is read
  // proportionally so its timing is still usable, and every beat says the script has to be
  // rewritten to the beat structure before it is recorded.
  // Each paragraph belongs to exactly one beat, so nothing is counted twice. A short script
  // leaves the later beats empty and named, which is the honest reading: it has no closing.
  const beats = LAYL_BEATS.map((beat, index) => {
    const text = index < paragraphs.length ? paragraphs[index] : "";
    const reading = readBeat(beat, text);
    return complete
      ? reading
      : { ...reading, note: reading.note ?? "السيناريو الحالي مش مكتوب على الأجزاء الخمسة — لازم يتكتب من الأول على الخمس أجزاء." };
  });
  const totalSeconds = Math.round(beats.reduce((sum, beat) => sum + beat.seconds, 0) * 10) / 10;
  return { beats, totalSeconds, complete, paragraphCount: paragraphs.length };
}

/** Hadi's sections are named, so each one is read by name and never by position. */
export function buildHadySectionSheet(sections: Record<string, string>): { beats: BeatReading[]; totalSeconds: number } {
  const beats = HADY_BEATS.map((beat) => readBeat(beat, sections[beat.id] ?? ""));
  const totalSeconds = Math.round(beats.reduce((sum, beat) => sum + beat.seconds, 0) * 10) / 10;
  return { beats, totalSeconds };
}

/**
 * The movement plan: which beats need the character rigged, and which can be a still. The
 * renderer reads this to decide what to animate, and the studio shows it so the owner can see
 * what he is paying for before he generates.
 */
export function movementPlan(beats: readonly Beat[]): { moving: Beat[]; still: Beat[] } {
  return {
    moving: beats.filter((beat) => beat.movement !== "still"),
    still: beats.filter((beat) => beat.movement === "still"),
  };
}
