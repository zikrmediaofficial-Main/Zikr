import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ZIKR_MEDIA_FETCH_USER_AGENT } from "../../src/features/videos/providers/media-response";

// Our own media fetches have to say who they are.
//
// The public host answers 403 to curl's default User-Agent, python-requests, Go-http-client and
// node's default, and 200/307 to anything else - measured 2026-12-31. So a fetch that omits the
// header is refused for a reason that has nothing to do with the file, and the caller reads that
// refusal as "the media is gone": in the stored-film revalidation pass, the catch sets the row back
// to pending. This is the guard against a silent default creeping back in.

assert.match(ZIKR_MEDIA_FETCH_USER_AGENT, /^[A-Za-z0-9._-]+\/\d+\.\d+/, "the UA is a product token with a version");
assert.match(ZIKR_MEDIA_FETCH_USER_AGENT, /https:\/\//, "the UA says where it comes from");
assert.doesNotMatch(ZIKR_MEDIA_FETCH_USER_AGENT, /\b(node|undici|curl|python|go-http-client)\b/i, "the UA must not be a client default");

// The download of a stored film is the call site this exists for. Comments are stripped first, so a
// commented-out header cannot satisfy the check, and the assertion is scoped to the fetch expression
// itself rather than to a name that happens to appear elsewhere in a ten-thousand-line file.
const source = readFileSync("scripts/jobs/template-video-automation.ts", "utf8")
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .replace(/^[ \t]*\/\/.*$/gm, "");
const fetchLine = source.split("\n").find((line) => line.includes("fetch(row.video_url"));
assert.ok(fetchLine, "the stored-film download is still in template-video-automation.ts");
assert.match(
  fetchLine,
  /headers:\s*\{\s*"User-Agent":\s*ZIKR_MEDIA_FETCH_USER_AGENT\s*\}/,
  "the stored-film download must send our User-Agent: " + String(fetchLine).trim(),
);

console.log("media-fetch-user-agent: the constant is a product token and the download sends it");
