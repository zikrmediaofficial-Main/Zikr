import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// The catalog gate has to ask for the row that IS the output of a generation, not every row that
// mentions it. A card given a film carries the request id on purpose (that is how a card remembers
// its film), so counting it made every linked card ambiguous: on 2026-12-21 the adhkar-morning card
// and the film's own catalog row both named 7ad2822c, and the reels leg was refused one second after
// the card was published, with "maps to multiple catalog rows".
const source = readFileSync("src/features/social/services/social-publishing.ts", "utf8");

// Policy 2026-12-27: the owner removed the content gates, so the catalog gate no longer reads the
// catalog at all. What this file pins now is the absence of that read - if the query comes back, a
// gate came back with it.
assert.equal(
  source.indexOf("&metadata->>generator=not.is.null&select=published,metadata&limit=2"),
  -1,
  "the catalog gate must not query the public catalog for output rows any more",
);
assert.match(
  source,
  /async function checkVideoCatalogPublication\(_item: SocialPublishQueueItem\): Promise<VideoCatalogPublicationDecision> \{[\s\S]{0,200}?return \{ status: "approved" \};/,
  "catalog publication answers approved without reading anything, which is the policy the owner set",
);

console.log("social-catalog-output-row-query: ok (the catalog gate no longer queries the catalog; policy 2026-12-27)");
