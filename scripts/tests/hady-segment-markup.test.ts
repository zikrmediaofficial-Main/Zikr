/**
 * The markup is a claim about the scripts, and the three checks are what makes it worth having.
 *
 * Three things can go wrong with a hand-written markup and all three are silent: a reference to a verse
 * that does not exist, a quoted stretch that is not actually in the verse, and a quoted stretch that is
 * not actually in the script. The first makes the gate check nothing, the second certifies words the
 * Quran does not carry, and the third certifies a quote the viewer will not hear.
 *
 * The counts are pinned because they are the answer to "can this programme be verified", and an edit
 * that quietly turns eight retellings into eight quotations should fail here rather than pass unnoticed.
 *
 * Every check is measured against a control. The anchor check is run against a verse each segment does
 * not rest on, so a match cannot be luck; the contradiction screen is run against a clause that really
 * does contradict, so silence on the scripts means something.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { HADY_EPISODES } from "../../src/features/videos/data/hady-episodes";
import {
  HADY_EPISODE_SEGMENT_MARKUP,
  type HadySegmentId,
} from "../../src/features/videos/data/hady-episode-segment-markup";
import { normaliseForMatch } from "../../src/features/videos/services/source-verification";
import {
  RETELLING_MIN_ANCHORS,
  screenForContradiction,
  verifyQuotedStretch,
  verifyRetellingAnchors,
} from "../../src/features/videos/services/hady-script-verification";

const mushaf = JSON.parse(
  readFileSync(fileURLToPath(new URL("../../public/quran/mushaf-hafs.json", import.meta.url)), "utf8"),
) as Array<{ surah_id: number; ayah_number: number; text_uthmani: string | null; text_ar: string }>;

const SEGMENT_IDS: HadySegmentId[] = ["hook", "advice", "story", "reflection", "closing"];

function verseText(reference: string): string | null {
  const match = /^quran:(\d+):(\d+)$/.exec(reference);
  if (!match) return null;
  const row = mushaf.find(
    (entry) => entry.surah_id === Number(match[1]) && entry.ayah_number === Number(match[2]),
  );
  return row ? (row.text_uthmani ?? row.text_ar) : null;
}

const counts = { quoted: 0, retelling: 0, craft: 0, withStretch: 0, stretchWords: 0 };
const anchorResults = { anchored: 0, unanchored: 0, anchoredAgainstWrongVerse: 0 };
const contradictionFlags: string[] = [];
let checkedClauses = 0;

for (const episode of HADY_EPISODES) {
  const markup = HADY_EPISODE_SEGMENT_MARKUP[episode.week];
  assert.ok(markup, `week ${episode.week} has a markup`);

  // Every segment is marked. A missing entry would be a segment nobody decided about, and the whole
  // point of the markup is that there are none.
  for (const id of SEGMENT_IDS) {
    assert.ok(markup[id], `week ${episode.week}: ${id} is marked`);
  }

  const otherEpisode = HADY_EPISODES.find((entry) => entry.week !== episode.week)!;

  for (const id of SEGMENT_IDS) {
    const marked = markup[id]!;
    const text = (episode as unknown as Record<string, string>)[id];
    assert.ok(text && text.trim().length > 0, `week ${episode.week} ${id} has text to annotate`);

    if (marked.kind === "craft") {
      counts.craft += 1;
      assert.ok(
        !("source" in marked) && !("reference" in marked),
        `week ${episode.week} ${id}: a craft segment names no source, because it has none`,
      );
      continue;
    }

    const reference = marked.kind === "quoted" ? marked.reference : marked.source;
    const verse = verseText(reference);
    assert.ok(verse, `week ${episode.week} ${id}: ${reference} is a verse in the shipped mushaf`);

    // Check 1, and the markup's own integrity: a quoted stretch is the verse's words and the segment's.
    if (marked.kind === "quoted") {
      counts.quoted += 1;
      const verdict = verifyQuotedStretch({
        words: marked.words,
        reference: marked.reference,
        verseText: verse!,
        segmentText: text,
      });
      assert.equal(verdict.status, "verified", `week ${episode.week} ${id} quoted whole`);
      counts.withStretch += 1;
      counts.stretchWords += normaliseForMatch(marked.words).split(" ").length;
      continue;
    }

    counts.retelling += 1;
    if (marked.quoted) {
      const verdict = verifyQuotedStretch({
        words: marked.quoted.words,
        reference: marked.quoted.reference,
        verseText: verse!,
        segmentText: text,
      });
      assert.equal(verdict.status, "verified", `week ${episode.week} ${id}: the stretch inside the retelling`);
      assert.ok(
        verdict.status === "verified" && verdict.words >= 3,
        `week ${episode.week} ${id}: a stretch worth calling a quotation`,
      );
      counts.withStretch += 1;
      counts.stretchWords += normaliseForMatch(marked.quoted.words).split(" ").length;
    }

    // Check 2, with its control: the same segment against a verse it does not rest on.
    const own = verifyRetellingAnchors({ segmentText: text, verseText: verse! });
    if (own.status === "anchored") anchorResults.anchored += 1;
    else anchorResults.unanchored += 1;
    const control = verifyRetellingAnchors({
      segmentText: text,
      verseText: verseText(otherEpisode.sourceId)!,
    });
    if (control.status === "anchored") anchorResults.anchoredAgainstWrongVerse += 1;

    // Check 3: a screen, and its count is reported rather than treated as a pass.
    const screen = screenForContradiction({ segmentText: text, verseText: verse! });
    checkedClauses += screen.checkedClauses;
    contradictionFlags.push(...screen.flagged.map((clause) => `week ${episode.week} ${id}: ${clause}`));
  }
}

// The counts the report is built on: eight scripts, forty segments, every one marked, and the shape of
// the season is that not one segment is a quotation.
assert.equal(HADY_EPISODES.length, 8, "eight scripts in season one");
assert.equal(counts.quoted, 0, "no segment of the season is a quotation");
assert.equal(counts.retelling, 24, "three segments per episode rest on the verse: hook, story, reflection");
assert.equal(counts.craft, 16, "two per episode are the show's own voice: advice and closing");
assert.equal(counts.withStretch, 6, "six retellings quote a stretch of their own verse");
assert.equal(counts.stretchWords, 37, "and the stretches run 3, 4, 5, 9, 6 and 10 words");

// Check 2's result, and the reason it is reported as two numbers rather than one: the eight stories
// share their verse's words, the sixteen hooks and reflections share almost none, and a word-level check
// is blind to them. A control that shared nothing with the wrong verse would have proved nothing.
assert.equal(anchorResults.anchored, 9, "the eight stories and one reflection are anchored in their own verse");
assert.equal(anchorResults.unanchored, 15, "and the rest are not: they are paraphrase a word-level check cannot see");
assert.equal(
  anchorResults.anchoredAgainstWrongVerse,
  0,
  "no segment is anchored in a verse it does not rest on, so an anchor is not a coincidence",
);
assert.ok(RETELLING_MIN_ANCHORS >= 2, "the floor is at least two identifying words");

// Check 3: the screen finds nothing in the season, and it does find a contradiction when there is one.
// Zero here is a screen that ran, not a certificate that the scripts agree with their verses.
// The screen flagged one clause on 2026-12-18: «افتكر إن أيوب ما استناش الفرج بإيده فاضية», an inference
// about what Ayyub did that the verse does not report. It was rewritten in this file's next commit to
// report what the verse reports («نادى ربه، والقرآن حكى عنه الدعاء»), so the season is now clean - and
// the positive control below is what proves the screen still bites.
assert.deepEqual(contradictionFlags, [], "no clause in the season negates something its verse names");
assert.ok(checkedClauses > 200, `the screen read ${checkedClauses} clauses, so silence is not idleness`);

const positiveControl = screenForContradiction({
  segmentText: "أيوب ما كانش صابر على البلاء، وساب ربنا.",
  verseText: verseText("quran:21:83")!,
});
assert.equal(positiveControl.flagged.length, 1, "a clause that contradicts its verse is flagged");
assert.match(positiveControl.flagged[0]!, /ما كانش صابر/, "and the clause is returned whole, to be read");

const ownProhibition = screenForContradiction({
  segmentText: "والنبي قال لصاحبه: لا تحزن، إن الله معنا.",
  verseText: verseText("quran:9:40")!,
});
assert.deepEqual(
  ownProhibition.flagged,
  [],
  "the verse's own prohibition quoted in a script is not a contradiction of it",
);

console.log(
  `hady markup and checks: 8 scripts, 40 segments - ${counts.quoted} quoted, ${counts.retelling} retelling ` +
    `(${counts.withStretch} quoting ${counts.stretchWords} words), ${counts.craft} craft; anchors ` +
    `${anchorResults.anchored} found / ${anchorResults.unanchored} invisible, control ${anchorResults.anchoredAgainstWrongVerse}; ` +
    `contradiction screen read ${checkedClauses} clauses and flagged ${contradictionFlags.length}`,
);
