import assert from "node:assert/strict";

import {
  UNAVAILABLE_RENDER_MARKER,
  UNAVAILABLE_TTL_SECONDS,
  reportsUnavailable,
  storePageUnlessUnavailable,
} from "../../src/lib/worker-cache-store";

/**
 * A page that reports a failure is stored for a minute, not for the page TTL and not never.
 *
 * Measured on 22 December: the deploy purged the zone at 00:20:58Z, the warm step requested
 * /videos in the same minute, the origin answered 402, the page rendered its unavailable state with
 * a 200, and the Worker stored it for the page TTL. A correct purge appeared to do nothing twice.
 *
 * The first rule was "store nothing that carries the marker". That fixed the day-long lie and made
 * every visitor to a dark page pay a Worker invocation, which is the shape that produced the 1102s
 * this cache exists to prevent. The rule now is a short TTL: a minute of the card after the origin
 * returns is nothing, and a minute of caching is one invocation per colo per minute instead of one
 * per visitor.
 *
 * These assertions drive the storage decision itself, not the marker function: the same call the
 * Worker makes, with a cache that records what it was given and the TTL it was prepared with.
 */

function fakeCache() {
  const stored: Array<{ key: Request; response: Response }> = [];
  return {
    stored,
    cache: {
      put: async (key: Request, response: Response) => {
        stored.push({ key, response });
      },
    },
  };
}

const key = new Request("https://zikrmediaofficial.dpdns.org/videos?__cv=1.test");
const prepare = (response: Response, ttlSeconds?: number) =>
  new Response(response.body, {
    status: 200,
    headers: { ...Object.fromEntries(response.headers), "cache-control": `public, max-age=${ttlSeconds ?? 86_400}` },
  });

// 1. A render that reports a failure IS stored, but for a minute rather than the page TTL.
{
  const { cache, stored } = fakeCache();
  const page = new Response(
    `<html><body><div ${UNAVAILABLE_RENDER_MARKER} class="card">الفيديوهات غير متاحة الآن</div></body></html>`,
    { status: 200, headers: { "content-type": "text/html" } },
  );
  const outcome = await storePageUnlessUnavailable(cache, key, page, prepare);
  assert.equal(outcome, "stored-unavailable", "an unavailable render is stored, and the outcome says which kind it was");
  assert.equal(stored.length, 1, "the cache was written once, so the next visitor in this colo does not pay a render");
  assert.equal(
    stored[0]?.response.headers.get("cache-control"),
    `public, max-age=${UNAVAILABLE_TTL_SECONDS}`,
    "and it was prepared with the minute, not the page TTL",
  );
  assert.equal(UNAVAILABLE_TTL_SECONDS, 60, "the number is a minute: a card must not outlive the outage by much");
  assert.equal(
    reportsUnavailable(await stored[0]!.response.text()),
    true,
    "the stored copy still carries the marker, so a reader served from it is told the truth",
  );
}

// 2. A normal page is still stored, so the rule is narrow rather than "stop caching".
{
  const { cache, stored } = fakeCache();
  const page = new Response("<html><body><a href=\"/videos/one\">one</a></body></html>", {
    status: 200,
    headers: { "content-type": "text/html" },
  });
  const outcome = await storePageUnlessUnavailable(cache, key, page, prepare);
  assert.equal(outcome, "stored", "a page with content is stored");
  assert.equal(stored.length, 1, "the cache was written once");
  assert.equal(stored[0]?.key.url, key.url, "under the key it was given");
}

// 3. A body that cannot be read is not evidence either way: store nothing, fail nothing.
{
  const { cache, stored } = fakeCache();
  const broken = new Response(
    new ReadableStream({
      start(controller) {
        controller.error(new Error("stream failed"));
      },
    }),
    { status: 200 },
  );
  const outcome = await storePageUnlessUnavailable(cache, key, broken, prepare);
  assert.equal(outcome, "skipped-unavailable", "an unreadable body is not stored blind");
  assert.equal(stored.length, 0);
}

console.log("worker cache: a render that reports a failure is stored for a minute, a page with content is stored for the page TTL");
