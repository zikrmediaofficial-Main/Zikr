import assert from "node:assert/strict";

import {
  UNAVAILABLE_RENDER_MARKER,
  reportsUnavailable,
  storePageUnlessUnavailable,
} from "../../src/lib/worker-cache-store";

/**
 * A page that reports a failure must not be stored.
 *
 * Measured on 22 December: the deploy purged the zone at 00:20:58Z, the warm step requested
 * /videos in the same minute, the origin answered 402, the page rendered its unavailable state with
 * a 200, and the Worker stored it for the page TTL. A correct purge appeared to do nothing twice.
 * These assertions drive the storage decision itself, not the marker function: the same call the
 * Worker makes, with a cache that records what it was given.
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
const prepare = (response: Response) => new Response(response.body, { status: 200, headers: response.headers });

// 1. A render that reports a failure is not stored, and the decision says so.
{
  const { cache, stored } = fakeCache();
  const page = new Response(
    `<html><body><div ${UNAVAILABLE_RENDER_MARKER} class="card">الفيديوهات غير متاحة الآن</div></body></html>`,
    { status: 200, headers: { "content-type": "text/html" } },
  );
  const outcome = await storePageUnlessUnavailable(cache, key, page, prepare);
  assert.equal(outcome, "skipped-unavailable", "an unavailable render is not stored");
  assert.equal(stored.length, 0, "the cache was not written");
  assert.equal(reportsUnavailable(await page.text()), true, "the marker is what the decision read");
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

console.log("worker cache: a render that reports a failure is not stored, a page with content still is");
