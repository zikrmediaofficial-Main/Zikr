/**
 * What each segment of each هادي script rests on, marked before any gate reads it.
 *
 * The decision this records: a film's text may not publish unless every segment is either quoted from a
 * source that can be checked, or a retelling that names the source it rests on. That rule cannot run on
 * data with no kinds, so the kinds come first and the gate comes after - and marking the eight scripts
 * was the only way to find out whether this programme can be verified at all.
 *
 * The rule used here, applied to the text as it is written, without changing a word:
 *
 *  - `quoted`      the segment reproduces a stretch of the verse's words, and `words` is that stretch as
 *                  it appears in the script. Only a stretch a reader can check word for word counts; a
 *                  near-quote in Egyptian Arabic is not one, because the words are not the verse's.
 *  - `retelling`   the segment reports what the verse or its story says - a paraphrase, a narration, or a
 *                  claim about what happened - and names the verse it rests on. Where a retelling also
 *                  reproduces a stretch of the verse, that stretch is recorded on the segment, because a
 *                  segment that quotes four words inside a paraphrase must not be certified as a quote.
 *  - `craft`       the segment rests on nothing: it addresses the viewer rather than the text. Not a
 *                  gap to fill and not a defect - it is the show's own voice, on the record as such.
 *                  Forcing a verse onto «اتصل بأمك بدري» would mean inventing a source to satisfy a
 *                  schema, which is the failure this markup exists to design out.
 *
 * What marking all forty segments found, measured on 2026-12-18:
 *
 *  - No segment in the season is a quotation. Zero of forty reproduce the verse as their content.
 *  - Six of the eight stories carry a verbatim stretch of their own verse inside a paraphrase: 3, 4, 5,
 *    9, 6 and 10 words in weeks 1, 2, 3, 4, 6 and 8. Weeks 5 and 7 quote nothing at all; their stories
 *    are paraphrase end to end.
 *  - Twenty-four segments rest on the verse: every hook, every story and every reflection, three per
 *    episode. The hooks rest on it because each one states what the story reports, not because of their
 *    craft.
 *  - Sixteen segments rest on nothing: the eight advice segments and the eight closings. They are the
 *    programme's own counsel and its calls to action, and no verse or hadith says them.
 *
 * So the programme is a retelling with one quoted fragment in six of eight episodes, and two fifths of it
 * is the show's own voice. That is the fact the gate has to be built against - not the assumption that
 * eight scripts are eight recitations.
 */
export type HadySegmentId = "hook" | "advice" | "story" | "reflection" | "closing";

export type HadySegmentMarkup =
  | { kind: "quoted"; reference: string; words: string }
  | { kind: "retelling"; source: string; quoted?: { reference: string; words: string } }
  | { kind: "craft" };

export type HadyScriptMarkup = Partial<Record<HadySegmentId, HadySegmentMarkup>>;

/** Keyed by the episode's week, which is the identity the review record and the schedule already use. */
export const HADY_EPISODE_SEGMENT_MARKUP: Readonly<Record<number, HadyScriptMarkup>> = {
  1: {
    hook: { kind: "retelling", source: "quran:21:83" },
    advice: { kind: "craft" },
    story: {
      kind: "retelling",
      source: "quran:21:83",
      quoted: { reference: "quran:21:83", words: "الضر، وأنت أرحم" },
    },
    reflection: { kind: "retelling", source: "quran:21:83" },
    closing: { kind: "craft" },
  },
  2: {
    hook: { kind: "retelling", source: "quran:27:19" },
    advice: { kind: "craft" },
    story: {
      kind: "retelling",
      source: "quran:27:19",
      quoted: { reference: "quran:27:19", words: "وأدخلني برحمتك في عبادك" },
    },
    reflection: { kind: "retelling", source: "quran:27:19" },
    closing: { kind: "craft" },
  },
  3: {
    hook: { kind: "retelling", source: "quran:9:40" },
    advice: { kind: "craft" },
    story: {
      kind: "retelling",
      source: "quran:9:40",
      quoted: { reference: "quran:9:40", words: "لا تحزن، إن الله معنا" },
    },
    reflection: { kind: "retelling", source: "quran:9:40" },
    closing: { kind: "craft" },
  },
  4: {
    hook: { kind: "retelling", source: "quran:12:92" },
    advice: { kind: "craft" },
    story: {
      kind: "retelling",
      source: "quran:12:92",
      quoted: { reference: "quran:12:92", words: "لا تثريب عليكم اليوم، يغفر الله لكم، وهو أرحم" },
    },
    reflection: { kind: "retelling", source: "quran:12:92" },
    closing: { kind: "craft" },
  },
  5: {
    hook: { kind: "retelling", source: "quran:19:47" },
    advice: { kind: "craft" },
    story: { kind: "retelling", source: "quran:19:47" },
    reflection: { kind: "retelling", source: "quran:19:47" },
    closing: { kind: "craft" },
  },
  6: {
    hook: { kind: "retelling", source: "quran:12:87" },
    advice: { kind: "craft" },
    story: {
      kind: "retelling",
      source: "quran:12:87",
      quoted: { reference: "quran:12:87", words: "اذهبوا فتحسسوا من يوسف وأخيه، ولا" },
    },
    reflection: { kind: "retelling", source: "quran:12:87" },
    closing: { kind: "craft" },
  },
  7: {
    hook: { kind: "retelling", source: "quran:31:18" },
    advice: { kind: "craft" },
    story: { kind: "retelling", source: "quran:31:18" },
    reflection: { kind: "retelling", source: "quran:31:18" },
    closing: { kind: "craft" },
  },
  8: {
    hook: { kind: "retelling", source: "quran:7:23" },
    advice: { kind: "craft" },
    story: {
      kind: "retelling",
      source: "quran:7:23",
      quoted: {
        reference: "quran:7:23",
        words: "ربنا ظلمنا أنفسنا، وإن لم تغفر لنا وترحمنا لنكونن من",
      },
    },
    reflection: { kind: "retelling", source: "quran:7:23" },
    closing: { kind: "craft" },
  },
};
