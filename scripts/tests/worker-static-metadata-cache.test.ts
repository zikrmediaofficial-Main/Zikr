import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// The metadata route is a pure projection of static site configuration. If it starts reading
// auth, cookies, a database or request headers, it must be removed from the shared metadata cache.
const manifest = readFileSync("src/app/manifest.ts", "utf8");
assert.match(manifest, /import \{ siteConfig \} from ["']@\/lib\/site["']/);
assert.match(manifest, /export default function manifest\(\): MetadataRoute\.Manifest/);
assert.doesNotMatch(manifest, /supabase|createClient|cookies\(|headers\(|auth\.|getUser\(|getSession\(/i);

const worker = readFileSync("worker.ts", "utf8");
assert.match(worker, /const publicStaticMetadata = url\.pathname === ["']\/manifest\.webmanifest["']/);
assert.match(worker, /!carriesReaderIdentity\(request\) \|\| publicStaticMetadata/);

// The cookie bypass exception is narrowly scoped to the metadata path, not the normal page cache.
assert.match(worker, /publicStaticMetadata = url\.pathname === ["']\/manifest\.webmanifest["']/);
console.log("worker static metadata cache: PWA manifest is static and the cookie exception is path-scoped");
