#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import { stripComments } from "./lib/source-code.mjs";

const root = process.cwd();
const production = "https://zikrmediaofficial.dpdns.org";
const nativeCallback = "com.zikr.app://auth/callback";
const localWildcard = "http://localhost:3000/**";
const loopbackIPv4 = "http://127.0.0.1:3000/**";
const loopbackIPv6 = "http://[::1]:3000/**";
const browserCallback = production + "/auth/callback";
const canonicalSupabaseProject = "ntflviervzcsrxndbpuk";
// The project this repository moved off on 2026-12-29. The lock below requires the current
// project in each contract file and refuses the retired one, so a half-migrated file cannot
// pass by keeping one line that still names the old host.
const retiredSupabaseProject = "zqtssvlvmkzeeyqghqfk";
const canonicalSupabaseUrl = `https://${canonicalSupabaseProject}.supabase.co`;


const failures = [];

// Documentation, workflow and TOML reads stay raw: those files carry the literal as the rule, and
// a `//` inside a URL there would blank the rest of its line. Code reads strip comments, because an
// assertion that `src/lib/site.ts` returns PRODUCTION_URL must not be satisfied by a comment saying
// it does.
function read(file) {
  const absolute = path.join(root, file);
  return fs.existsSync(absolute) ? fs.readFileSync(absolute, "utf8") : "";
}

function readSource(file) {
  const absolute = path.join(root, file);
  return fs.existsSync(absolute) ? stripComments(fs.readFileSync(absolute, "utf8")) : "";
}

function fail(message) {
  failures.push(message);
}

const config = read("supabase/config.toml");
const authBlock = config.match(/\[auth\]([\s\S]*?)(?=\n\[|$)/)?.[0] ?? "";
const siteUrl = authBlock.match(/^site_url\s*=\s*"([^"]+)"/m)?.[1] ?? "";
const redirectMatch = authBlock.match(/additional_redirect_urls\s*=\s*\[([\s\S]*?)\n\s*\]/m);
const redirects = redirectMatch
  ? Array.from(redirectMatch[1].matchAll(/"([^"]+)"/g), m => m[1])
  : [];

const expected = [nativeCallback, localWildcard, loopbackIPv4, loopbackIPv6, browserCallback];
if (siteUrl !== production) fail(`Supabase Auth site_url drift: ${siteUrl || "<missing>"}`);
if (JSON.stringify(redirects) !== JSON.stringify(expected)) {
  fail(`Supabase Auth redirect allowlist drift: ${JSON.stringify(redirects)}`);
}

const supabaseTargetFiles = [
  "docs/environment-variables.md",
  ".github/workflows/quality-gate.yml",
  ".github/workflows/supabase-production-health.yml",
  ".github/workflows/generate-ai-video.yml",
  ".github/workflows/publish-social.yml",
];
for (const file of supabaseTargetFiles) {
  const source = read(file);
  if (!source) {
    fail(`Missing Supabase target contract file: ${file}`);
    continue;
  }
  if (!source.includes(canonicalSupabaseUrl)) {
    fail(`Supabase target drift in ${file}; expected ${canonicalSupabaseUrl}`);
  }
  if (source.includes(retiredSupabaseProject)) {
    fail(`Retired Supabase project reference remains in ${file}; expected ${canonicalSupabaseProject} only`);
  }
}
const supabaseUrlReferenceDocs = [
  "docs/circleci-supabase-environment.md",
  "docs/AUTH_SYSTEM_GUIDE.md",
];
for (const file of supabaseUrlReferenceDocs) {
  const source = read(file);
  if (!source || !source.includes(canonicalSupabaseUrl)) {
    fail(`Canonical Supabase URL documentation drift in ${file}; expected ${canonicalSupabaseUrl}`);
  }
  if (source.includes(retiredSupabaseProject)) {
    fail(`Retired Supabase project reference remains in ${file}; expected ${canonicalSupabaseProject} only`);
  }
}
const supabaseProjectReferenceDocs = [
  "docs/SOURCE_OF_TRUTH.md",
  "docs/ENVIRONMENT_GOVERNANCE_2026-10-08.md",
];
for (const file of supabaseProjectReferenceDocs) {
  const source = read(file);
  if (!source || !source.includes(canonicalSupabaseProject)) {
    fail(`Canonical Supabase project reference drift in ${file}; expected ${canonicalSupabaseProject}`);
  }
  if (source.includes("wvetcauyerlkqvmntajq")) {
    fail(`Retired Supabase project reference remains in current documentation: ${file}`);
  }
  if (source.includes(retiredSupabaseProject)) {
    fail(`Retired Supabase project reference remains in current documentation: ${file}`);
  }
}
const environmentDocs = read("docs/environment-variables.md");
if (environmentDocs.includes("wvetcauyerlkqvmntajq")) {
  fail("Environment documentation still references the retired Supabase project");
}

