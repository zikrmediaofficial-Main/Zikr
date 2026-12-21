import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";
import { fileURLToPath } from "node:url";

/**
 * /admin/video/library took 0.7s on a good pass and 11.8s on a bad one on 2026-12-17, and the cause
 * was one read: the programme shelf asked for up to 300 rows of the whole `content` column - every
 * prompt, scene and QA blob - to render a list of six scalars. The same table through the admin API
 * measured 765KB for 101 rows, 7.5KB a row.
 *
 * Two things are held here: the read asks for the fields the shelf uses and not the blob, and the
 * per-view cost the route declares is a number the page could actually send. A declaration nobody
 * compares to reality is worse than none, because it reads like diligence.
 */

const library = stripComments(readFileSync(
  fileURLToPath(new URL("../../src/features/admin/video-library/library.ts", import.meta.url)),
  "utf8",
));
// Raw on purpose: the `resource-gate: cost ...` directive is a machine-readable annotation that
// must be inert at runtime, so it lives in a comment and stripping would remove it. Behaviour is
// asserted on the stripped reads above and below; the ratchet keeps counting this read rather than
// excusing it.
const page = readFileSync(
  fileURLToPath(new URL("../../src/app/(ar)/admin/video/library/page.tsx", import.meta.url)),
  "utf8",
);
const panel = stripComments(readFileSync(
  fileURLToPath(new URL("../../src/features/admin/components/video-library-panel.tsx", import.meta.url)),
  "utf8",
));
assert.match(panel, /loadVideoLibrary/, "the library tab must be the panel that makes the three reads");

// The episode read selects the six extracted fields, not the column.
const start = library.indexOf("?select=id,title,status,created_at,workflow");
const end = library.indexOf("&order=created_at.desc&limit=300");
const episodeQuery = start >= 0 && end > start ? library.slice(start, end) : "";
assert.ok(episodeQuery.length > 0, "the programme read must still be a bounded query");
for (const field of ["workflow:content->>workflow", "seriesTitle:content->>seriesTitle", "episodeNumber:content->>episodeNumber", "factorySequence:content->>factorySequence"]) {
  assert.ok(episodeQuery.includes(field), `the shelf read must extract ${field} rather than the whole column`);
}
assert.ok(
  !/select=id,title,status,created_at,content&/.test(library),
  "the shelf must not ask for the whole content column again: that is the two-megabyte read this test exists for",
);

// A row rebuilt from those columns carries the fields the grouping rule reads, and no others.
assert.match(library, /function episodeRequestFromColumns/, "rows must be rebuilt from the extracted columns");
for (const key of ["workflow", "seriesTitle", "episodeNumber", "week", "seasonNumber", "factorySequence"]) {
  assert.ok(
    library.includes(`${key}: row.${key}`),
    `the rebuilt row must carry ${key}; a caller reading anything else out of content will get undefined and notice`,
  );
}

// The declaration is a number the page could send, inside the budget the gate enforces.
const declared = /resource-gate:\s*cost requests=(\d+) bytes=(\d+)/.exec(page);
assert.ok(declared, "the library must declare its per-view cost");
// The library is the first tab of one page now, so the route also pays for the guard the shell runs
// once for every tab; the three reads that matter are still the panel's, and they are what the
// library.ts assertions above hold in place.
assert.equal(
  Number(declared[1]),
  4,
  "four reads per view: the shell's guard, then the panel's scenes, capture line and programmes",
);
const bytes = Number(declared[2]);
const budget = JSON.parse(readFileSync(fileURLToPath(new URL("../resource-budget.json", import.meta.url)), "utf8"));
assert.ok(bytes <= budget.route.maxBytesPerView, `declared ${bytes} bytes is over the ${budget.route.maxBytesPerView}-byte ceiling`);
assert.ok(
  bytes >= 150000,
  `the declaration must be the page's real size, not a round number: the served HTML measured 171,287 bytes on d050dfa8, declared ${bytes}`,
);

console.log("video-library-read-is-bounded: ok");
