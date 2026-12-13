import assert from "node:assert/strict";
import {
  SEERAH_ERAS,
  SEERAH_SOURCE,
  SEERAH_STAGES,
} from "../../src/features/seerah/data";
import {
  getSeerahNeighbours,
  getSeerahStage,
  getSeerahStages,
  getSeerahStagesByEra,
} from "../../src/features/seerah/services/seerah";

// The plan asks for a connected life in 22 stages, eleven in Mecca and eleven in Medina.
assert.equal(SEERAH_STAGES.length, 22, "the seerah must cover 22 stages");
assert.equal(getSeerahStagesByEra("mecca").length, 11, "eleven Meccan stages");
assert.equal(
  getSeerahStagesByEra("medina").length,
  11,
  "eleven Medinan stages"
);
assert.equal(SEERAH_ERAS.length, 2);

// Order is the reading order: 1..22 with no gaps and no repeats.
const ordered = getSeerahStages();
assert.deepEqual(
  ordered.map(stage => stage.order),
  [...Array(22)].map((_, index) => index + 1),
  "stages must be ordered 1..22"
);

// Slugs are routes, so they must be unique and URL-safe.
const slugs = ordered.map(stage => stage.slug);
assert.equal(new Set(slugs).size, slugs.length, "duplicate stage slug");
for (const slug of slugs)
  assert.match(slug, /^[a-z0-9-]+$/, `${slug} is not a URL-safe slug`);

// Every stage carries its own text, its period and its source, never a placeholder.
for (const stage of ordered) {
  assert.ok(stage.title.length > 3, `${stage.slug} needs a title`);
  assert.ok(stage.period.length > 3, `${stage.slug} needs a period label`);
  assert.ok(stage.summary.length > 80, `${stage.slug} needs a real summary`);
  assert.ok(
    !stage.summary.includes("TODO"),
    `${stage.slug} still has a placeholder`
  );
}
assert.ok(SEERAH_SOURCE.work.includes("ابن هشام"), "the source must be named");
assert.ok(
  SEERAH_SOURCE.license.includes("CC BY-SA"),
  "the licence must be named with the source"
);

// Ayah links open real pages: a surah the mushaf has and a range that runs forwards.
for (const stage of ordered) {
  for (const ayah of stage.ayahs ?? []) {
    assert.ok(
      ayah.surah >= 1 && ayah.surah <= 114,
      `${stage.slug} links surah ${ayah.surah}`
    );
    assert.ok(
      ayah.from >= 1 && ayah.to >= ayah.from,
      `${stage.slug} has a backwards ayah range`
    );
    assert.ok(
      ayah.note.length > 3,
      `${stage.slug} needs a note on why the ayah belongs here`
    );
  }
}

// Walking the timeline: the first stage has nothing before it, the last nothing after.
assert.equal(getSeerahStage("before-the-call")?.order, 1);
assert.equal(getSeerahNeighbours("before-the-call").previous, null);
assert.equal(getSeerahNeighbours("farewell-and-death").next, null);
assert.equal(getSeerahNeighbours("hijra").previous?.slug, "aqabah-pledges");
assert.equal(getSeerahNeighbours("hijra").next?.slug, "building-the-state");
assert.equal(getSeerahStage("does-not-exist"), null);

// The English page is the same records, so every stage carries its English copy too, and
// the copy is written rather than the Arabic reused. A stage cannot land half-translated.
const ARABIC_TEXT = /[\u0600-\u06FF]/;
for (const stage of ordered) {
  assert.ok(stage.titleEn.length > 3, `${stage.slug} needs an English title`);
  assert.ok(
    !ARABIC_TEXT.test(stage.titleEn),
    `${stage.slug} English title still carries Arabic`
  );
  assert.ok(
    stage.periodEn.length > 3,
    `${stage.slug} needs an English period label`
  );
  assert.ok(
    !ARABIC_TEXT.test(stage.periodEn),
    `${stage.slug} English period still carries Arabic`
  );
  assert.ok(
    stage.summaryEn.length > 80,
    `${stage.slug} needs a real English summary`
  );
  assert.ok(
    !ARABIC_TEXT.test(stage.summaryEn),
    `${stage.slug} English summary still carries Arabic`
  );
  assert.ok(
    !stage.summaryEn.includes("TODO"),
    `${stage.slug} still has an English placeholder`
  );
  if (stage.locator) {
    assert.ok(
      stage.locatorEn && stage.locatorEn.length > 3,
      `${stage.slug} needs an English locator`
    );
    assert.ok(
      !ARABIC_TEXT.test(stage.locatorEn ?? ""),
      `${stage.slug} English locator still carries Arabic`
    );
  }
  for (const ayah of stage.ayahs ?? []) {
    assert.ok(
      ayah.noteEn.length > 3,
      `${stage.slug} needs an English note on its ayah`
    );
    assert.ok(
      !ARABIC_TEXT.test(ayah.noteEn),
      `${stage.slug} English ayah note still carries Arabic`
    );
  }
  for (const battle of stage.battles ?? []) {
    assert.ok(
      battle.nameEn.length > 3,
      `${stage.slug} needs an English battle name`
    );
    assert.ok(
      !ARABIC_TEXT.test(battle.nameEn),
      `${stage.slug} English battle name still carries Arabic`
    );
  }
}
for (const era of SEERAH_ERAS) {
  assert.ok(
    era.titleEn.length > 3 && !ARABIC_TEXT.test(era.titleEn),
    `${era.id} needs an English era title`
  );
  assert.ok(
    era.subtitleEn.length > 3 && !ARABIC_TEXT.test(era.subtitleEn),
    `${era.id} needs an English era subtitle`
  );
}
for (const key of ["workEn", "authorEn", "licenseEn", "noteEn"] as const) {
  assert.ok(SEERAH_SOURCE[key].length > 3, `the source needs ${key}`);
  assert.ok(
    !ARABIC_TEXT.test(SEERAH_SOURCE[key]),
    `${key} still carries Arabic`
  );
}

console.log("seerah content: ok");
