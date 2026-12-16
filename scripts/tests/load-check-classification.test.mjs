/**
 * A challenge is not a failure, and it is not a pass either.
 *
 * On 2026-12-16 Cloudflare's Bot Fight Mode challenged a GitHub runner on nine routes, the load
 * check called those app failures, and the rollback job undid a good deploy - 27bfb9a0 went back to
 * d596a59c while the deploy run stayed green in the repository. The check already printed "this says
 * nothing about the Worker" and then failed anyway.
 *
 * So both directions are pinned here: an edge challenge must not fail the check, and a real problem
 * from our own Worker must still fail it even when challenges are present in the same run.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { classify, exitCodeFor } from "../lib/load-check-classify.mjs";

const BLOCK_PAGE = `<!DOCTYPE html><html><head><title>Attention Required! | Cloudflare</title></head>
<body><h1>Sorry, you have been blocked</h1><div class="cf-error-details">Cloudflare Ray ID: 8b1c2d3e</div></body></html>`;

// The edge talking, in the two shapes it used today.
assert.equal(classify({ status: 403, title: "Attention Required! | Cloudflare", body: BLOCK_PAGE }), "challenge");
assert.equal(classify({ status: 403, title: "Just a moment...", body: "<html>checking your browser</html>" }), "challenge");

// Ours, and unambiguously ours.
assert.equal(classify({ status: 500, title: "حديث", body: "<html>Internal Server Error</html>" }), "worker");
assert.equal(classify({ status: 200, title: "حديث رقم 3510", body: "<html>وَحَدَّثَنَا</html>" }), "ok");
assert.equal(classify({ status: 429, title: "Too many requests", body: "temporarily rate limited" }), "throttled");
assert.equal(classify({ status: null, title: "", body: "" }), "unreachable");

// The verdict: challenges alone do not fail, a real problem fails even alongside challenges.
assert.equal(exitCodeFor({ problems: [], inconclusive: ["challenged on nine routes"] }), 0);
assert.equal(exitCodeFor({ problems: ["a 5xx from the Worker"], inconclusive: [] }), 1);
assert.equal(exitCodeFor({ problems: ["a 5xx from the Worker"], inconclusive: ["challenged on nine routes"] }), 1);
assert.equal(exitCodeFor({ problems: [], inconclusive: [] }), 0);

// A name the caller imports and the module does not export fails at import time, before a single
// route is fetched, and no gate in this repository runs the load check - so nothing would see it.
const caller = readFileSync(new URL("../load-check.mjs", import.meta.url), "utf8");
const module_ = await import("../lib/load-check-classify.mjs");
const imported = [...caller.matchAll(/import\s*\{([^}]+)\}\s*from\s*"\.\/lib\/load-check-classify\.mjs"/g)]
  .flatMap((match) => match[1].split(","))
  .map((name) => name.trim())
  .filter(Boolean);
assert.ok(imported.length > 0, "load-check.mjs no longer imports the classifier; this test guards nothing");
const missing = imported.filter((name) => !(name in module_));
assert.deepEqual(missing, [], `load-check.mjs imports names the classifier does not export: ${missing.join(", ")}`);

console.log("load-check-classification: an edge challenge is inconclusive, a Worker failure still fails");
