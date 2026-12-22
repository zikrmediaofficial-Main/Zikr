import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// The catalog gate has to ask for the row that IS the output of a generation, not every row that
// mentions it. A card given a film carries the request id on purpose (that is how a card remembers
// its film), so counting it made every linked card ambiguous: on 2026-12-21 the adhkar-morning card
// and the film's own catalog row both named 7ad2822c, and the reels leg was refused one second after
// the card was published, with "maps to multiple catalog rows".
const source = readFileSync("src/features/social/services/social-publishing.ts", "utf8");

const filtered = source.indexOf("&metadata->>generator=not.is.null&select=published,metadata&limit=2");
assert.notEqual(filtered, -1, "the catalog gate asks for output rows, marked by the generator that produced them");

const legacy = source.indexOf('"/rest/v1/videos?metadata->>videoGenerationRequestId=eq." +\n          encodeURIComponent(item.content_id) +\n          "&select=published,metadata&limit=2"');
assert.notEqual(legacy, -1, "a film row written before the marker existed still publishes through the unfiltered read");
assert.ok(filtered < legacy, "the exact question is asked first, and the fallback only runs when it finds nothing");

assert.match(
  source,
  /rows\.length === 0\) \{\n      return \{ status: "pending", reason: "The video is not registered in the public catalog yet\." \};/,
  "no row at all still means pending, not a refusal",
);
assert.match(
  source,
  /rows\.length !== 1\) \{\n      return \{ status: "blocked", reason: "The video generation request maps to multiple catalog rows\." \};/,
  "two output rows are still ambiguous and still refused",
);

console.log("social-catalog-output-row-query: ok (the gate asks for the output row, falls back for unmarked films, and keeps the ambiguity refusal)");
