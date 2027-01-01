import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripSqlComments } from "../lib/source-code.mjs";

const canonical = "https://zikrmediaofficial.dpdns.org";
const migration = stripSqlComments(
  readFileSync("supabase/migrations/20270107160000_unify_editorial_source_canonical_domain.sql", "utf8"),
);
const envExample = readFileSync(".env.example", "utf8");
const canonicalConfig = readFileSync("scripts/verify-canonical-config.mjs", "utf8");
const prayerWorker = readFileSync(
  "supabase/functions/prayer-notification-worker/index.ts",
  "utf8",
);

assert.match(migration, /UPDATE\s+public\.content_sources/i);
assert.match(migration, /url\s*=\s*regexp_replace\(/i);
assert.match(migration, /zikrmediaofficial\[\.\]vercel\[\.\]app/);
assert.match(migration, /https:\/\/zikrmediaofficial\.dpdns\.org/);
assert.match(migration, /updated_at\s*=\s*now\(\)/i);
assert.match(migration, /WHERE\s+url\s+~\*/i);
assert.doesNotMatch(migration, /\b(?:DELETE\s+FROM|DROP\s+TABLE)\b/i);

const readEnv = (key) => envExample.match(new RegExp("^" + key + "=(.*)$", "m"))?.[1]?.trim() ?? "";
const workerFallback = prayerWorker.match(
  /Deno\.env\.get\("PUSH_CONTACT"\)\s*\?\?\s*"([^"]+)"/,
)?.[1] ?? "";

assert.equal(readEnv("NEXT_PUBLIC_SITE_URL"), canonical);
assert.equal(readEnv("AUTH_CALLBACK_URL"), canonical + "/auth/callback");
assert.equal(readEnv("PUSH_CONTACT"), workerFallback);
assert.equal(workerFallback, "mailto:admin@zikrmediaofficial.dpdns.org");
assert.doesNotMatch(envExample, /zikrmediaofficial\.vercel\.app/i);
assert.match(canonicalConfig, /examplePushContact !== prayerWorkerPushContact/);

console.log("Content source canonical domain and environment alignment passed.");
