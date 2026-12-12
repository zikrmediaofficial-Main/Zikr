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
