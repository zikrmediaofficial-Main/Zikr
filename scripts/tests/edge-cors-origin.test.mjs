import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";
import test from "node:test";

const LIVE_ORIGIN = "https://zikrmediaofficial.dpdns.org";
const cors = stripComments(readFileSync("supabase/functions/_shared/cors.ts", "utf8"));

test("the edge functions allow the live site origin, not the retired Vercel host", () => {
  assert.match(
    cors,
    new RegExp(`const CANONICAL_ORIGIN = ['"]${LIVE_ORIGIN.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}['"]`),
    "CANONICAL_ORIGIN must be the host the site is actually served from",
  );
  const quotedOrigins = [...cors.matchAll(/['"](https:\/\/[^'"]+)['"]/g)].map((match) => match[1]);
  assert.ok(quotedOrigins.length > 0, "the file must declare at least one origin");
  for (const origin of quotedOrigins) {
    assert.ok(
      !/vercel\.app/.test(origin),
      `the CORS allow-list must not name a vercel.app host (found ${origin}): that project is deleted, so allowing it rejects the live site's browser calls`,
    );
  }
});

test("the allow-list is explicit and never a wildcard", () => {
  assert.ok(
    !/Access-Control-Allow-Origin'\s*:\s*['"]\*['"]/.test(cors),
    "Access-Control-Allow-Origin must never be '*'",
  );
  const known = cors.match(/const KNOWN_SITE_ORIGINS = \[([\s\S]*?)\];/);
  assert.ok(known, "KNOWN_SITE_ORIGINS must exist so the allowed hosts are visible in one place");
  assert.match(known[1], /CANONICAL_ORIGIN/, "the canonical origin must be part of the allow-list");
  const explicit = [...known[1].matchAll(/['"](https:\/\/[^'"]+)['"]/g)].map((match) => match[1]);
  for (const origin of explicit) {
    assert.ok(origin.startsWith("https://"), `every allowed origin must be https: ${origin}`);
    assert.ok(!/vercel\.app/.test(origin), `an allowed origin must not be a vercel.app host: ${origin}`);
  }
  assert.ok(
    explicit.length <= 3,
    `the allow-list must stay short and explicit, found ${explicit.length} entries`,
  );
});

test("the prayer notification worker no longer points its contact at the retired host", () => {
  const worker = stripComments(readFileSync("supabase/functions/prayer-notification-worker/index.ts", "utf8"));
  assert.ok(!/vercel\.app/.test(worker), "the push contact must not be a mailto at the retired vercel.app domain");
});
