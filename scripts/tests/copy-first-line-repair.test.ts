/**
 * A caption may not kill a film.
 *
 * On 2026-12-21 two finished 35-second films were refused, four times each, because their first line was
 * 103 characters against a target of 100. That target was written on 2026-12-18 in the same commit that
 * created the gate, and the only thing the commit says about it is that it replaced "a 560 figure nobody
 * could locate": nobody ever measured a collapsed description on a phone against it.
 *
 * A refusal of that severity attached to a number that unmeasured costs more than it protects, and a copy
 * problem is fixable in a way a bad render is not. So the gate cuts the first line at a word boundary,
 * records what it cut and keeps the original, and the film approves. This file pins that, and pins that the
 * number is still described as a target rather than a decision somebody made.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  AUTO_FILM_MAX_FIRST_LINE,
  evaluateAutoApproval,
  truncateFirstLineAtWordBoundary,
  type AutoApprovalInput,
} from "../../src/features/videos/services/video-auto-approval";
import { applyCopyRepair } from "../../src/features/videos/services/video-auto-approval-wiring";

// The two real captions, at their real lengths.
const FIRST_103 = "ثلاثة أسئلة قبل نشر أي نص ديني: ما المصدر؟ ما درجة الثبوت؟ وهل نُقل السياق كاملًا؟ مبنية على الحجرات ٦.";
const FIRST_103B = "تأمل في قوله تعالى: وأقم الصلاة لذكري — الصلاة موعد يعيد ترتيب اليوم، والتطبيق يذكّر ولا يغني عن الذكر.";

assert.equal(FIRST_103.length, 103, "the caption that was refused is 103 characters");
assert.equal(FIRST_103B.length, 103);

// --- the cut ---

for (const line of [FIRST_103, FIRST_103B]) {
  const cut = truncateFirstLineAtWordBoundary(line, AUTO_FILM_MAX_FIRST_LINE);
  assert.ok(cut, "a 103-character line with spaces is cut, not refused");
  assert.ok(cut.length <= AUTO_FILM_MAX_FIRST_LINE, `the cut is inside the target: ${cut.length}`);
  assert.ok(line.startsWith(cut), "the cut is the beginning of the line, not a rewrite of it");
  assert.ok(
    line[cut.length] === " ",
    "the cut lands on a word boundary: the character after it is the space it stopped at",
  );
  assert.ok(!cut.endsWith(" "), "and the cut itself does not end in a space");
}

// A line already inside the target is left alone.
assert.equal(truncateFirstLineAtWordBoundary("نص قصير", AUTO_FILM_MAX_FIRST_LINE), null);
// A line with no space inside the target cannot be cut without mangling a word, so it is not cut.
assert.equal(truncateFirstLineAtWordBoundary("ط".repeat(240), AUTO_FILM_MAX_FIRST_LINE), null);

// --- the gate repairs rather than refusing ---

const copy = {
  title: "تثبت قبل أن تشارك",
  description: FIRST_103,
  credit: "ZIKR",
  platforms: [{ platform: "youtube", limit: 5000 }, { platform: "tiktok", limit: 2200 }],
};

const PASSING: AutoApprovalInput = {
  verses: { state: "match", detail: "no verse or hadith is claimed (type other); the row carries its body in textAr, 58 words" },
  audio: { sourceId: "aqib-azeez-cc0", urls: ["bundled-quran://surah/105"] },
  copy,
  media: { seconds: 35.3, firstFrameLuma: 30.4, motionShare: 1, lengthClass: "long" },
};

const repaired = evaluateAutoApproval(PASSING);
assert.equal(repaired.approved, true, "a first line three characters over the target no longer refuses a finished film");
const copyGate = repaired.record.gates.find((gate) => gate.id === "copy");
assert.ok(copyGate?.ok, "the copy gate passes");
assert.ok(copyGate?.repaired, "and it says it repaired the line");
assert.equal(copyGate?.repaired?.field, "firstLine");
assert.equal(copyGate?.repaired?.original, FIRST_103, "the original is kept in the record");
assert.equal(copyGate?.repaired?.originalCharacters, 103);
assert.ok((copyGate?.repaired?.characters ?? 999) <= AUTO_FILM_MAX_FIRST_LINE);
assert.match(copyGate?.measured ?? "", /cut from 103 to \d+ characters at a word boundary/, "the measurement says what it did");

// A first line that cannot be cut is still a refusal: mangling a word is worse than the refusal.
const uncuttable = evaluateAutoApproval({ ...PASSING, copy: { ...copy, description: "ط".repeat(240) } });
assert.equal(uncuttable.approved, false, "a line with no boundary inside the target is refused, not mangled");
assert.match(!uncuttable.approved ? uncuttable.reason : "", /no word boundary inside 100/);

// Everything else the copy gate refuses still refuses.
assert.equal(evaluateAutoApproval({ ...PASSING, copy: { ...copy, title: "" } }).approved, false);
assert.equal(evaluateAutoApproval({ ...PASSING, copy: { ...copy, credit: "  " } }).approved, false);

// --- the repair reaches the description the publisher reads ---

const multiLine = `${FIRST_103}\n\nسطر ثانٍ لا يُمَس.`;
const repairedDescription = applyCopyRepair(multiLine, copyGate?.repaired);
assert.ok(repairedDescription, "the repair produces a description");
const repairedLines = (repairedDescription ?? "").split("\n");
assert.ok(repairedLines[0].length <= AUTO_FILM_MAX_FIRST_LINE, "the first line fits");
assert.equal(
  repairedLines.slice(1).join("\n"),
  "\nسطر ثانٍ لا يُمَس.",
  "and everything after the first line is untouched, including the blank line",
);
assert.equal(applyCopyRepair(multiLine, null), null, "no repair, no rewrite");

// The worker writes the repaired description onto the row, and only when there is one.
const worker = readFileSync("scripts/jobs/template-video-automation.ts", "utf8");
assert.match(
  worker,
  /const repairedDescription = autoApproval \? applyCopyRepair\(request\.description \?\? "", copyRepair\) : null;/,
  "the worker applies the repair to the description it holds",
);
assert.match(
  worker,
  /request\.description = repairedDescription;/,
  "and carries it forward, so the social queue and the row agree",
);
assert.match(
  worker,
  /\.\.\.\(request\.content\.autoApprovalCopyRepair \? \{ description: request\.description \} : \{\}\),/,
  "the completion patch writes the column only when the gate cut something",
);

// --- the number says what it is ---

const source = readFileSync("src/features/videos/services/video-auto-approval.ts", "utf8");
const comment = source.slice(source.indexOf("The first line has to survive"), source.indexOf("export const AUTO_FILM_MAX_FIRST_LINE"));
assert.match(comment, /This number is a target, not a/, "the comment says the number is a target");
assert.match(comment, /560 figure nobody could locate/, "and where it came from");
assert.match(comment, /No collapsed\s+\*\s+description on a phone was ever measured/, "and that nobody measured one");
assert.match(comment, /discarded two finished 35-second films/, "and what it cost");

console.log(
  "copy-first-line-repair: a 103-character first line is cut at a word boundary and the film approves, the original is kept, and the 100 says it is a target rather than a decision",
);
