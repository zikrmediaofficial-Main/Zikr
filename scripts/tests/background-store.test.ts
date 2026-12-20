/**
 * The background store: a scene is admitted by its score, a topic is covered by sequences, and no
 * single scene is allowed to carry a film.
 *
 * The store exists because a flat picture is worse than a missing one - the render picks at random, so
 * one 20% scene in ten turns a tenth of the films back into frozen cards. These tests hold the rules
 * that keep that from happening: nothing under the floor is usable, coverage is counted in sequences
 * because that is what a film actually asks for, and the scene-time ceiling is enforced here rather
 * than left to whoever writes the next sequence.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  BACKGROUND_MOTION_FLOOR,
  sequenceFamily,
  BACKGROUND_SCENE_SECONDS_MAX,
  pickSequence,
  plateIsUsable,
  sceneById,
  sceneSecondsFor,
  sequenceDurationSeconds,
  sequenceFilmRefusal,
  sequencePlateSpread,
  sequenceIsUsable,
  BACKGROUND_FILM_MIN_PLATES,
  BACKGROUND_FILM_MAX_PLATE_SHARE,
  sequenceSceneIds,
  storeScenes,
  topicCoverage,
  usableSequencesForTopic,
  type BackgroundStore,
} from "../../src/features/videos/services/background-store";

const store = JSON.parse(readFileSync("src/features/videos/data/background-store.json", "utf8")) as BackgroundStore;

/** Scenes from distinct plates, in one family and one light, for building a rule-compliant fixture. */
function distinctPlateScenes(store: BackgroundStore, count: number) {
  const chosen = [];
  const seen = new Set();
  for (const scene of storeScenes(store)) {
    const identity = scene.source?.plate ?? scene.plateIdentity;
    if (!identity || seen.has(identity)) continue;
    // One family and one light: a fixture for the plate rule must still be a film the other rules allow,
    // or it tests the wrong refusal.
    if (chosen.length > 0 && (scene.family !== chosen[0].family || scene.timeOfDay !== chosen[0].timeOfDay)) continue;
    seen.add(identity);
    chosen.push(scene);
    if (chosen.length === count) break;
  }
  return chosen;
}

