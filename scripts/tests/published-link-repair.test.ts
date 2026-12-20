import assert from "node:assert/strict";
import { repairPublishedDescription } from "../../src/features/social/services/published-link-repair";

const origin = "https://zikrmediaofficial.dpdns.org";

// The live defect: source line and trailing link both named the retired host.
const published = [
  "وقّف لحظة مع الآية دي.",
  "",
  "آية اليوم — البقرة 2:2",
  "",
  "المصدر: https://zikrmediaofficial.vercel.app/quran/2/2",
  "",
  "https://zikrmediaofficial.vercel.app/quran/2/2",
].join("\n");
const repaired = repairPublishedDescription({ description: published, canonicalOrigin: origin });
assert.equal(repaired.changed, true);
assert.equal(repaired.hostReplacements, 2);
assert.equal(repaired.duplicateLinksRemoved, 1);
assert.equal(
  repaired.description,
  ["وقّف لحظة مع الآية دي.", "", "آية اليوم — البقرة 2:2", "", "المصدر: " + origin + "/quran/2/2"].join("\n"),
  "the source line keeps the live host and the repeated link line is dropped",
);
assert.ok(!repaired.description.includes("vercel.app"), "no retired host survives the repair");

// A caption that is already correct is left alone, so a second run is a no-op.
const clean = ["نص", "", "المصدر: " + origin + "/quran/2/2"].join("\n");
const again = repairPublishedDescription({ description: clean, canonicalOrigin: origin });
assert.equal(again.changed, false);
assert.equal(again.hostReplacements, 0);
assert.equal(again.duplicateLinksRemoved, 0);
assert.equal(again.description, clean);

// Two different links are both kept; only an exact repeat is dropped.
const twoLinks = ["a", "https://zikrmediaofficial.vercel.app/quran/2/2", "b", "https://quran.com/2/2", "https://zikrmediaofficial.vercel.app/quran/2/2"].join("\n");
const both = repairPublishedDescription({ description: twoLinks, canonicalOrigin: origin });
assert.equal(both.description, ["a", origin + "/quran/2/2", "b", "https://quran.com/2/2"].join("\n"));

// An unrelated host is never rewritten.
const other = repairPublishedDescription({ description: "المصدر: https://quran.com/2/2", canonicalOrigin: origin });
assert.equal(other.changed, false);
assert.ok(other.description.includes("https://quran.com/2/2"));

// The origin must be a bare http(s) origin rather than a path or empty string.
for (const bad of ["", "zikrmediaofficial.dpdns.org", "https://zikrmediaofficial.dpdns.org/quran"]) {
  assert.throws(() => repairPublishedDescription({ description: "x", canonicalOrigin: bad }), /bare https origin/);
}

console.log("published-link-repair tests passed");

// The row is the caption source. A video that is already correct still leaves a
// stale row behind, and the next publish from that row prints the old caption.
{
  const { rowNeedsReconcile } = await import("../../src/features/social/services/published-link-repair");
  assert.equal(
    rowNeedsReconcile(
      "نص\n\nhttps://zikrmediaofficial.vercel.app/stories",
      "نص\n\nhttps://zikrmediaofficial.dpdns.org/stories",
    ),
    true,
    "a row still holding the retired host is reconciled to the live description",
  );
  assert.equal(
    rowNeedsReconcile("نص\n\n" + origin + "/stories", "نص\n\n" + origin + "/stories\n"),
    false,
    "a trailing newline the provider strips is not a difference worth a write",
  );
  assert.equal(
    rowNeedsReconcile("نص  \n" + origin, "نص\n" + origin),
    false,
    "trailing spaces are not drift",
  );
  assert.equal(rowNeedsReconcile(null, "نص"), true, "an empty row body is reconciled");
  assert.equal(rowNeedsReconcile("نص", null), true, "a row body with no live description is reconciled");
  assert.equal(rowNeedsReconcile("نص", "نص"), false, "an aligned row is left alone");
}

// A second bare link on the same origin is the repetition this rule removes,
// whatever path it names. 29 videos on the channel ended with two different
// paths on the same host, and the exact-match rule kept both.
{
  const twoPaths = [
    "نص",
    "",
    "المصدر: https://zikrmediaofficial.vercel.app/quran/2/5",
    "",
    "https://zikrmediaofficial.vercel.app/quran/2/5",
    "https://zikrmediaofficial.vercel.app/quran/2/6",
  ].join("\n");
  const fixed = repairPublishedDescription({ description: twoPaths, canonicalOrigin: origin });
  assert.equal(fixed.duplicateLinksRemoved, 2, "both trailing bare links go: one repeats a path, one repeats the origin");
  assert.equal(fixed.description, ["نص", "", "المصدر: " + origin + "/quran/2/5"].join("\n"));
  assert.equal((fixed.description.match(new RegExp(origin, "gu")) ?? []).length, 1, "exactly one canonical link survives");
}

