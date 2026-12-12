import assert from "node:assert/strict";
import {
  assembleComposition,
  linkScenes,
  sceneStandsAloneAndInComposition,
  scenesForSubject,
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
