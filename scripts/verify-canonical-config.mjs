#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { stripComments } from "./lib/source-code.mjs";
import { RETIRED_SUPABASE_PROJECT_REF } from "./lib/canonical-supabase-project.mjs";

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
const retiredSupabaseProject = RETIRED_SUPABASE_PROJECT_REF;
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

// Everything a live file may name is checked below. The old lock read five hand-picked files,
// which is how the retired project survived in ninety-seven live files after the first fix.
const historyPaths = new Set([
  "PROJECT_STATUS.md",
  "docs/DB_WORKFLOW_PROJECT_REF_2026-12-13.md",
  "docs/EGRESS_2026-12-20_THE_BUILD_IS_THE_CONSUMER.md",
  "docs/ENVIRONMENT_GOVERNANCE_2026-10-08.md",
  "docs/audit/evidence-2026-11-18.md",
  "docs/audits/CONTINUOUS_CLOSEOUT_LEDGER.md",
  "docs/audits/FILE_STATUS_MATRIX_2026-11-01.md",
  "docs/audits/FINAL_REVIEW_2026-11-16.md",
  "docs/audits/PR320_FILE_STATUS_OVERLAY_2026-11-13T2058Z.md",
  "docs/SUPABASE_STORAGE_UPLOAD_RUNBOOK_2026-12-14.md",
  "docs/finalization/PHASE_5_ENVIRONMENT_RECONCILIATION_2026-10-02.md",
  "supabase/REMOTE_MIGRATION_LEDGER.md",
]);

// The one file allowed to contain the retired ref: it is where the ref is defined, so that the
// lock, the tests and the deploy preflight can refuse it without each carrying a copy.
const retiredDefinitionFile = "scripts/lib/canonical-supabase-project.mjs";

// Other Supabase projects this repository names on purpose, each because a reconciliation check
// has to compare against the project it came from. Any ref not listed here and not the live one
// fails, which is the part that makes this a one-time problem.
const knownOtherProjects = new Map([
  ["ymxdswkaxafakugktsim", "the project the prayer-push cron jobs were configured on before the move"],
  ["nmdeazfmtncelykzxkhs", "the project named in the cron-reconcile guard's negative case"],
  ["eydxvcamhjhajxjrsgym", "named in the hygiene denylist, which is where a retired project should appear"],
]);

const supabaseHostPattern = /([a-z0-9]{15,})\.supabase\.co/g;
function listTrackedFiles() {
  try {
    return execFileSync("git", ["ls-files", "-z"], {
      encoding: "utf8",
      maxBuffer: 128 * 1024 * 1024,
      cwd: root,
    }).split("\0").filter(Boolean);
  } catch {
    // No git, or a checkout exported without it. Walk instead of failing open: a lock that
    // cannot see the tree must still refuse what it can read.
    const out = [];
    const walk = (dir) => {
      for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
        if (entry.name === ".git" || entry.name === "node_modules" || entry.name === ".next") continue;
        const rel = dir ? `${dir}/${entry.name}` : entry.name;
        if (entry.isDirectory()) walk(rel);
        else out.push(rel);
      }
    };
    walk("");
    return out;
  }
}

const tracked = listTrackedFiles();

let liveFilesRead = 0;
for (const file of tracked) {
  if (historyPaths.has(file) || file === retiredDefinitionFile || file.startsWith("supabase/migrations/")) continue;
  const source = read(file);
  if (!source || source.includes("\0")) continue; // binary, or missing
  liveFilesRead += 1;
  if (source.includes(RETIRED_SUPABASE_PROJECT_REF)) {
    fail(`Retired Supabase project ${RETIRED_SUPABASE_PROJECT_REF} is named in a live file: ${file}`);
  }
  for (const match of source.matchAll(supabaseHostPattern)) {
    const ref = match[1];
    if (ref === canonicalSupabaseProject || knownOtherProjects.has(ref)) continue;
    fail(`${file} names Supabase project ${ref}; the live project is ${canonicalSupabaseProject}`);
  }
}
if (liveFilesRead < 1000) {
  fail(`the live-file scan read only ${liveFilesRead} files, which means it did not see the tree it was meant to check`);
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

const envExample = read(".env.example");
const exampleSiteUrl = envExample.match(/^NEXT_PUBLIC_SITE_URL=(.*)$/m)?.[1]?.trim() ?? "";
const exampleAuthCallback = envExample.match(/^AUTH_CALLBACK_URL=(.*)$/m)?.[1]?.trim() ?? "";
const examplePushContact = envExample.match(/^PUSH_CONTACT=(.*)$/m)?.[1]?.trim() ?? "";
const prayerWorker = readSource("supabase/functions/prayer-notification-worker/index.ts");
const prayerWorkerPushContact = prayerWorker.match(/Deno\.env\.get\("PUSH_CONTACT"\)\s*\?\?\s*"([^"]+)"/)?.[1] ?? "";
if (exampleSiteUrl !== production) fail(`.env.example NEXT_PUBLIC_SITE_URL drifted: ${exampleSiteUrl || "<missing>"}`);
if (exampleAuthCallback !== browserCallback) fail(`.env.example AUTH_CALLBACK_URL drifted: ${exampleAuthCallback || "<missing>"}`);
if (!prayerWorkerPushContact || examplePushContact !== prayerWorkerPushContact) {
  fail(`.env.example PUSH_CONTACT must match the prayer worker fallback: ${prayerWorkerPushContact || "<missing>"}`);
}
if (/zikrmediaofficial\.vercel\.app/i.test(envExample)) {
  fail(".env.example still references the retired Vercel production host");
}

if (failures.length) {
  console.error("❌ CANONICAL_CONFIG_CHECK_FAILED");
  for (const failure of failures) console.error("  - " + failure);
  process.exit(1);
}

console.log("✅ Canonical configuration lock passed");
