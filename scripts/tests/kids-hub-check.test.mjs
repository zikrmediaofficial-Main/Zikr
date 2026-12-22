import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  KIDS_DETAIL_MIN_BYTES,
  checkKidsHub,
  slugsFromHub,
} from "../lib/kids-hub-check.mjs";

/**
 * The deploy smoke's kids check has to be able to fail.
 *
 * It spent 22 December onwards red on a slug that was never a kids item - /kids/zikr-kids-07 - so
 * every deploy reported a failure that said nothing about the site, and a real regression in the
 * same step would have been indistinguishable from that noise. The rule now is that the slug comes
 * from the hub at check time, and these assertions drive the check with fake responses so each way
 * it can be wrong is exercised: a hub that refuses, a hub with no catalogue, an item that 404s, an
 * item too small to be a page, and an item that renders its unavailable card.
 *
 * A check nobody has seen fail is a check that may not be able to.
 */

const BIG = "x".repeat(KIDS_DETAIL_MIN_BYTES + 100);
const hubWith = (...slugs) => `<html><body>${slugs.map((s) => `<a href="/kids/${s}">${s}</a>`).join("")}</body></html>`;

const respond = (map) => async (url) => {
  const hit = map[url];
  if (!hit) throw new Error(`unexpected request ${url}`);
  return hit;
};

// 1. The happy path: the hub names an item and the item is served.
{
  const result = await checkKidsHub({
    base: "https://example.test",
    fetchText: respond({
      "https://example.test/kids": { status: 200, body: hubWith("story-ibrahim") },
      "https://example.test/kids/story-ibrahim": { status: 200, body: BIG },
    }),
  });
  assert.equal(result.ok, true, result.message);
  assert.match(result.message, /story-ibrahim/);
}

// 2. The slug comes from the hub, not from this file.
{
  const seen = [];
  const fetchText = async (url) => {
    seen.push(url);
    if (url.endsWith("/kids")) return { status: 200, body: hubWith("wudu-steps") };
    return { status: 200, body: BIG };
  };
  await checkKidsHub({ base: "https://example.test", fetchText });
  assert.ok(seen.includes("https://example.test/kids/wudu-steps"), `the hub's own slug must be the one asked for, saw ${seen.join(", ")}`);
}

// 3. A hub that refuses is a failure, and it says which hub answered what.
{
  const result = await checkKidsHub({
    base: "https://example.test",
    fetchText: respond({ "https://example.test/kids": { status: 403, body: "" } }),
  });
  assert.equal(result.ok, false);
  assert.match(result.message, /\/kids answered 403/);
}

// 4. A hub that serves without a catalogue is a failure, and it does not fall back to a slug.
{
  const result = await checkKidsHub({
    base: "https://example.test",
    fetchText: respond({ "https://example.test/kids": { status: 200, body: hubWith("games", "videos") } }),
  });
  assert.equal(result.ok, false, "screens are not items: a hub offering only sections has no catalogue to check");
  assert.match(result.message, /without a catalogue/);
}

// 5. An item the hub offers that answers 404 is the defect this check exists for.
{
  const result = await checkKidsHub({
    base: "https://example.test",
    fetchText: respond({
      "https://example.test/kids": { status: 200, body: hubWith("story-ibrahim") },
      "https://example.test/kids/story-ibrahim": { status: 404, body: "not found" },
    }),
  });
  assert.equal(result.ok, false);
  assert.match(result.message, /answered 404/);
}

// 6. A 200 that is too small to be the item is not a page.
{
  const result = await checkKidsHub({
    base: "https://example.test",
    fetchText: respond({
      "https://example.test/kids": { status: 200, body: hubWith("story-ibrahim") },
      "https://example.test/kids/story-ibrahim": { status: 200, body: "<html>tiny</html>" },
    }),
  });
  assert.equal(result.ok, false);
  assert.match(result.message, /too little to be the item/);
}

// 7. A 200 that renders the unavailable card is the film-page defect in another route.
{
  const result = await checkKidsHub({
    base: "https://example.test",
    fetchText: respond({
      "https://example.test/kids": { status: 200, body: hubWith("story-ibrahim") },
      "https://example.test/kids/story-ibrahim": { status: 200, body: BIG + "النشاط غير متاح" },
    }),
  });
  assert.equal(result.ok, false);
  assert.match(result.message, /unavailable card/);
}

// 8. forceSlug exists so the check can be shown to fail against a real deployment without breaking
//    a real page, and it is only ever used on purpose.
{
  const result = await checkKidsHub({
    base: "https://example.test",
    fetchText: respond({
      "https://example.test/kids": { status: 200, body: hubWith("story-ibrahim") },
      "https://example.test/kids/a-slug-that-does-not-exist": { status: 404, body: "" },
    }),
    forceSlug: "a-slug-that-does-not-exist",
  });
  assert.equal(result.ok, false);
  assert.match(result.message, /asked for on purpose/);
}

// 9. The module carries no kids slug of its own: a literal here is the defect this replaced.
{
  const source = readFileSync("scripts/lib/kids-hub-check.mjs", "utf8");
  const literals = [...source.matchAll(/["'`]\/kids\/([a-z0-9][a-z0-9-]*)["'`]/g)].map((m) => m[1]);
  assert.deepEqual(literals, [], `the check must take its slug from the hub, not from a literal: ${literals.join(", ")}`);
  assert.equal(slugsFromHub(hubWith("games", "story-x", "story-x")).join(","), "story-x", "sections are excluded and duplicates collapse");
}

console.log("kids hub check: takes its slug from the hub, and fails on a refused hub, an empty catalogue, a missing item, a stub page and an unavailable card");
