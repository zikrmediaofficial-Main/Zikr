// On 2026-12-12 the GA4 block in the rebuilt panel showed six zeros and said nothing about
// why. The zeros were true: the Google Tag container was deleted on 27 November 2026, so the
// property has received no data since, and the deleted container leaves Google's trash on
// 27 December 2026, after which only a new container can send again. A reader who sees zeros
// cannot tell that apart from a broken read, and a reader after the second date needs to know
// the old container is gone rather than see a generic no-data message.
//
// This holds the arrangement:
//   - the note names both dates, so it stays useful before and after the recoverable window;
//   - the panel shows it only while the block is actually empty, so it cannot become a stale
//     claim once a container sends again;
//   - the emptiness rule covers every number the block prints.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";

const read = (path) => stripComments(readFileSync(path, "utf8"));

const note = read("src/features/admin/components/ga4-no-data-note.tsx");
const panel = read("src/features/admin/components/traffic-revenue-panel.tsx");

assert.match(note, /27 نوفمبر 2026/, "the note must name the date the container was deleted");
assert.match(note, /27 ديسمبر 2026/, "the note must name the date the deleted container stops being recoverable");
assert.match(note, /لا تصل أي بيانات/, "the note must say that no data is arriving, not only that the number is zero");
assert.match(note, /حاوية جديدة/, "the note must say that a new container is the only route after the window closes");

assert.match(
  panel,
  /import \{ Ga4NoDataNote \} from "@\/features\/admin\/components\/ga4-no-data-note"/,
  "the panel must render the note component, not a copy of its text",
);
assert.match(panel, /\{ga4IsEmpty \? <Ga4NoDataNote \/> : null\}/, "the note appears only while the block is empty");
assert.match(panel, /const ga4IsEmpty =/, "the panel must decide emptiness once, from the snapshot");

const emptiness = panel.slice(panel.indexOf("const ga4IsEmpty ="), panel.indexOf("return (", panel.indexOf("const ga4IsEmpty =")));
for (const field of ["activeUsers", "sessions", "pageViews", "events", "keyEvents"]) {
  assert.ok(emptiness.includes(`ga4Analytics.${field}`), `the emptiness rule must cover ${field}, or a zero in that card goes unexplained`);
}
assert.match(emptiness, /status === "connected"/, "the empty note is for a connected property that receives nothing, not for a missing connection");

console.log("admin-ga4-empty-note: the zeros name their cause, both dates, and stop explaining once data arrives");
