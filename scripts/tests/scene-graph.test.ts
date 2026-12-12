import assert from "node:assert/strict";
import {
  assembleComposition,
  linkScenes,
  sceneStandsAloneAndInComposition,
  publishCompositionWhole,
  scenesForSubject,
  suggestPublishMode,
  type Scene,
} from "../../src/features/videos/services/scene-graph";

const scene = (over: Partial<Scene> & Pick<Scene, "id">): Scene => ({
  kind: "verse",
  register: "quran",
  mood: "calm",
  subject: "patience",
  textRef: null,
  durationSeconds: 45,
  provenance: "system:pipeline",
  publishedAt: "2026-12-12T00:00:00.000Z",
  compositionIds: [],
  ...over,
});

// A scene about patience in the verse register links to the hadith and the story about patience,
// which is the whole point: it is found by what it says, not by the section that made it.
const library: Scene[] = [
  scene({ id: "verse-patience", register: "quran", durationSeconds: 48 }),
  scene({ id: "hadith-patience", kind: "hadith", register: "hadith", durationSeconds: 52 }),
  scene({ id: "story-patience", kind: "story", register: "story", mood: "hopeful", durationSeconds: 180 }),
  scene({ id: "dhikr-gratitude", kind: "dhikr", register: "adhkar", subject: "gratitude", durationSeconds: 40 }),
  scene({ id: "draft-verse", register: "quran", publishedAt: null }),
];

const links = linkScenes(library);
assert.ok(links.length > 0);
assert.ok(
  links.some((link) => link.from === "verse-patience" && link.to === "hadith-patience" && link.reason === "same-subject"),
  "a verse about patience must link to a hadith about patience",
);
assert.ok(
  links.some((link) => link.from === "verse-patience" && link.to === "story-patience"),
  "and to the story about patience, across registers",
);
assert.ok(
  !links.some((link) => link.from === "draft-verse" || link.to === "draft-verse"),
  "an unpublished scene is not in the graph",
);

// Found by subject, not by section.
assert.deepEqual(
  scenesForSubject(library, "patience").map((s) => s.id),
  ["story-patience", "hadith-patience", "verse-patience"],
);

// A composition is a path, and it stops when the links run out rather than padding to a target.
const composition = assembleComposition(library, { startSceneId: "verse-patience", compositionId: "comp-1" });
assert.ok(composition.sceneIds.length >= 2);
assert.equal(composition.sceneIds[0], "verse-patience");
assert.ok(composition.durationSeconds >= 100);

// The same scene stands alone and sits inside a composition without being rendered twice.
const standalone = sceneStandsAloneAndInComposition(library[0], composition);
assert.equal(standalone.standalone, true);
assert.equal(standalone.inComposition, true);
assert.equal(standalone.reRendered, false);

// Length comes from the content: a single dhikr scene is a complete video on its own.
const short = assembleComposition(library, { startSceneId: "dhikr-gratitude", compositionId: "comp-2" });
assert.deepEqual(short.sceneIds, ["dhikr-gratitude"]);
assert.equal(short.durationSeconds, 40);

// A length ceiling stops the path and says why, rather than truncating a scene in half.
const capped = assembleComposition(library, { startSceneId: "verse-patience", compositionId: "comp-3", maxSeconds: 60 });
assert.deepEqual(capped.sceneIds, ["verse-patience"]);
assert.equal(capped.stoppedBecause, "would exceed the requested length");

// An unpublished scene cannot start a composition.
const unpublished = assembleComposition(library, { startSceneId: "draft-verse", compositionId: "comp-4" });
assert.deepEqual(unpublished.sceneIds, []);
assert.equal(unpublished.stoppedBecause, "start scene is not published");

console.log("scene-graph: scenes link by subject across registers, a composition is a path, and one scene can stand alone and belong to one");

// Both paths are open: the same scene publishes alone, and a long composition of scenes that each
// publish alone goes out whole as one work.
const longScenes: Scene[] = [
  scene({ id: "s1", kind: "story", register: "story", mood: "hopeful", durationSeconds: 16 }),
  scene({ id: "s2", kind: "story", register: "story", mood: "hopeful", durationSeconds: 15 }),
  scene({ id: "s3", kind: "story", register: "story", mood: "hopeful", durationSeconds: 18 }),
  scene({ id: "s4", kind: "story", register: "story", mood: "hopeful", durationSeconds: 17 }),
];
const longComposition = assembleComposition(longScenes, { startSceneId: "s1", compositionId: "yunus-ep-1" });
assert.equal(longComposition.sceneIds.length, 4);

const published = publishCompositionWhole({
  compositionId: "yunus-ep-1",
  composition: longComposition,
  scenes: longScenes,
  publishedAt: "2026-12-12T01:00:00.000Z",
});
assert.equal(published.work.mode, "composition");
assert.equal(published.work.sceneIds.length, 4);
assert.equal(published.work.durationSeconds, 66);
assert.deepEqual(published.stillAddressable, ["s1", "s2", "s3", "s4"]);
assert.ok(published.scenes.every((s) => s.publishedAt !== null), "every scene keeps its own publication");
assert.ok(published.scenes.every((s) => s.compositionIds.includes("yunus-ep-1")));

// A composition may not go out whole while one of its scenes is unpublished: a film is not a
// hiding place for a draft.
assert.throws(
  () =>
    publishCompositionWhole({
      compositionId: "bad",
      composition: { sceneIds: ["s1", "draft-verse"], durationSeconds: 60 },
      scenes: longScenes,
      publishedAt: "2026-12-12T01:00:00.000Z",
    }),
  /unpublished scenes/,
);

// The choice is per video and follows the family, not a global policy.
assert.equal(suggestPublishMode({ family: "story", sceneCount: 14, totalSeconds: 230 }).mode, "composition");
assert.equal(suggestPublishMode({ family: "dhikr", sceneCount: 1, totalSeconds: 40 }).mode, "scene");
assert.equal(suggestPublishMode({ family: "kids-story", sceneCount: 3, totalSeconds: 180 }).mode, "composition");

console.log("scene-graph: one scene published alone, and a long composition published whole from scenes that are also published alone");
