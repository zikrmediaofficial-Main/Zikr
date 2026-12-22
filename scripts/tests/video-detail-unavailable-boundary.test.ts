import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";

// On 22 December every film page answered 500 in both locales. The read had failed, the service
// threw its honest 503, and nothing caught it at either boundary - so a server component throw
// rendered the error page. These assertions are about the two boundaries, not about the throw:
// the throw is correct and stays.

const page = stripComments(readFileSync("src/app/(ar)/videos/[slug]/page.tsx", "utf8"));
const api = stripComments(readFileSync("src/app/api/content/videos/[slug]/route.ts", "utf8"));

// The page catches the service's own error type and distinguishes it from a missing film.
assert.match(page, /catch \(error\)/, "the detail page must catch the read's failure");
assert.match(page, /error instanceof ServiceError/, "the page must catch the service error, not everything");
assert.match(page, /kind: "unavailable"/, "the page must carry an unavailable state distinct from a missing film");
assert.match(page, /data-zikr-unavailable/, "the unavailable state must carry the marker the Worker refuses to store");
assert.match(page, /notFound\(\)/, "a film that genuinely does not exist must still 404");

// The API route answers with the service's sentence and its status, not an empty 500.
assert.match(api, /error instanceof ServiceError/, "the API route must catch the service error");
assert.match(api, /status: error\.statusCode \?\? 503/, "the API route must answer the service's status, defaulting to 503");
assert.match(api, /status: 404/, "a missing film must still answer 404");

// The throw itself stays: it is what makes "could not ask" distinguishable from "not there".
const service = stripComments(readFileSync("src/features/videos/services/videos.ts", "utf8"));
assert.match(service, /"VIDEO_UNAVAILABLE"/, "the service keeps its honest 503 for a failed read");
