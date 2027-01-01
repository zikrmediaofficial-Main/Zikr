import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { buildPlateLibrary } from "../../src/features/videos/services/plate-library";
import { backgroundUsageIndex } from "../../src/features/videos/services/background-attribution";

// The library is a join between the store and the films. Two things have to hold or the page lies: a
// plate's film list must be the films that drew it, and a film with no record must be reported as
// unknown rather than counted as a plate nobody used.

const plates = [
  { id: "p1", family: "clay", topic: "adhkar", path: "media/plates/p1.jpg", cloudinary: null, licence: "owned", motionScore: 0.8 },
  { id: "p2", family: "clay", topic: "adhkar", path: "media/plates/p2.jpg", cloudinary: null, licence: "owned", motionScore: 0.7 },
  { id: "p3", family: "painted", topic: "quran", path: "media/plates/p3.jpg", cloudinary: null, licence: "owned", motionScore: 0.9 },
];
const sequences = [
  { id: "s1", topic: "adhkar", family: "clay", plateIds: ["p1", "p2"] },
  { id: "s2", topic: "quran", family: "painted", plateIds: ["p3", "missing-plate"] },
];
const usage = backgroundUsageIndex([
  { id: "film-a", content: { render: { background: { sequenceId: "s1", family: "clay", plateIds: ["p1", "p2"], considered: [], recordedAt: "2027-01-01T05:00:00.000Z" } } } },
  { id: "film-b", content: { render: { background: { sequenceId: "s2", family: "painted", plateIds: ["p3"], considered: [], recordedAt: "2027-01-01T06:00:00.000Z" } } } },
  { id: "film-old", content: { render: { templateVersion: "v1" } } },
]);

const library = buildPlateLibrary({ plates, sequences, usage });

assert.deepEqual(library.plates.find((plate) => plate.id === "p1")?.filmIds, ["film-a"], "a plate lists the films that drew it");
assert.deepEqual(library.plates.find((plate) => plate.id === "p3")?.filmIds, ["film-b"]);
assert.equal(library.plates.find((plate) => plate.id === "p2")?.lastUsedAt, "2027-01-01T05:00:00.000Z");
assert.equal(library.totals.filmsWithAttribution, 2);
assert.equal(library.totals.filmsWithoutAttribution, 1, "a film with no record is unknown, and the page can say so");
assert.equal(library.sequences.find((sequence) => sequence.id === "s1")?.complete, true);
assert.equal(
  library.sequences.find((sequence) => sequence.id === "s2")?.complete,
  false,
  "a sequence naming a plate the store does not hold is reported as incomplete, not drawn",
);
assert.deepEqual(
  library.families.map((family) => [family.family, family.plates, family.sequences, family.films]),
  [["clay", 2, 1, 1], ["painted", 1, 1, 1]],
  "the family summary counts the plates, the sequences and the films that used them",
);
// A store with no usage at all still renders: an empty film list means unknown, and nothing throws.
const empty = buildPlateLibrary({ plates, sequences, usage: backgroundUsageIndex([]) });
assert.equal(empty.plates.every((plate) => plate.filmIds.length === 0), true);
assert.equal(empty.totals.filmsWithAttribution, 0);

// ---- the page wears the frame the admin lane published ------------------------------------------------
const page = readFileSync("src/app/(ar)/admin/video/plates/page.tsx", "utf8");
assert.match(page, /<AdminPageHeader/, "the page uses the shared header, not a heading of its own");
assert.match(page, /<Container/, "and one Container");
assert.equal(/<h1[\s>]/.test(page), false, "and writes no h1 by hand");
assert.match(page, /requireAdminPermission\("video\.read"\)/, "reading the library is the read permission");
assert.equal(
  /requireAdminPermission\("video\.read"\)[\s\S]*requireAdminPermission\("video\.manage"\)/.test(page),
  false,
  "a reader is not given a write credential by opening the page",
);

console.log("plate-library: ok (the store and the films join, unknown is not unused, and the page wears the frame)");
