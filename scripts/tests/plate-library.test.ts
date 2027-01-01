import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

import store from "../../src/features/videos/data/background-store.json";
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

// ---- the library draws thumbnails, and every plate has one ------------------------------------------
// A plate is up to 542 KB and the grid used to load them full size: a 60 MB page. The thumbnails are
// committed, so the grid never depends on a resize at request time.
const missingThumbs = (store.plates ?? [])
  .map((plate) => String(plate.path).split("/").pop()!.replace(/\.(jpe?g|png)$/i, ".jpg"))
  .filter((name) => !existsSync(`public/media/background-store/thumbs/${name}`));
assert.deepEqual(missingThumbs, [], `every plate needs a committed thumbnail (run node scripts/background-store/make-thumbs.mjs): ${missingThumbs.slice(0, 3).join(", ")}`);
const missingPreviews = (store.plates ?? [])
  .map((plate) => String(plate.path).split("/").pop()!.replace(/\.(jpe?g|png)$/i, ".jpg"))
  .filter((name) => !existsSync(`public/media/background-store/previews/${name}`));
assert.deepEqual(missingPreviews, [], `and a preview to open (720 px): ${missingPreviews.slice(0, 3).join(", ")}`);

// No route serves the plates: a request-time read of a file on disk needs node:fs, which the Worker does
// not have (scripts/verify-server-fs-imports.mjs refuses the import). The thumbnails are committed under
// public/ and the platform serves them as static assets.
assert.equal(
  existsSync("src/app/api/admin/backgrounds/plate/route.ts"),
  false,
  "there is no plate route: the thumbnails are static assets",
);

const platesPage = readFileSync("src/app/(ar)/admin/video/plates/page.tsx", "utf8");
assert.match(platesPage, /function plateAsset\(/, "the page builds the asset path itself");
assert.match(platesPage, /href=\{previewSrc\(plate\)\}/, "the thumbnail opens the 720 px preview");
assert.match(platesPage, /\/media\/background-store\/\$\{size\}/, "and that path is the committed public one");
assert.equal(
  /src=\{`\/api\/admin\/backgrounds\/plate/.test(platesPage),
  false,
  "no image is served through a filesystem route",
);
assert.match(platesPage, /thumbAverage: \d+/, "the page declares the measured thumbnail bytes");

// ---- the override control says what it does, and the action writes only that field --------------------
const actions = readFileSync("src/app/(ar)/admin/video/plates/actions.ts", "utf8");
assert.match(actions, /content\.backgroundOverride = \{/, "the action writes the override field");
assert.match(actions, /delete content\.backgroundOverride/, "an empty choice clears it rather than pinning what it drew");
assert.match(actions, /requireAdminPermission\("video\.manage"\)/, "writing a choice is the write permission");
assert.match(
  platesPage,
  /الرندر القادم يرسم هذا المشهد/,
  "the control promises what will happen, on the page beside it",
);

console.log("plate-library: ok (the store and the films join, unknown is not unused, and the page wears the frame)");
