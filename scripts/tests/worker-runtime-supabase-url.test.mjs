import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// The Supabase REST helpers resolve the project URL through the secret resolver, which
// reads process.env at run time. Next only inlines NEXT_PUBLIC_* values where the code
// names them literally, so a Worker with no SUPABASE_URL binding answers every
// secret-resolver-backed route with 503 "Missing SUPABASE_URL / NEXT_PUBLIC_SUPABASE_URL".
// That is what /api/kids/social-posts did on 2026-12-10 while /api/kids/content stayed
// green, because that route reads the inlined value instead. Pin the binding on both
// Workers so the split cannot come back.

const CONFIGS = ["wrangler.jsonc", "wrangler.admin.jsonc"];
const urls = [];

for (const name of CONFIGS) {
  const text = readFileSync(name, "utf8");
  const match = text.match(/"SUPABASE_URL"\s*:\s*"([^"]+)"/);
  assert.ok(match, `${name} must bind SUPABASE_URL in vars for run-time secret resolution`);
  const url = match[1];
  assert.match(url, /^https:\/\/[a-z0-9]+\.supabase\.co$/, `${name} SUPABASE_URL must be the bare project URL`);
  assert.ok(!url.endsWith("/rest/v1"), `${name} SUPABASE_URL must not carry the REST path; helpers append it`);
  urls.push(url);
}

assert.equal(new Set(urls).size, 1, "both Workers must point at the same Supabase project");
console.log("worker-runtime-supabase-url: ok", urls[0]);