// A link on another origin is not a repeat and is kept.
{
  const mixed = ["نص", "https://zikrmediaofficial.vercel.app/quran/2/2", "https://quran.com/2/2"].join("\n");
  const fixed = repairPublishedDescription({ description: mixed, canonicalOrigin: origin });
  assert.equal(fixed.duplicateLinksRemoved, 0);
  assert.ok(fixed.description.includes("https://quran.com/2/2"));
  assert.ok(fixed.description.includes(origin + "/quran/2/2"));
}

// describeChange: the backfill may rewrite a link and drop a repeated one, and
// nothing else. Anything else means the video is skipped and listed.
{
  const { describeChange } = await import("../../src/features/social/services/published-link-repair");
  const before = ["نص عربي", "", "المصدر: https://zikrmediaofficial.vercel.app/quran/2/2", "", "https://zikrmediaofficial.vercel.app/quran/2/2"].join("\n");
  const after = ["نص عربي", "", "المصدر: " + origin + "/quran/2/2"].join("\n");
  const change = describeChange({ before, after, canonicalOrigin: origin });
  assert.equal(change.linkOnly, true, "a host swap and a dropped repeat are a link-only change");
  assert.deepEqual(change.unexplained, []);

  const proseEdited = ["نص عربي", "", "المصدر: " + origin + "/quran/2/2"].join("\n");
  const edited = describeChange({
    before: ["نص عربي قديم", "", "المصدر: https://zikrmediaofficial.vercel.app/quran/2/2"].join("\n"),
    after: proseEdited,
    canonicalOrigin: origin,
  });
  assert.equal(edited.linkOnly, false, "a changed prose line is not a link repair");
  assert.deepEqual(edited.unexplained, ["نص عربي قديم"]);
}


// --- somebody else's citations are not our duplicate links ---
//
// A prophets episode cites two or three passages, each with its own bare quran.com link under a
// «سورة … a:b» line. The dedupe rule kept one bare URL line per ORIGIN, so the second and third
// citation lost its link. A rehearsal over the channel on 2026-12-20 showed 643 of 643 candidates
// would have lost at least one URL before a single edit was written.
{
  const { repairPublishedDescription } = await import("../../src/features/social/services/published-link-repair");
  const citations = [
    "المصادر القرآنية:",
    "سورة هود 11:25-49",
    "https://quran.com/hud/25-49",
    "",
    "سورة نوح 71:1-28",
    "https://quran.com/nuh/1-28",
    "",
    "سورة المؤمنون 23:23-30",
    "https://quran.com/al-muminun/23-30",
  ].join("\n");
  const kept = repairPublishedDescription({ description: citations, canonicalOrigin: origin });
  assert.equal(kept.changed, false, "three citations on one origin are not a duplicate link");
  assert.equal(kept.duplicateLinksRemoved, 0, "nothing is removed");
  assert.equal((kept.description.match(/https:\/\/quran\.com\//gu) ?? []).length, 3, "all three quran.com links survive");

  // Our own link, printed twice, is still collapsed to one.
  const ours = ["نص", "", "الموقع: " + origin, "", origin + "/videos"].join("\n");
  const collapsed = repairPublishedDescription({ description: ours, canonicalOrigin: origin });
  assert.equal(collapsed.duplicateLinksRemoved, 1, "a second bare line on our own origin is still a duplicate");
  assert.equal((collapsed.description.match(new RegExp(origin.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gu")) ?? []).length, 1);

  // And a third-party link is never touched even when it repeats, because we do not own the citation.
  const repeated = ["نص", "", "https://quran.com/hud/25-49", "", "https://quran.com/hud/25-49"].join("\n");
  const untouched = repairPublishedDescription({ description: repeated, canonicalOrigin: origin });
  assert.equal(untouched.duplicateLinksRemoved, 0, "we do not dedupe somebody else's origin");
  assert.equal((untouched.description.match(/quran\.com/gu) ?? []).length, 2);
}

console.log("published-link-repair: links and nothing else");
