// A check that talks to the site without the CI header is not measuring the site.
//
// The canonical host sits behind the zone's bot rules, which answer a scripted client with 403.
// A custom ruleset skips the header `x-zikr-ci-smoke`, and scripts/ci-fetch-header.mjs attaches it
// to every fetch the scripts make to our own host. A script that forgets the import still runs,
// still gets answers, and every answer is 403 - which reads like a broken route, a failed deploy
// or a blocked page, and has sent this repo hunting all three.
//
// So the rule is checked rather than remembered: anything under scripts/ that calls fetch and
// names our host, or a base URL that defaults to it, has to import the wrapper. Adding a script
// that forgets it fails here instead of in a nightly that nobody reads.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = new URL("../../", import.meta.url).pathname;
const SCRIPTS = join(ROOT, "scripts");
const WRAPPER = "ci-fetch-header.mjs";

const HOST = /zikrmediaofficial\.dpdns\.org/;
// Base URLs that default to our host. A script taking one of these is talking to the site even
// when the literal hostname appears nowhere in it.
const SITE_BASE_ENV = /\b(SITE_URL|STATIC_BASE_URL|LOAD_CHECK_PUBLIC_DOMAIN|SITE_BASE_URL|DEPLOYMENT_URL)\b/;
const CALLS_FETCH = /\bfetch\s*\(/;
// Anchored at the start of a line so a comment mentioning the import cannot satisfy it.
const IMPORTS_WRAPPER = new RegExp(`^\\s*import\\s+["'][^"']*${WRAPPER.replace(".", "\\.")}["']`, "m");

function sources(dir) {
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === "tests") continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...sources(path));
    else if (/\.(mjs|ts)$/.test(entry.name)) found.push(path);
  }
  return found;
}

const offenders = [];
const covered = [];
for (const path of sources(SCRIPTS)) {
  if (path.endsWith(WRAPPER)) continue;
  const source = readFileSync(path, "utf8");
  if (!CALLS_FETCH.test(source)) continue;
  if (!HOST.test(source) && !SITE_BASE_ENV.test(source)) continue;
  (IMPORTS_WRAPPER.test(source) ? covered : offenders).push(relative(ROOT, path));
}

assert.deepEqual(
  offenders,
  [],
  `these scripts fetch the site without scripts/${WRAPPER}, so the bot rules answer them with 403: ${offenders.join(", ")}`,
);
assert.ok(covered.length >= 14, `expected the scripts that talk to the site to be covered, found ${covered.length}`);

console.log(`ci-header-coverage: ok - ${covered.length} scripts that fetch the site all send the CI header`);
