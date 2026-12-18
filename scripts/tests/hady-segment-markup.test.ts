/**
 * The markup is a claim about the scripts, so it is tested like one.
 *
 * Three things can go wrong with a hand-written markup and all three are silent: a reference to a verse
 * that does not exist, a quoted stretch that is not actually in the verse, and a quoted stretch that is
 * not actually in the script. The first makes the gate check nothing, the second certifies words the
 * Quran does not carry, and the third certifies a quote the viewer will not hear. So every marked
 * segment is checked against the shipped mushaf and against the script text it annotates.
 *
 * The counts are pinned too. They are the answer to "can this programme be verified", and an edit that
 * quietly turns eight retellings into eight quotations should fail here rather than pass unnoticed.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { HADY_EPISODES } from "../../src/features/videos/data/hady-episodes";
import {
  HADY_EPISODE_SEGMENT_MARKUP,
  type HadySegmentId,
  type HadySegmentMarkup,
} from "../../src/features/videos/data/hady-episode-segment-markup";
import { normaliseForMatch } from "../../src/features/videos/services/source-verification";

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

const counts = { quoted: 0, retelling: 0, unmarked: 0, withQuotedStretch: 0, words: 0 };

for (const episode of HADY_EPISODES) {
  const markup = HADY_EPISODE_SEGMENT_MARKUP[episode.week];
  assert.ok(markup, `week ${episode.week} has a markup`);

  for (const id of Object.keys(markup) as HadySegmentId[]) {
    assert.ok(SEGMENT_IDS.includes(id), `week ${episode.week}: "${id}" is a segment of the script`);
    const marked: HadySegmentMarkup = markup[id]!;
    const text = (episode as unknown as Record<string, string>)[id];
    assert.ok(text && text.trim().length > 0, `week ${episode.week} ${id} has text to annotate`);

    const reference = marked.kind === "quoted" ? marked.reference : marked.source;
    const verse = verseText(reference);
    assert.ok(verse, `week ${episode.week} ${id}: ${reference} is a verse in the shipped mushaf`);

    if (marked.kind === "quoted") {
      counts.quoted += 1;
      assert.ok(
        normaliseForMatch(verse!).includes(normaliseForMatch(marked.words)),
        `week ${episode.week} ${id}: the quoted words are in ${reference}`,
      );
      assert.ok(
        normaliseForMatch(text).includes(normaliseForMatch(marked.words)),
        `week ${episode.week} ${id}: and they are in the script`,
      );
    } else {
      counts.retelling += 1;
      if (marked.quoted) {
        counts.withQuotedStretch += 1;
        counts.words += normaliseForMatch(marked.quoted.words).split(" ").length;
        assert.ok(
          normaliseForMatch(verse!).includes(normaliseForMatch(marked.quoted.words)),
          `week ${episode.week} ${id}: the stretch is in ${marked.quoted.reference}`,
        );
        assert.ok(
          normaliseForMatch(text).includes(normaliseForMatch(marked.quoted.words)),
          `week ${episode.week} ${id}: and the segment really says it`,
        );
      }
    }
  }

  for (const id of SEGMENT_IDS) {
    if (!(id in markup)) counts.unmarked += 1;
  }
}

// The counts the report is built on. They are the finding, not decoration: eight scripts, forty
// segments, not one of them a quotation, six carrying a quoted stretch inside a paraphrase, and sixteen
// that rest on nothing at all.
assert.equal(HADY_EPISODES.length, 8, "eight scripts in season one");
assert.equal(counts.quoted, 0, "no segment of the season is a quotation");
assert.equal(counts.retelling, 24, "three segments per episode rest on the verse: hook, story, reflection");
assert.equal(counts.unmarked, 16, "two per episode rest on nothing: advice and closing");
assert.equal(counts.withQuotedStretch, 6, "six stories quote a stretch of their own verse");
assert.equal(counts.words, 37, "and the stretches run 3, 4, 5, 9, 6 and 10 words");

// The one thing that must never be true: a segment resting on nothing while carrying a reference.
for (const episode of HADY_EPISODES) {
  for (const id of SEGMENT_IDS) {
    const marked = HADY_EPISODE_SEGMENT_MARKUP[episode.week]?.[id];
    if (!marked) continue;
    const reference = marked.kind === "quoted" ? marked.reference : marked.source;
    assert.match(reference, /^quran:\d+:\d+$/, `week ${episode.week} ${id} names a verse`);
  }
}

console.log(
  `hady segment markup: 8 scripts, 40 segments - ${counts.quoted} quoted, ${counts.retelling} retelling ` +
    `(${counts.withQuotedStretch} of them quoting ${counts.words} words between them), ${counts.unmarked} ` +
    `resting on nothing`,
);