function main() {
  const scenes = storeScenes(store);
  assert.ok(scenes.length >= 9, "the store holds the scenes we measured");

  for (const scene of scenes) {
    if (scene.motionScore < BACKGROUND_MOTION_FLOOR) {
      assert.equal(plateIsUsable(scene), false, `${scene.id} is under the floor and must not be usable`);
    } else {
      assert.equal(plateIsUsable(scene), true, `${scene.id} scores ${scene.motionScore} and carries a licence`);
    }
    assert.ok(scene.kind === "plate" || scene.kind === "clip", `${scene.id} says which kind of scene it is`);
    assert.ok(
      (scene.path ?? "").trim().length > 0 || (scene.source?.plate && scene.source?.move) || (scene.release?.tag && scene.release?.file),
      `${scene.id} can be drawn: a file the renderer opens, a recipe it builds, or a release asset the job extracts`,
    );
  }

  // The two clay plates that measured under the floor - set-06-rock-interior and set-07-open-sky - are
  // still in the catalogue as stills, and the store refuses anything under the floor at emit time.
  const flat = scenes.filter((scene) => scene.motionScore < BACKGROUND_MOTION_FLOOR).map((scene) => scene.id);
  assert.equal(flat.length, 0, "no scene under the floor may be in the store at all");

  // Both kinds are first-class: the quran shelf is clips that move by themselves, and the clay shelf is
  // plates the renderer drifts. A store that held only one kind would mean one of the two paths is dead.
  assert.ok(scenes.some((scene) => scene.kind === "clip"), "the store holds clips, which move by themselves");
  assert.ok(scenes.some((scene) => scene.kind === "plate"), "the store still holds plates, which the renderer drifts");
  // A scene can be drawn from a committed file or built from its recipe. The adhkar shelf is the second
  // kind: twelve clips that exist as plate + move, published to Cloudinary and never committed.
  assert.ok(scenes.some((scene) => scene.path && scene.path.trim().length > 0), "the store holds scenes the renderer opens as files");
  assert.ok(scenes.some((scene) => !scene.path && scene.source?.plate && scene.source?.move), "and scenes it builds from a recipe");

  // The file's real duration and the scene's on-screen time are two different numbers, and the second
  // one is what the ceiling applies to. A 6.0s file serving a 5.0s scene is the shape the 123 recovered
  // clips will arrive in: the file is never rewritten, the render trims at use time.
  const sixSecondClip = {
    id: "six-second-clip",
    kind: "clip" as const,
    topic: "quran",
    family: "clay" as const,
    timeOfDay: "night",
    path: "media/background-store/quran/quran-night-sea-push.mp4",
    cloudinary: null,
    licence: "own work",
    motionScore: 0.9,
    fileSeconds: 6,
    // What the emitter writes for a committed clip: its own file is its plate identity. A hand-built
    // fixture has to look like an emitted scene or the plate rule cannot see it, which is the error the
    // rule now reports rather than swallowing.
    plateIdentity: "media/background-store/quran/quran-night-sea-push.mp4",
  };
  assert.equal(plateIsUsable(sixSecondClip), true, "a six-second file is a usable scene");
  // Four distinct plates, because that is the film-level rule now: a sequence of two scenes is refused
  // before the ceiling is even reached, so the ceiling has to be tested on a sequence that can be a film.
  const fourPlates = distinctPlateScenes(store, 4);
  const sixIds = ["six-second-clip", ...fourPlates.map((scene) => scene.id)];
  const withSix = {
    ...store,
    scenes: [...storeScenes(store), sixSecondClip],
    sequences: [{ id: "six", topic: "quran", sceneIds: sixIds, sceneSeconds: [5, 4.5, 4.5, 4.5, 4.5] }],
  } as BackgroundStore;
  assert.equal(sequenceIsUsable(withSix, withSix.sequences[0]), true, "a six-second file may serve a five-second scene");
  const withSixOver = { ...withSix, sequences: [{ id: "six-over", topic: "quran", sceneIds: sixIds, sceneSeconds: [6, 4.5, 4.5, 4.5, 4.5] }] } as BackgroundStore;
  assert.equal(sequenceIsUsable(withSixOver, withSixOver.sequences[0]), false, "but no scene may hold the frame for six");

  // One film, one world. A sequence that mixes a clay scene with a light scene is refused even when every
  // scene in it is individually usable, because two visual languages in one frame is the failure - while a
  // store that holds both is a range.
  const lightScene = {
    id: "light-orb",
    kind: "clip" as const,
    family: "light" as const,
    topic: "quran",
    path: "media/background-store/quran/quran-night-sea-push.mp4",
    cloudinary: null,
    licence: "own work",
    motionScore: 0.9,
    fileSeconds: 6,
    plateIdentity: "media/background-store/quran/light-orb.mp4",
  };
  const clayScene = { ...sixSecondClip, id: "clay-plate", family: "clay" as const };
  const mixed = {
    ...store,
    scenes: [...storeScenes(store), lightScene, clayScene],
    sequences: [{ id: "mixed", topic: "quran", family: "clay" as const, sceneIds: ["clay-plate", "light-orb"], sceneSeconds: [4.5, 4.5] }],
  } as BackgroundStore;
  assert.equal(sequenceIsUsable(mixed, mixed.sequences[0]), false, "a sequence that mixes families is refused");
  assert.equal(sequenceFamily(mixed, mixed.sequences[0]), "clay", "the sequence's own family wins");
  const lightOnly = { ...mixed, sequences: [{ id: "light", topic: "quran", family: "light" as const, sceneIds: ["light-orb"], sceneSeconds: [4.5] }] } as BackgroundStore;
  assert.equal(sequenceIsUsable(lightOnly, lightOnly.sequences[0]), false, "and a one-scene sequence is still not a film");
  // A light sequence needs four distinct light plates too. Four ids sharing one path are one plate, and the
  // rule counts identities, not ids - which is the bug that let a one-picture film pass as several.
  const lightFour = ["light-orb", "light-orb-2", "light-orb-3", "light-orb-4"].map((id, index) => ({
    ...lightScene,
    id,
    path: `media/background-store/light/light-orb-${index}.mp4`,
    plateIdentity: `media/background-store/light/light-orb-${index}.mp4`,
  }));
  const lightQuad = { ...mixed, scenes: [...storeScenes(store), ...lightFour], sequences: [{ id: "light", topic: "quran", family: "light" as const, sceneIds: lightFour.map((scene) => scene.id), sceneSeconds: [4.5, 4.5, 4.5, 4.5] }] } as BackgroundStore;
  assert.equal(sequenceIsUsable(lightQuad, lightQuad.sequences[0]), true, "a light-family sequence is usable on its own");
  const lightSamePath = { ...lightQuad, scenes: [...storeScenes(store), ...lightFour.map((scene) => ({ ...scene, plateIdentity: "one-plate", path: "one-plate.mp4" }))] } as BackgroundStore;
  assert.equal(sequenceIsUsable(lightSamePath, lightSamePath.sequences[0]), false, "four ids over one plate are one plate and refused");

  // A scene with neither a file nor a recipe cannot be drawn, however good its numbers.
  assert.equal(
    plateIsUsable({ id: "nowhere", kind: "clip", topic: "quran", path: "", cloudinary: null, licence: "own work", motionScore: 1 }),
    false,
    "a scene with no file and no recipe is not usable",
  );

  for (const sequence of store.sequences) {
    // A sequence is either usable or refused with a reason the rule can state. Both states are honest;
    // what is not allowed is a sequence that is unusable for a reason nobody can name.
    if (!sequenceIsUsable(store, sequence)) {
      assert.ok(sequenceFilmRefusal(store, sequence), `${sequence.id} is refused and says why`);
      continue;
    }
    const spread = sequencePlateSpread(store, sequence);
    assert.ok(spread.plates.length >= BACKGROUND_FILM_MIN_PLATES, `${sequence.id} draws from ${spread.plates.length} plates, under the ${BACKGROUND_FILM_MIN_PLATES} floor`);
    assert.ok(spread.largestShare <= BACKGROUND_FILM_MAX_PLATE_SHARE + 0.001, `${sequence.id} gives one plate ${Math.round(spread.largestShare * 100)}% of the film`);
    const ids = sequenceSceneIds(sequence);
    assert.ok(ids.length >= 2, `${sequence.id} needs more than one scene to carry a film`);
    // The rule the owner asked for: no single scene carries more than five seconds of a film's scene time.
    ids.forEach((id, index) => {
      const seconds = sceneSecondsFor(sequence, index);
      assert.ok(seconds <= BACKGROUND_SCENE_SECONDS_MAX, `${sequence.id} holds ${id} for ${seconds}s, over the ${BACKGROUND_SCENE_SECONDS_MAX}s ceiling`);
    });
    assert.ok(sequenceDurationSeconds(sequence) > 0, `${sequence.id} has a length`);
  }

  const coverage = topicCoverage(store);
  assert.ok(coverage.length >= 3, "at least three topics are populated");
  for (const entry of coverage) assert.ok(entry.sequences > 0, `${entry.topic} has no usable sequence`);

  // A sequence that holds one scene for six seconds is refused even when every scene in it moves, because
  // that is the shape the ceiling exists to stop: a film whose picture stops changing.
  const firstId = sequenceSceneIds(store.sequences[0])[0];
  const secondId = sequenceSceneIds(store.sequences[0])[1];
  const tooLong = { id: "too-long", topic: "quran", sceneIds: [firstId, secondId], sceneSeconds: [6, 4] };
  assert.equal(sequenceIsUsable(store, tooLong as never), false);

  const withFlat = {
    ...store,
    sequences: [{ id: "bad", topic: "quran", sceneIds: ["set-07-open-sky", firstId] }],
  } as BackgroundStore;
  assert.equal(sequenceIsUsable(withFlat, withFlat.sequences[0]), false);
  assert.equal(usableSequencesForTopic(withFlat, "quran").length, 0);

  assert.equal(plateIsUsable({ id: "x", kind: "plate", topic: "quran", path: "public/x.png", cloudinary: null, licence: "  ", motionScore: 1 }), false);

  const a = pickSequence(store, "adhkar", "video-1");
  const b = pickSequence(store, "adhkar", "video-1");
  assert.deepEqual(a, b);
  assert.ok(a !== null);
  assert.ok(pickSequence(store, "kids", "video-1") !== null, "kids is covered");
  assert.ok(pickSequence(store, "general", "video-1") !== null, "general is covered");
  assert.equal(pickSequence(store, "a-topic-nobody-covered", "video-1"), null);

  // The quran shelf is the one this slice took end to end: several sequences, so two films of the topic do
  // not open on the same picture, and every one of them drawn from scenes the store actually holds.
  const quran = usableSequencesForTopic(store, "quran");
  assert.ok(quran.length >= 3, "quran has at least three usable sequences");
  for (const sequence of quran) {
    for (const id of sequenceSceneIds(sequence)) assert.ok(sceneById(store, id), `${sequence.id} names ${id}, which the store holds`);
  }

  // The render picks from this store by topic, and a topic with no sequence keeps the old background path
  // rather than falling back to a flat plate. Both are asserted against the worker's own source, because
  // the wiring is the part that turns "the films use it" from a claim into a fact.
  const worker = readFileSync("scripts/jobs/template-video-automation.ts", "utf8");
  assert.match(worker, /pickSequence\(loadBackgroundStore\(\), backgroundTopicFor\(request\), request\.id\)/, "the render picks a sequence for the request's topic");
  assert.match(worker, /background sequence \$\{backgroundSequence\.id\} for \$\{request\.id\}: \$\{sequenceSceneIds\(backgroundSequence\)\.join\(", "\)\}/, "and logs which sequence and which scenes it used");
  assert.match(worker, /background recipe \$\{JSON\.stringify\(backgroundRender\.recipe\)\}/, "and logs the recipe the sequence renderer wrote");
  assert.match(worker, /writeSequenceRecipe\(outputPath, backgroundRender\.recipe\)/, "and writes the recipe beside the master");
  assert.match(worker, /: aiVideoPath \|\| \(\s*storyboard\s*\?/, "a topic with no sequence keeps the existing background path");

  console.log(
    `background-store: ${scenes.length} scenes (${scenes.filter((s) => s.kind === "clip").length} clips, ${scenes.filter((s) => s.kind === "plate").length} plates), ` +
      `${store.sequences.length} sequences, coverage ${coverage.map((entry) => `${entry.topic}:${entry.sequences}`).join(" ")}`,
  );
}

main();
