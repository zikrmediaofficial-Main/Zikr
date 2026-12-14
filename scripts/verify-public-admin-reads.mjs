#!/usr/bin/env node
/**
 * The build now runs with the service-role key, so a prerendered page reads the
 * database the way the Worker does: past row-level security. That makes one question
 * load bearing, on every public surface that uses the admin REST helper:
 *
 *   does this read filter for published data?
 *
 * A cached page carrying a draft is worse than a slow page, so this check pins the
 * filters that keep drafts out, and it fails when a new public route picks up the
 * admin helper without being registered here with its filter.
 *
 * Usage: node scripts/verify-public-admin-reads.mjs
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const IMPORT = "lib/supabase/admin-rest";

/**
 * Every admin read that a public route can reach, with the filter that keeps
 * unpublished rows out. Each entry is a substring that must appear in the file.
 */
const REGISTERED = [
  {
    file: "src/lib/data/publication-visibility.ts",
    why: "resolves the publication state of a slug before a page trusts it",
    requires: ['select=published', 'rows[0].published === true'],
  },
  {
    file: "src/app/api/kids/social-posts/route.ts",
    why: "public Kids social feed",
    requires: ["published_at=not.is.null", "published=eq.true", "is_active=eq.true"],
  },
  {
    file: "src/app/api/kids/videos/route.ts",
    why: "public Kids video feed",
    requires: ["status=eq.completed"],
  },
  {
    file: "src/features/relations/services/related-content.ts",
    why: "related-content rail on public pages",
    requires: ['is_published: "eq.true"'],
  },
];

function walk(dir, out = []) {
  let names;
  try {
    names = readdirSync(dir);
  } catch {
    return out;
  }
  for (const name of names) {
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(full);
  }
  return out;
}

const failures = [];

// 1. The registered reads must still carry their filter.
for (const entry of REGISTERED) {
  let source;
  try {
    source = readFileSync(entry.file, "utf8");
  } catch {
    failures.push(`${entry.file}: registered public admin read is missing from the tree.`);
    continue;
  }
  // Two import paths reach the same helper: the Worker-safe module and the server
  // module, which re-exports it. What matters is that the read goes through it.
  if (!source.includes("supabaseServerAdminRequest")) {
    failures.push(`${entry.file}: no longer reads through the admin REST helper; update this registry.`);
    continue;
  }
  for (const required of entry.requires) {
    if (!source.includes(required)) {
      failures.push(`${entry.file} (${entry.why}): missing the published filter "${required}".`);
    }
  }
}

// 2. A public route must not pick up the admin helper without registering its filter.
const registeredFiles = new Set(REGISTERED.map((entry) => entry.file));
const appFiles = walk("src/app").filter((file) => {
  if (file.includes("/admin/") || file.endsWith("/admin")) return false;
  if (file.startsWith("src/app/api/admin")) return false;
  return readFileSync(file, "utf8").includes(IMPORT);
});
for (const file of appFiles) {
  if (!registeredFiles.has(file)) {
    failures.push(
      `${file}: a public route reads through the admin helper and is not registered in scripts/verify-public-admin-reads.mjs. Add it with the filter that keeps unpublished rows out.`,
    );
  }
}

if (failures.length > 0) {
  console.error("[public-admin-reads] failed:");
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}

console.log(
  `[public-admin-reads] ${REGISTERED.length} registered admin reads carry their published filters; ${appFiles.length} public route files use the admin helper.`,
);
