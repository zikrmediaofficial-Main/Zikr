import assert from "node:assert/strict";
import { SEERAH_ERAS, SEERAH_SOURCE, SEERAH_STAGES } from "../../src/features/seerah/data";
import {
  getSeerahNeighbours,
  getSeerahStage,
  getSeerahStages,
  getSeerahStagesByEra,
} from "../../src/features/seerah/services/seerah";

// The plan asks for a connected life in 22 stages, eleven in Mecca and eleven in Medina.
assert.equal(SEERAH_STAGES.length, 22, "the seerah must cover 22 stages");
assert.equal(getSeerahStagesByEra("mecca").length, 11, "eleven Meccan stages");
assert.equal(getSeerahStagesByEra("medina").length, 11, "eleven Medinan stages");
assert.equal(SEERAH_ERAS.length, 2);

// Order is the reading order: 1..22 with no gaps and no repeats.
const ordered = getSeerahStages();
assert.deepEqual(
  ordered.map((stage) => stage.order),
  [...Array(22)].map((_, index) => index + 1),
  "stages must be ordered 1..22",
);

// Slugs are routes, so they must be unique and URL-safe.
const slugs = ordered.map((stage) => stage.slug);
assert.equal(new Set(slugs).size, slugs.length, "duplicate stage slug");
for (const slug of slugs) assert.match(slug, /^[a-z0-9-]+$/, `${slug} is not a URL-safe slug`);

// Every stage carries its own text, its period and its source, never a placeholder.
for (const stage of ordered) {
  assert.ok(stage.title.length > 3, `${stage.slug} needs a title`);
  assert.ok(stage.period.length > 3, `${stage.slug} needs a period label`);
  assert.ok(stage.summary.length > 80, `${stage.slug} needs a real summary`);
  assert.ok(!stage.summary.includes("TODO"), `${stage.slug} still has a placeholder`);
}
assert.ok(SEERAH_SOURCE.work.includes("ابن هشام"), "the source must be named");
assert.ok(SEERAH_SOURCE.license.includes("CC BY-SA"), "the licence must be named with the source");

// Ayah links open real pages: a surah the mushaf has and a range that runs forwards.
for (const stage of ordered) {
  for (const ayah of stage.ayahs ?? []) {
    assert.ok(ayah.surah >= 1 && ayah.surah <= 114, `${stage.slug} links surah ${ayah.surah}`);
    assert.ok(ayah.from >= 1 && ayah.to >= ayah.from, `${stage.slug} has a backwards ayah range`);
    assert.ok(ayah.note.length > 3, `${stage.slug} needs a note on why the ayah belongs here`);
  }
}

// Walking the timeline: the first stage has nothing before it, the last nothing after.
assert.equal(getSeerahStage("before-the-call")?.order, 1);
assert.equal(getSeerahNeighbours("before-the-call").previous, null);
assert.equal(getSeerahNeighbours("farewell-and-death").next, null);
assert.equal(getSeerahNeighbours("hijra").previous?.slug, "aqabah-pledges");
assert.equal(getSeerahNeighbours("hijra").next?.slug, "building-the-state");
assert.equal(getSeerahStage("does-not-exist"), null);

console.log("seerah content: ok");
