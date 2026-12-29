import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// The PWA manifest is a static asset under public/, not a dynamic metadata route. #2094 moved it
// out of src/app/manifest.ts so the Worker can serve it from the static layer, and #2074 added the
// cookie-bypass exception in worker.ts that lets it be cached at the edge. Those two landed
// separately: #2094 deleted the route and #2074's test still read it by path, so main's gate went
// red on src-path-exists after both were in. The manifest is still pure static configuration, and
// that is what this asserts - now against the file that actually holds it.
const manifest = JSON.parse(readFileSync("public/manifest.webmanifest", "utf8"));
assert.equal(typeof manifest.name, "string");
assert.equal(typeof manifest.short_name, "string");
assert.equal(typeof manifest.start_url, "string");
assert.ok(Array.isArray(manifest.icons) && manifest.icons.length > 0, "the manifest must keep its icons");
assert.doesNotMatch(
  JSON.stringify(manifest),
  /supabase|createClient|cookies\(|headers\(|auth\.|getUser\(|getSession\(/i,
  "a static manifest cannot read auth, cookies, a database or request headers",
);

const worker = readFileSync("worker.ts", "utf8");
assert.match(worker, /const publicStaticMetadata = url\.pathname === ["']\/manifest\.webmanifest["']/);
assert.match(worker, /!carriesReaderIdentity\(request\) \|\| publicStaticMetadata/);

// The cookie bypass exception is narrowly scoped to the metadata path, not the normal page cache.
assert.match(worker, /publicStaticMetadata = url\.pathname === ["']\/manifest\.webmanifest["']/);
console.log("worker static metadata cache: PWA manifest is static and the cookie exception is path-scoped");
