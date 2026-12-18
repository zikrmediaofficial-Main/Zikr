import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describeGeminiProbe } from "../../src/lib/services/gemini-key-health";

const source = readFileSync("src/lib/services/gemini-key-health.ts", "utf8");
const panel = readFileSync("src/lib/services/api-health.ts", "utf8");

// The defect this replaces: Boolean(GEMINI_API_KEY) is a check for a string.
assert.doesNotMatch(panel, /hasGeminiKey/, "presence of a key must not be the health check");
assert.match(panel, /checkGeminiKeyHealth\(\)/);

// It asks the API, once, and caches the answer for a day.
assert.match(source, /generativelanguage\.googleapis\.com\/v1beta\/models/);
assert.match(source, /const CACHE_MS = 24 \* 60 \* 60 \* 1000;/);
assert.match(source, /admin_settings\?on_conflict=key/);
assert.match(source, /readCachedProbe/);

// A refusal is an error carrying Google's own sentence, not a warning about configuration.
const refused = describeGeminiProbe({
  checkedAt: "2026-12-17T07:40:00.000Z",
  status: "refused",
  httpStatus: 403,
  message: "Your API key was reported as leaked. Please use another API key.",
});
assert.equal(refused.status, "error");
assert.match(refused.message, /reported as leaked/, "the dashboard must quote what Google said");
assert.match(refused.message, /HTTP 403/);

const ok = describeGeminiProbe({ checkedAt: "2026-12-17T07:40:00.000Z", status: "ok", httpStatus: 200, message: "" });
assert.equal(ok.status, "ok");

// A network failure is not a verdict on the key and must not be cached as one.
assert.match(source, /must not be cached as one/);
assert.doesNotMatch(source, /catch \{\s*return \{ checkedAt, status: 'refused'/);

console.log("gemini-key-health: presence is not a check, a 403 is an error, and the answer is cached for a day.");
