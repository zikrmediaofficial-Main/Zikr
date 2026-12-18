/**
 * A promo's provenance is a hash, a file, three measurements and a commit.
 *
 * These cases pin that each of those is checked and that a disagreement blocks rather than warns.
 * The case that matters most is the hash: a promo whose recorded hash does not match the file the
 * library uploaded must not publish, and must say so by name.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { checkPromoProvenance } from "../lib/promo-provenance.mjs";

const HASH = "a".repeat(64);
const manifest = {
  version: "v1",
  items: [
    {
      slug: "ramadan",
      file: "zikr-promo-ramadan.mp4",
      duration_seconds: 22.6,
      width: 720,
      height: 1280,
      fps: 30,
      manifest_sha256: HASH,
      cloudinary: { video: { secure_url: "https://example.invalid/ramadan.mp4" } },
    },
  ],
};
const commitExists = () => true;

const goodRow = () => ({
  id: "11111111-2222-4333-8444-555555555555",
  content: {
    campaignKey: "ramadan",
    promoLibraryFile: "zikr-promo-ramadan.mp4",
    manifestSha256: HASH,
    durationSeconds: 22.6,
    width: 720,
    height: 1280,
    fps: 30,
    renderer: "tools/promo-renderer",
    rendererCommit: "89fa718773a1",
    renderRecord: "Records a file rendered by tools/promo-renderer at the commit above.",
  },
});

const EXPECTED_CASES = 7;
let ran = 0;
const counted = (name, fn) => test(name, async (t) => { ran += 1; await fn(t); });

counted("a promo that agrees with its manifest passes", () => {
  const result = checkPromoProvenance(goodRow(), manifest, { commitExists });
  assert.equal(result.status, "passed");
  assert.deepEqual(result.reasons, []);
});

counted("a hash that does not match the uploaded file blocks, and names both", () => {
  const row = goodRow();
  row.content.manifestSha256 = "b".repeat(64);
  const result = checkPromoProvenance(row, manifest, { commitExists });
  assert.equal(result.status, "blocked");
  assert.match(result.reasons.join(" "), /does not match the hash the library recorded/);
});

counted("a duration that disagrees with the manifest blocks", () => {
  const row = goodRow();
  row.content.durationSeconds = 30;
  assert.equal(checkPromoProvenance(row, manifest, { commitExists }).status, "blocked");
});

counted("a commit nobody can look up proves nothing", () => {
  const result = checkPromoProvenance(goodRow(), manifest, { commitExists: () => false });
  assert.equal(result.status, "blocked");
  assert.match(result.reasons.join(" "), /is not a commit in this repository/);
});

counted("a slug the library does not know blocks instead of passing by default", () => {
  const row = goodRow();
  row.content.campaignKey = "a-promo-nobody-rendered";
  const result = checkPromoProvenance(row, manifest, { commitExists });
  assert.equal(result.status, "blocked");
  assert.match(result.reasons.join(" "), /no entry for a-promo-nobody-rendered/);
});

counted("a missing render record blocks", () => {
  const row = goodRow();
  delete row.content.renderRecord;
  assert.equal(checkPromoProvenance(row, manifest, { commitExists }).status, "blocked");
});

counted("every reason is a disagreement, never a missing film check", () => {
  const row = goodRow();
  row.content.manifestSha256 = "c".repeat(64);
  row.content.durationSeconds = 1;
  const joined = checkPromoProvenance(row, manifest, { commitExists }).reasons.join(" ");
  for (const filmCheck of ["sourceVerified", "audioReviewed", "rightsReviewed", "captionsReviewed"]) {
    assert.ok(!joined.includes(filmCheck), `a promo must not be blocked for ${filmCheck}, which does not apply to it`);
  }
});

test("every case in this file ran", () => {
  assert.equal(ran, EXPECTED_CASES, `expected ${EXPECTED_CASES} cases to run, ${ran} did`);
});
