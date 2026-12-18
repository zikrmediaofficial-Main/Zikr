import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

// The thousand hadith detail pages cost a thousand `hadiths` reads per build. On 2026-12-18 the
// project logs showed 748,703 of them in 24 hours, because every gate and mirror build baked the
// corpus for a pull request. The rule that keeps that from coming back is narrow on purpose: the
// deploy build sets HADITH_PRERENDER, and no other workflow does.

const service = readFileSync("src/features/hadith/services/hadith.ts", "utf8");
const deploy = readFileSync(".github/workflows/deploy-cloudflare.yml", "utf8");

// The guard has to sit before the query, or the fetch happens and the flag only hides its result.
const guardAt = service.indexOf("if (!HADITH_PRERENDER_ENABLED) return [];");
const fetchAt = service.indexOf("/rest/v1/hadiths?select=hadith_number,hadith_books(slug)");
assert.ok(guardAt > 0, "the prerender targets must return nothing when the flag is off");
assert.ok(fetchAt > 0, "the prerender target query must still exist");
assert.ok(guardAt < fetchAt, "the flag must be read before the query, not after it");

assert.match(
  service,
  /export const HADITH_PRERENDER_ENABLED = process\.env\.HADITH_PRERENDER === "1";/,
  "the flag is read in the service, so a build without it never asks the database",
);

// Exactly one workflow sets it, and it is the deploy.
const workflows = readdirSync(".github/workflows").filter((name) => name.endsWith(".yml"));
const setters = workflows.filter((name) =>
  /^\s*HADITH_PRERENDER:\s*"?1"?\s*$/m.test(readFileSync(`.github/workflows/${name}`, "utf8")),
);
assert.deepEqual(setters, ["deploy-cloudflare.yml"], `only the deploy build may bake the corpus; got ${setters.join(", ")}`);

// And it is on the public build, the one whose output is published as assets - not the admin build.
const publicBuild = deploy.slice(deploy.indexOf("Build the public worker without the admin surface"));
assert.match(publicBuild.slice(0, 1200), /HADITH_PRERENDER: "1"/, "the public build is the one that bakes the pages");

console.log("hadith-prerender-deploy-only: ok (the corpus is baked by the deploy build and no other)");
