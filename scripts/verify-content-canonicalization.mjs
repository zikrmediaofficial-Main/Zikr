#!/usr/bin/env node
import { existsSync, readFileSync } from "node:fs";
import { stripComments } from "./lib/source-code.mjs";

// Every file this reads is source, and every assertion is that a call, an import or a token is
// present in it. A comment naming that token is not the token, so the reads strip comments before
// anything is matched. stripComments keeps every offset and line number, so a failure still points
// at the line a person will find.
const readSource = (path) => stripComments(readFileSync(path, "utf8"));

const failures = [];
const read = (path) => {
  if (!existsSync(path)) {
    failures.push(`missing required content-canonicalization file: ${path}`);
    return "";
  }
  return readSource(path);
};

const utility = read("src/lib/data/content-merge.ts");
if (!utility.includes("export function resolveCanonicalPublished")) {
  failures.push("content merge utility must expose the canonical published-source resolver");
}
if (!utility.includes("return primary.length > 0 ? primary : fallback;")) {
  failures.push("canonical published-source resolver must prefer populated primary content");
}

const canonicalServices = [
  ["src/features/articles/services/articles.ts", "resolveCanonicalPublished"],
  ["src/features/dua/services/dua.ts", "resolveCanonicalPublished"],
  ["src/features/companions/services/companions.ts", "resolveCanonicalPublished"],
  ["src/features/prophets/services/prophets.ts", "resolveCanonicalPublished"],
];

for (const [path, token] of canonicalServices) {
  const content = read(path);
  if (!content.includes(token)) {
    failures.push(`${path} must use the canonical published-source resolver`);
  }
  if (!content.includes("published=eq.true") && path.includes("/articles/")) {
    failures.push(`${path} must query only published canonical articles`);
  }
}

const dbFirstServices = [
  ["src/features/stories/services/stories.ts", "published=eq.true"],
  ["src/features/scholars/services/scholars.ts", "published=eq.true"],
  ["src/features/hadith/services/hadith.ts", "published=eq.true"],
];
for (const [path, token] of dbFirstServices) {
  if (!read(path).includes(token)) {
    failures.push(`${path} must keep published database filtering`);
  }
}

// /duas is a rule in next.config.ts now, not a page whose body is a permanentRedirect: a page
// that only redirects still costs a Worker invocation and Next bakes it into static HTML as a
// NEXT_REDIRECT payload. The requirement is unchanged - the legacy path must still reach /dua.
const nextConfigSource = read("next.config.ts");
if (!/source: '\/duas', destination: '\/dua'/.test(nextConfigSource)) {
  failures.push("legacy /duas route must remain a redirect to canonical /dua");
}

const publicRoutes = [
  "src/app/(ar)/library/page.tsx",
  "src/app/(ar)/stories/page.tsx",
  "src/app/(ar)/prophets/page.tsx",
  "src/app/(ar)/companions/page.tsx",
  "src/app/(ar)/scholars/page.tsx",
  "src/app/(ar)/dua/page.tsx",
];
for (const path of publicRoutes) {
  const content = read(path);
  if (!content.includes("features/")) {
    failures.push(`${path} must delegate data access to a feature service`);
  }
  if (content.includes("SUPABASE_SERVICE_ROLE_KEY") || content.includes("createAdminClient(")) {
    failures.push(`${path} must never use service-role database access`);
  }
}

if (failures.length) {
  console.error("CONTENT_CANONICALIZATION_CHECK_FAILED");
  for (const failure of failures) console.error(`❌ ${failure}`);
  process.exit(1);
}

console.log("✅ Phase 7 content-canonicalization checks passed");
