import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { stripComments } from "../lib/source-code.mjs";

// The owner asked for a marker on each type showing what was already generated and what was already
// published. A marker is only worth having if it is read from the factory's own record of what it was
// asked for, so the reads and the labels are asserted against the source rather than a comment.
// Read through stripComments: a guard satisfied by a comment is a guard satisfied by writing about the thing
// instead of doing it, and this repository has a test that fails a guard which does not strip.
const loader = stripComments(readFileSync("src/features/admin/video-types/load-type-panel.ts", "utf8"));
assert.match(
  loader,
  /video_generation_requests\?select=id,category,status,created_at,automation_key&order=created_at\.desc&limit=80/,
  "the panel must read the factory's requests with their category and status",
);
assert.match(loader, /recentFilms/, "the panel must group those rows per type");
assert.match(loader, /slice\(0, 4\)/, "a type shows a few films, not its whole history");

const client = stripComments(readFileSync("src/features/admin/video-types/type-rows-client.tsx", "utf8"));
for (const label of ["منشور", "مولّد، لم يُنشر", "في الطابور", "فشل"]) {
  assert.ok(client.includes(label), `the row must show the state «${label}»`);
}
assert.match(client, /films\.length === 0/, "a type with no films must say so rather than showing an empty list");

console.log("✅ Each type row shows what was asked for it, and whether each film is generated or published.");
