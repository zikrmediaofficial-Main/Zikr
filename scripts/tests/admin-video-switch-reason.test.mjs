// Stopping is the hard direction and starting is the easy one. That rule was inverted.
//
// The control centre prints «الفتح يبقى نقرة واحدة في أي وقت» in the box that stops the factory, and
// then refused to open it without a reason: on 2026-12-19 the factory was stopped, the open button
// was clicked, and the panel answered «اكتب سبب التغيير أولًا» while the setting stayed false. The
// API required the reason in both directions, so the screen was not the only place to blame.
//
// A factory that is down and will not come back up without a four-character explanation is a worse
// failure than a flip whose reason is one word, and publishing is the thing that must never stop.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const api = readFileSync("src/app/api/admin/video/switches/route.ts", "utf8");
const client = readFileSync("src/features/admin/video-control/write-controls.tsx", "utf8");

assert.match(
  api,
  /if \(body\.value === false && reason\.length < 4\)/,
  "the API requires a reason to stop, and only to stop",
);
assert.doesNotMatch(
  api,
  /^\s*if \(reason\.length < 4\) \{/m,
  "no unconditional reason gate: it would refuse to open the factory too",
);
assert.match(
  client,
  /const isOpening = item\.value !== true;/,
  "the client knows which direction it is flipping",
);
assert.match(
  client,
  /if \(!isOpening && reason\.length < 4\)/,
  "and it only asks for a reason when closing",
);
assert.match(
  api,
  /if \(confirm !== "إيقاف"\)/,
  "the typed word stays on the stop, where it belongs",
);
assert.match(api, /reason: reason \|\| null/, "an opening with no reason records null, not an empty string pretending to be one");

console.log("video switch: stopping asks for a reason and a word, opening asks for neither");
