// A 1102 is not a 503. The zone's analytics report both as 503, and on 2026-12-17 that was the
// difference between "five kids pages are dying on the CPU line" and "some route answered 503".
// The guard asks each 5xx route once and names what it got.

import assert from "node:assert/strict";
import { classifyLive } from "../lib/edge-resource-kill.mjs";

const page = (body, status = 200) => ({ status, text: async () => body });

// The exact page Cloudflare serves for 1102, in the shape it serves it.
{
  const found = await classifyLive(["/kids/story-sharing-water"], async () => page(
    '<html><head><title>Worker exceeded resource limits | zikrmediaofficial.dpdns.org | Cloudflare</title></head><body><h1>Error 1102</h1></body></html>',
    503,
  ));
  assert.deepEqual(found, [{ path: "/kids/story-sharing-water", status: 503 }]);
}

// An origin that answers 503 on purpose is not a resource kill, and must not be reported as one.
{
  const found = await classifyLive(["/api/somewhere"], async () => page('{"error":"maintenance"}', 503));
  assert.deepEqual(found, [], "a plain 503 must not be called a 1102");
}

// A page that renders is a page that renders, whatever the analytics said about yesterday.
{
  const found = await classifyLive(["/kids/story-ibrahim"], async () => page("<!DOCTYPE html><html><body>قصة</body></html>"));
  assert.deepEqual(found, []);
}

// A route that will not answer now is not evidence either way.
{
  const found = await classifyLive(["/kids/x"], async () => { throw new Error("timeout"); });
  assert.deepEqual(found, [], "an unreachable route must not be reported as a 1102");
}

// Every route is asked, and each answer is judged on its own.
{
  const seen = [];
  const found = await classifyLive(["/a", "/b"], async (url) => {
    seen.push(url);
    return url.endsWith("/a") ? page("Error 1102 Worker exceeded resource limits", 503) : page("ok");
  });
  assert.equal(seen.length, 2);
  assert.deepEqual(found.map((item) => item.path), ["/a"]);
}

console.log("error-rate-resource-kill: a 1102 is named, and a plain 503 is not");
