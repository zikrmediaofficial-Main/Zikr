// A failed read must not render a substitute that looks like an answer, and it must not throw away
// the answer it still has. On 23 December /videos and /en/videos showed "Videos are unavailable"
// to every visitor with zero film links, while the D1 table mirror held the films and every film's
// detail page rendered: the listing read the mirror and then discarded its rows because the first
// read had failed.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { listingUnavailable } from "../../src/features/videos/services/video-listing-availability";

const film = { id: "1" } as never;

test("a failed database read with mirror rows is not an unavailable listing", () => {
  assert.equal(listingUnavailable({ failed: true }, [film, film]), false);
});

test("a failed read with nothing to show is unavailable", () => {
  assert.equal(listingUnavailable({ failed: true }, []), true);
});

test("a database that answered with no films is an empty catalogue, not unavailable", () => {
  assert.equal(listingUnavailable({ failed: false }, []), false);
});

test("both listing functions derive the flag from the rows they return", () => {
  const source = readFileSync(
    new URL("../../src/features/videos/services/videos.ts", import.meta.url).pathname,
    "utf8",
  );
  assert.match(
    source,
    /unavailable: listingUnavailable\(read, read\.videos\)/,
    "getPublicVideoListing must not discard the rows a failed read filled from the mirror",
  );
  // The hub filters those rows down to factory films and caps them at its own number. The flag is
  // computed on the rows it will show, and the cap is applied after the filter so a row the hub
  // never shows cannot leave a hole in the list.
  assert.match(
    source,
    /const videos = internalGeneratedWindow\(read\.videos, limit\);\n  return \{ videos, unavailable: listingUnavailable\(read, videos\) \};/,
    "getInternalGeneratedVideosListing must fill its window after the filter and flag the rows it returns",
  );
});