const forbiddenAlias = /zikr-zikrmediaofficial\.vercel\.app/i;
const forbiddenVercelFallback = /process\.env\.VERCEL_URL\?\.trim\(\)/;
const runtimeFiles = [
  "src/lib/site.ts",
  "src/lib/env.ts",
  "src/lib/auth-enhanced.ts",
  "next.config.ts",
  "src/proxy.ts",
  "src/features/auth/actions.ts",
  "src/features/auth/integrations/google-oauth.ts",
  "src/app/(ar)/auth/callback/route.ts",
  "src/app/(ar)/auth/google/route.ts",
  "src/features/auth/components/google-oauth-button.tsx",
  "scripts/jobs/template-video-automation.ts",
  "supabase/functions/_shared/cors.ts",
];

for (const file of runtimeFiles) {
  const source = readSource(file);
  if (!source) {
    fail(`Missing canonical runtime file: ${file}`);
    continue;
  }
  if (forbiddenAlias.test(source)) fail(`Forbidden Vercel alias found in ${file}`);
}

const templateVideo = readSource("scripts/jobs/template-video-automation.ts");
if (forbiddenVercelFallback.test(templateVideo)) {
  fail("Background automation must not derive the public origin from VERCEL_URL");
}

const siteSource = readSource("src/lib/site.ts");
// The canonical origin is configuration now: it must read NEXT_PUBLIC_SITE_URL and
// fall back to the live Worker host, never to the retired Vercel deployment.
// The origin must stay configuration: NEXT_PUBLIC_SITE_URL with an https
// fallback. The fallback host moves with the deployment (Worker, then the custom
// domain), so assert its shape instead of pinning one hostname.
if (
  !siteSource.includes("process.env.NEXT_PUBLIC_SITE_URL") ||
  !/\|\|\s*\n\s*"https:\/\/[a-z0-9.-]+";/.test(siteSource)
) {
  fail("PRODUCTION_URL constant drifted");
}
if (/https:\/\/zikrmediaofficial\.vercel\.app/.test(siteSource)) {
  fail("PRODUCTION_URL still points at the retired Vercel deployment");
}
if (!siteSource.includes("return PRODUCTION_URL;")) {
  fail("enforceCanonicalProductionUrl must return PRODUCTION_URL");
}
if (!siteSource.includes("url: PUBLIC_SEO_URL") || !siteSource.includes("CUSTOM_DOMAIN_ACTIVE ? CUSTOM_DOMAIN_URL : PRODUCTION_URL")) {
  fail("siteConfig.url must be PUBLIC_SEO_URL (custom domain only when CUSTOM_DOMAIN_ACTIVE)");
}

const nextConfig = readSource("next.config.ts");
if (!nextConfig.includes("const canonicalClientSiteUrl = PRODUCTION_URL;")) {
  fail("next.config.ts must pin canonicalClientSiteUrl to PRODUCTION_URL");
}

const envSource = readSource("src/lib/env.ts");
if (!envSource.includes("resolveAppCallbackUrl") || !envSource.includes('"/auth/callback"') || !envSource.includes("PRODUCTION_URL")) {
  fail("src/lib/env.ts must pin AUTH_CALLBACK_URL to canonical /auth/callback");
}

const authEnhanced = readSource("src/lib/auth-enhanced.ts");
if (!authEnhanced.includes('host.endsWith(".vercel.app")') || !authEnhanced.includes("return PRODUCTION_URL")) {
  fail("Auth origin guard must reject Vercel aliases");
}

if (failures.length) {
  console.error("❌ CANONICAL_CONFIG_CHECK_FAILED");
  for (const failure of failures) console.error("  - " + failure);
  process.exit(1);
}

console.log("✅ Canonical configuration lock passed");
