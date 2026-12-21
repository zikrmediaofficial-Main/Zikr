import assert from "node:assert/strict";
import { classifyDescriptionLinks, repairPublishedDescription } from "../../src/features/social/services/published-link-repair";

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
  // This used to assert that BOTH trailing lines went, on the theory that a second bare line on our
  // host is a repeat whatever path it names. It is not: /quran/2/6 is a different page from
  // /quran/2/5, and dropping it left a film with no pointer to the second verse. The exact repeat
  // goes; the different destination stays.
  const fixed = repairPublishedDescription({ description: twoPaths, canonicalOrigin: origin });
  assert.equal(fixed.duplicateLinksRemoved, 1, "the exact repeat goes, the different path does not");
  assert.equal(fixed.description, ["نص", "", "المصدر: " + origin + "/quran/2/5", "", origin + "/quran/2/6"].join("\n"));
  assert.equal((fixed.description.match(new RegExp(origin, "gu")) ?? []).length, 2, "both distinct destinations survive");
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


// --- a duplicate is an exact repeat, not "the second link on our host" ---
//
// The rule has been wrong twice by keying on the origin instead of the destination. A prophets
// episode citing three passages lost two of its three quran.com links; a caption with «المصدر:» on
// one page and a bare line to another page lost the second one even when it was the only pointer to
// that page. On 2026-12-20 the channel rehearsal showed both before anything was written.
{
  const { repairPublishedDescription } = await import("../../src/features/social/services/published-link-repair");
  const keep = (before: string) => repairPublishedDescription({ description: before, canonicalOrigin: origin });

  // Pair 2: two identical /quran lines, and «المصدر:» on a different path. One /quran stays.
  const twoQuran = ["المصدر: " + origin + "/dua/zikr-dua-quran-007126", "", origin + "/quran", "", origin + "/quran"].join("\n");
  const pair2 = keep(twoQuran);
  assert.equal(pair2.duplicateLinksRemoved, 1, "the exact repeat goes");
  assert.equal((pair2.description.match(/\/quran/gu) ?? []).length, 1, "and one link to /quran stays beside the source line");

  // Pairs 1 and 5: the root and /videos are different destinations. Both stay.
  const rootAndVideos = ["الموقع: " + origin, "", origin + "/videos"].join("\n");
  const pair1 = keep(rootAndVideos);
  assert.equal(pair1.duplicateLinksRemoved, 0, "a different path on our host is not a duplicate");
  assert.ok(pair1.description.includes(origin + "/videos"), "the /videos line survives");

  // Pair 3: an android link and a bare /quran line. /quran is the only pointer to that page.
  const androidAndQuran = ["نزّل التطبيق: " + origin + "/api/download/android", "", origin + "/quran"].join("\n");
  const pair3 = keep(androidAndQuran);
  assert.equal(pair3.duplicateLinksRemoved, 0, "and neither is a different path beside the app link");
  assert.ok(pair3.description.includes(origin + "/quran"));

  // Pair 6: «المصدر:» on /kids, two bare lines on /stories. The stories page keeps its link.
  const kidsAndStories = ["المصدر: " + origin + "/kids", "", origin + "/stories", "", origin + "/stories"].join("\n");
  const pair6 = keep(kidsAndStories);
  assert.equal(pair6.duplicateLinksRemoved, 1, "the second identical /stories line goes");
  assert.equal((pair6.description.match(/\/stories/gu) ?? []).length, 1, "and one /stories link survives");

  // Pairs 8, 9, 10: a bare line that repeats the «المصدر:» URL exactly goes, and the source line stays.
  const repeatedSource = ["المصدر: " + origin + "/hadith", "", origin + "/hadith"].join("\n");
  const pair8 = keep(repeatedSource);
  assert.equal(pair8.duplicateLinksRemoved, 1, "an exact repeat of the source URL is a duplicate");
  assert.equal((pair8.description.match(/\/hadith/gu) ?? []).length, 1, "and the source line remains");

  // Pair 7: a bare /adhkar line that nothing else duplicates stays.
  const adhkar = ["المصدر: https://sunnah.com/riyadussalihin:1", "", origin + "/adhkar"].join("\n");
  assert.equal(keep(adhkar).duplicateLinksRemoved, 0, "a link nothing else carries is not a duplicate");

  // Three distinct citations on one origin all survive; an identical repeat of one does not.
  const citations = ["المصادر:", "سورة هود 11:25-49", "https://quran.com/hud/25-49", "", "سورة نوح 71:1-28", "https://quran.com/nuh/1-28", "", "سورة المؤمنون 23:23-30", "https://quran.com/al-muminun/23-30"].join("\n");
  const keptCitations = keep(citations);
  assert.equal(keptCitations.changed, false, "three citations on one origin are not duplicates of each other");
  assert.equal((keptCitations.description.match(/https:\/\/quran\.com\//gu) ?? []).length, 3, "all three survive");

  const repeatedCitation = ["https://quran.com/hud/25-49", "", "https://quran.com/hud/25-49"].join("\n");
  assert.equal(keep(repeatedCitation).duplicateLinksRemoved, 1, "the same URL twice is a duplicate whoever owns it");
}

console.log("published-link-repair: links and nothing else");

// The rehearsal prints the shape of the list, not only a total.
//
// 635 candidates became 820 with fifteen new uploads and nobody could say what the other 183 were, because
// the run printed one number. These three shapes are the classes that number was hiding.
const classify = (description: string) => classifyDescriptionLinks(description, origin);
assert.deepEqual(
  classify(["نص", "", origin + "/videos"].join("\n")),
  { retiredHost: false, exactDuplicate: false, canonicalLines: 1 },
  "one canonical line is clean",
);
const appLink = classify(["نص", "", "المصدر: " + origin + "/videos", "", origin + "/quran/2/5"].join("\n"));
assert.equal(appLink.canonicalLines, 2, "two lines carry our origin");
assert.equal(appLink.exactDuplicate, false, "and neither URL repeats, so the per-origin rule was counting these");
assert.equal(appLink.retiredHost, false);
const repeated = classify(["نص", "", origin + "/quran/2/5", "", origin + "/quran/2/5"].join("\n"));
assert.equal(repeated.exactDuplicate, true, "the same URL twice is the duplicate the repair drops");
const retired = classify(["نص", "", "https://zikrmediaofficial.vercel.app/quran/2/5"].join("\n"));
assert.equal(retired.retiredHost, true, "the retired host is its own class");
