/**
 * A story entry is usable only if its prose was read against the span it names.
 *
 * The defect this guards: `curated-story-musa` carried a production brief in its text field, the
 * machinery copied it into the request, and a film read our own notes about the film aloud. Every gate
 * compared the narration to its source and passed, because the source was the brief. A check on the film
 * could not have caught it; a requirement on the entry can.
 */
import assert from "node:assert/strict";

import { listCuratedVideoSources, validateStoryEntryForUse } from "../../src/features/videos/data/curated-content";

const curatedVideoSources = listCuratedVideoSources("story");

const musa = curatedVideoSources.find((entry) => entry.id === "curated-story-musa");
assert.ok(musa, "the Moses entry must exist");

// The entry that shipped the defect is now usable, and the prose is the story rather than notes about it.
assert.equal(validateStoryEntryForUse(musa!).ok, true, "the Moses entry carries a reviewed span and narrative prose");
assert.ok(!/يصلح|يفرق|المقترح|سيناريو/u.test(String(musa!.text)), "and no production language survives in it");
assert.ok(String(musa!.text).includes("فالتقطه آل فرعون"), "it tells the story the span tells");
assert.ok(!String(musa!.text).includes("السلة"), "and it does not add the basket the span does not mention");

// An entry with no mark cannot be used, whatever its prose says.
const unmarked = { ...musa!, id: "story-unmarked", reviewedAgainstRange: undefined };
const noMark = validateStoryEntryForUse(unmarked);
assert.equal(noMark.ok, false);
assert.match(noMark.reason ?? "", /no reviewedAgainstRange mark/);

// A mark that is not a span, or a date that is not a date, or nobody named, all refuse.
assert.equal(validateStoryEntryForUse({ ...musa!, reviewedAgainstRange: { fromAyah: 46, toAyah: 3, reviewedAt: "2026-12-18", reviewer: "x" } }).ok, false);
assert.equal(validateStoryEntryForUse({ ...musa!, reviewedAgainstRange: { fromAyah: 3, toAyah: 46, reviewedAt: "last week", reviewer: "x" } }).ok, false);
assert.equal(validateStoryEntryForUse({ ...musa!, reviewedAgainstRange: { fromAyah: 3, toAyah: 46, reviewedAt: "2026-12-18", reviewer: "  " } }).ok, false);

// And a brief is still a brief whatever the mark says: a mark can be copied as easily as a text.
const briefWithMark = {
  ...musa!,
  text: "يرتبط حديث بدر بسورة الأنفال وبمواضع من آل عمران، والسيناريو المقترح يفرق بين الآيات والأحاديث الصحيحة وبين التفاصيل العسكرية التي تحتاج إلى مرجع تاريخي مستقل.",
};
const stillBrief = validateStoryEntryForUse(briefWithMark);
assert.equal(stillBrief.ok, false);
assert.match(stillBrief.reason ?? "", /reads like a production brief/);

console.log("story entries: prose must be read against a named span, and a brief refuses even with a mark");
