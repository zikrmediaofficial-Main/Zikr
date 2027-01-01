/**
 * The background store: a plate is admitted by its score, and a topic is covered by sequences.
 *
 * The store exists because a flat plate is worse than a missing one - the render picks at random, so one
 * 20% plate in ten turns a tenth of the films back into frozen cards. These tests hold the two rules that
 * keep that from happening: nothing under the floor is usable, and coverage is counted in sequences
 * because that is what a 30-second film actually asks for.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  BACKGROUND_MOTION_FLOOR,
  pickFilmSequence,
  pickSequence,
  plateIsUsable,
  sequenceIsUsable,
  topicCoverage,
  usableSequencesForTopic,
  type BackgroundPlate,
  type BackgroundStore,
} from "../../src/features/videos/services/background-store.ts";

const store = JSON.parse(readFileSync("src/features/videos/data/background-store.json", "utf8")) as BackgroundStore;

function main() {
  assert.ok(store.plates.length >= 9, "the store holds the plates we measured");
  for (const plate of store.plates) {
    if (plate.motionScore < BACKGROUND_MOTION_FLOOR) {
      assert.equal(plateIsUsable(plate), false, `${plate.id} is under the floor and must not be usable`);
    } else {
      assert.equal(plateIsUsable(plate), true, `${plate.id} scores ${plate.motionScore} and carries a licence`);
    }
  }
  // The two clay plates that measured under the floor - set-06-rock-interior and set-07-open-sky - were
  // carried in the store anyway, so a pick could land on a plate that scores zero, which is exactly the
  // flat-plate case the floor exists to prevent. The store is now emitted from the catalogue and refuses
  // anything under the floor at emit time, so the assertion is that none is left rather than that two are.
  const flat = store.plates.filter((plate) => plate.motionScore < BACKGROUND_MOTION_FLOOR).map((plate) => plate.id);
  assert.equal(flat.length, 0, "no plate under the floor may be in the store at all");
  for (const sequence of store.sequences) {
    for (const id of sequence.plateIds) {
      assert.ok(!flat.includes(id), `${sequence.id} uses a plate that does not move: ${id}`);
    }
  }

  for (const sequence of store.sequences) {
    assert.equal(sequenceIsUsable(store, sequence), true, `${sequence.id} must be usable`);
    assert.ok(sequence.plateIds.length >= 2, `${sequence.id} needs more than one plate to carry a film`);
  }
  const coverage = topicCoverage(store);
  assert.ok(coverage.length >= 3, "at least three topics are populated");
  for (const entry of coverage) assert.ok(entry.sequences > 0, `${entry.topic} has no usable sequence`);

  // The unusable fixture is built from plates that are unusable for the reasons the rule names, not from
  // store ids. It used to borrow set-07-open-sky and set-01-night-sea, and it passed only because
  // set-07 did not exist in the store: sequenceIsUsable looked the id up, got undefined and returned false.
  // So the test was demonstrating a missing plate rather than a flat one, and a legitimate addition to the
  // store could un-assert it - which is what happened when set-07 arrived with a real motion score. The
  // second id was no better: set-01-night-sea scores above the floor, so neither example was flat.
  const fixtureFlat: BackgroundPlate = {
    id: "fixture-flat",
    topic: "quran",
    path: "media/background-store/plates/fixture-flat.jpg",
    cloudinary: null,
    licence: "Rendered by ZIKR for the test fixture.",
    motionScore: 0,
  };
  const fixtureUnlicensed: BackgroundPlate = {
    id: "fixture-unlicensed",
    topic: "quran",
    path: "media/background-store/plates/fixture-unlicensed.jpg",
    cloudinary: null,
    licence: "  ",
    motionScore: 1,
  };
  assert.equal(plateIsUsable(fixtureFlat), false, "a plate under the motion floor is not usable");
  assert.equal(plateIsUsable(fixtureUnlicensed), false, "a plate with a blank licence is not usable");
  const withFlat = {
    ...store,
    plates: [...store.plates, fixtureFlat, fixtureUnlicensed],
    sequences: [{ id: "bad", topic: "quran", plateIds: ["fixture-flat", "fixture-unlicensed"] }],
  };
  assert.equal(sequenceIsUsable(withFlat as BackgroundStore, withFlat.sequences[0]), false);
  assert.equal(usableSequencesForTopic(withFlat as BackgroundStore, "quran").length, 0);
  // And the fixture cannot be un-asserted by the store growing: the ids it names are synthetic.
  assert.ok(!store.plates.some((plate) => plate.id === "fixture-flat" || plate.id === "fixture-unlicensed"));

  assert.equal(plateIsUsable({ id: "x", topic: "quran", path: "public/x.png", cloudinary: null, licence: "  ", motionScore: 1 }), false);

  const a = pickSequence(store, "adhkar", "video-1");
  const b = pickSequence(store, "adhkar", "video-1");
  assert.deepEqual(a, b);
  assert.ok(a !== null);
  // kids and general used to have no sequence at all, so every film of those topics fell back to the old
  // background path. Both are covered now, and a topic nobody wrote a sequence for still returns null -
  // which is the signal the render reads as "keep the old background", not as "pick anything".
  assert.ok(pickSequence(store, "kids", "video-1") !== null, "kids is covered");
  assert.ok(pickSequence(store, "general", "video-1") !== null, "general is covered");
  assert.equal(pickSequence(store, "a-topic-nobody-covered", "video-1"), null);

  // The render picks from this store by topic, and a topic with no sequence keeps the old background path
  // rather than falling back to a flat plate. Both are asserted against the worker's own source, because
  // the wiring is the part that turns "the films use it" from a claim into a fact.
  // The dark floor, over the whole store, against a recorded baseline. check-plate.mjs refuses a chalky
  // plate at draw time, but only when somebody runs it - and a rule that runs when someone remembers is a
  // preference. This runs it over every governed plate in CI: a new plate above the floor fails, and a
  // baseline entry that is no longer above the floor fails too, so the debt can only shrink.
  const darkFloor = spawnSync("node", ["scripts/background-store/check-dark-floor.mjs"], { encoding: "utf8" });
  assert.equal(darkFloor.status, 0, `the dark floor ratchet refused: ${darkFloor.stderr || darkFloor.stdout}`);

  // The scene table's sha256 per plate file, recomputed against the file on disk. A replaced plate used to
  // leave the old sha behind and scenes-from-plates skips a plate whose rows exist, so the store could point
  // at a picture that is no longer there. A redraw is exactly the operation that does this.
  const plateShas = spawnSync("node", ["scripts/background-store/check-plate-shas.mjs"], { encoding: "utf8" });
  assert.equal(plateShas.status, 0, `the plate sha guard refused: ${plateShas.stderr || plateShas.stdout}`);

  // And the same guard refuses a catalogue that has drifted from the file, which is the case the committed
  // snapshot cannot see on its own: a plate redrawn in place, the store still admitting the old measurement.
  // Run against a doctored copy, so the assertion is about the guard and not about today's tree.
  {
    const doctored = JSON.parse(readFileSync("src/features/videos/data/background-catalogue.json", "utf8"));
    const firstAdmitted = JSON.parse(readFileSync("src/features/videos/data/background-store.json", "utf8")).plates[0].id;
    const clip = doctored.clips.find((entry: { pickerId?: string }) => entry.pickerId === firstAdmitted);
    assert.ok(clip?.storage, "the first admitted plate has a catalogue clip to doctor");
    clip.storage.plateSha256 = "0".repeat(64);
    const doctoredPath = path.join(os.tmpdir(), `background-catalogue-doctored-${process.pid}.json`);
    writeFileSync(doctoredPath, JSON.stringify(doctored));
    const stale = spawnSync("node", ["scripts/background-store/check-plate-shas.mjs", "--catalogue", doctoredPath], { encoding: "utf8" });
    unlinkSync(doctoredPath);
    assert.equal(stale.status, 1, "the guard refuses a catalogue hash that is not the plate's");
    assert.match(stale.stderr, /admitted clip\(s\) recorded a hash that is not the plate's/, "and says which layer drifted");
    assert.match(stale.stderr, new RegExp(firstAdmitted), "and names the plate");
  }

  const worker = readFileSync("scripts/jobs/template-video-automation.ts", "utf8");
  // The store is loaded once per render and handed to both the override resolver and the pick. The literal
  // call shape is not the property worth holding: what matters is that the sequence is picked from a loaded
  // store for this request, that the override is resolved against the SAME store, and that a render loads it
  // once rather than per pick - a second load is a second snapshot, and an override resolved against one
  // snapshot while the pick reads another is a choice that silently does not apply.
  assert.match(worker, /const backgroundStore = loadBackgroundStore\(\);/, "the render loads the background store once");
  assert.match(worker, /pickFilmSequence\(backgroundStore, backgroundTopicFor\(request\), request\.id, \{/, "and picks a family, then a sequence inside it, from that store");
  assert.match(worker, /resolveBackgroundOverride\(backgroundStore,/, "the override is resolved against the same store the pick uses");
  assert.equal(
    /pickFilmSequence\(loadBackgroundStore\(\)/.test(worker),
    false,
    "the store is not loaded again at the call site",
  );
  {
    const from = worker.indexOf("const backgroundStore = loadBackgroundStore();");
    const to = worker.indexOf("const backgroundSequence", from);
    assert.ok(from > 0 && to > from, "the background choice block is where it is expected");
    const block = worker.slice(from, to);
    assert.equal(
      (block.match(/loadBackgroundStore\(\)/g) ?? []).length,
      1,
      "one load serves the whole choice: a second load would be a second snapshot, and the override and the pick would read different stores",
    );
  }
  assert.match(worker, /previousFamily: lastBackgroundFamily/, "and excludes the family the previous film used");
  assert.match(worker, /background family \$\{backgroundChoice\.family\} sequence \$\{backgroundSequence\.id\}/, "and logs which family, which sequence and which plates it used");
  assert.match(worker, /for \(const entry of backgroundChoice\.considered\)/, "and records every family it passed over with the reason");
  assert.match(worker, /: aiVideoPath \|\| \(\s*storyboard\s*\?/, "a topic with no sequence keeps the existing background path");


  // The family rotation: one family per film, never the previous film's while another can serve it, and a
  // family too shallow for the film's plate count is skipped with its reason recorded rather than silently.
  const families = new Set(store.plates.map((plate) => plate.family).filter(Boolean));
  if (families.size >= 2) {
    const first = pickFilmSequence(store, "general", "film-1", { platesNeeded: 2 });
    assert.ok(first.family, "a family is chosen when one can serve the film");
    assert.ok(first.sequence, "and a sequence comes with it");
    const second = pickFilmSequence(store, "general", "film-2", { platesNeeded: 2, previousFamily: first.family });
    assert.notEqual(second.family, first.family, "two films in a row do not get the same family");
    const shallow = pickFilmSequence(store, "general", "film-3", { platesNeeded: 999 });
    assert.equal(shallow.sequence, null, "no family can carry a film that needs more plates than any has");
    assert.ok(
      shallow.considered.every((entry) => entry.reason.startsWith("too shallow") || entry.reason.includes("family")),
      "every family that was passed over says why",
    );
  }

  // The recipe is part of the plate. A plate whose prompt is not beside it cannot be redrawn, varied or fixed,
  // so every plate is either paired with a prompt file or carries a recorded gap - and the ingest refuses one
  // that has neither. The fixture below is that case, and the assertion is that the ingest refuses it and
  // writes nothing, because a gate nobody has seen refuse is a gate we are guessing about.
  const promptDir = "scripts/background-store/prompts";
  const unrecorded = JSON.parse(readFileSync(path.join(promptDir, "unrecorded.json"), "utf8")).plates ?? {};
  const unpaired = store.plates
    .map((plate) => path.basename(plate.path, path.extname(plate.path)))
    .filter((name) => !existsSync(path.join(promptDir, `${name}.txt`)) && !(name in unrecorded));
  assert.deepEqual(unpaired, [], "every plate carries its recipe or a recorded gap");

  // THE ADMISSION GUARD, the other direction of the recipe guard above.
  //
  // On 20 December main carried 78 plate pictures and 57 scene rows while the picker served 9 plates:
  // #1494 merged the pictures and the prompts, touched no data file, and nothing ran ingest or emit. A
  // family can be fully inspected, merged and green and still be absent from the store the picker reads.
  // The recipe guard catches a plate with no prompt; this one catches a picture that no store row names,
  // which is the same gap seen from the other side. A plate file that is deliberately not admitted is
  // listed here with the reason, so a new one fails the test until somebody decides about it.
  const NOT_ADMITTED: Record<string, string> = {
    // Held out of rotation rather than deleted: good plates whose paper is too pale for a caption to read over.
    // See NOT_IN_ROTATION in emit-picker-store.mjs and the proxy note in check-plate.mjs.
    "ink-wash-water-dawn.jpg": "held out of rotation: p5 114, a caption would not read over it",
    "ink-wash-shore-overcast.jpg": "held out of rotation: p5 104, a caption would not read over it",
    "ink-wash-sky-day.jpg": "held out of rotation: p5 70, a caption would not read over it",
    "promo-cream-emerald-wash.jpg": "promo ground: the renderer's own field, never a store plate",
    "promo-cream-fibre.jpg": "promo ground: the renderer's own field, never a store plate",
    "promo-cream-gold.jpg": "promo ground: the renderer's own field, never a store plate",
    "promo-emerald-band.jpg": "promo ground: the renderer's own field, never a store plate",
    "promo-emerald-corner.jpg": "promo ground: the renderer's own field, never a store plate",
    "promo-emerald-deep.jpg": "promo ground: the renderer's own field, never a store plate",
    "promo-emerald-fibre.jpg": "promo ground: the renderer's own field, never a store plate",
    "promo-emerald-gold-speck.jpg": "promo ground: the renderer's own field, never a store plate",
    "promo-emerald-rule.jpg": "promo ground: the renderer's own field, never a store plate",
    "promo-gold-soft.jpg": "promo ground: the renderer's own field, never a store plate",
    "promo-mist-cream.jpg": "promo ground: the renderer's own field, never a store plate",
    "promo-mist-field.jpg": "promo ground: the renderer's own field, never a store plate",
    "adhkar-well-dawn.jpg": "superseded by the same well drawn for the store; kept for the record, not admitted",
    "clay12keep.jpg": "a working draw kept for the record, never admitted",
    "lane-town-night.jpg": "superseded by lane-town-night-v2; kept for the record, not admitted",
    "lane-town-night-v2.jpg": "superseded again by the store's own lane plate; kept for the record, not admitted",
  };
  const plateDir = "media/background-store/plates";
  const onDisk = readdirSync(plateDir).filter((file) => /\.(jpg|jpeg|png|webp)$/i.test(file));
  const storePaths = store.plates.map((plate) => plate.path);
  const admittedHere = new Set(
    storePaths
      .filter((platePath) => platePath.startsWith(`${plateDir}/`))
      .map((platePath) => path.basename(platePath)),
  );
  const unadmitted = onDisk.filter((file) => !admittedHere.has(file) && !(file in NOT_ADMITTED));
  assert.deepEqual(
    unadmitted,
    [],
    "every plate picture is admitted to the store or named as not admitted with a reason",
  );
  const dangling = storePaths.filter((platePath) => !existsSync(platePath));
  assert.deepEqual(dangling, [], "every plate the store names exists on disk");
  const staleReasons = Object.keys(NOT_ADMITTED).filter(
    (file) => admittedHere.has(file) || !existsSync(path.join(plateDir, file)),
  );
  assert.deepEqual(staleReasons, [], "a reason names a file that is really there and really not admitted");

  const cataloguePath = "src/features/videos/data/background-catalogue.json";
  const catalogueBefore = readFileSync(cataloguePath, "utf8");
  const refused = spawnSync(
    process.execPath,
    ["scripts/background-store/ingest-scenes.mjs", "--table", "scripts/background-store/fixtures/scene-without-recipe.json"],
    { encoding: "utf8" },
  );
  assert.equal(refused.status, 1, "the ingest refuses a plate with no recipe");
  assert.match(refused.stderr, /REFUSED - 1 row\(s\) name a plate with no recipe/);
  assert.match(refused.stderr, /fixture-plate-with-no-recipe: no scripts\/background-store\/prompts\//);
  assert.equal(readFileSync(cataloguePath, "utf8"), catalogueBefore, "and writes nothing when it refuses");

  console.log(`background-store: ${store.plates.length} plates, ${store.sequences.length} sequences, coverage ${coverage.map((entry) => `${entry.topic}:${entry.sequences}`).join(" ")}`);
}

main();
