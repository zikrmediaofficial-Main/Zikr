#!/usr/bin/env node
/**
 * The negative fixture for verify-static-pages.mjs.
 *
 * A check that only ever passes is not a check. On 2026-12-14 the deploy learned that lesson
 * with five routes that had no prerendered HTML, so this proves both directions: a list whose
 * routes all have HTML passes, and a list naming one route the build did not prerender fails
 * and names it. The prefix case is here too, because a prefix with nothing under it publishes
 * nothing and would otherwise look fine.
 *
 * Run: node scripts/tests/verify-static-pages.test.mjs
 */
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const script = join(here, "..", "verify-static-pages.mjs");

function fixture({ html = [], pages = [], prefixes = [] }) {
  const root = mkdtempSync(join(tmpdir(), "static-pages-"));
  for (const file of html) {
    const path = join(root, "app", file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, "<!DOCTYPE html><html></html>");
  }
  mkdirSync(join(root, "app"), { recursive: true });
  const config = join(root, "static-pages.json");
  writeFileSync(config, JSON.stringify({ pages, prefixes, excluded: {} }, null, 2));
  return root;
}

function run({ root, config }) {
  const result = spawnSync(process.execPath, [script], {
    encoding: "utf8",
    env: {
      ...process.env,
      STATIC_PAGES_FILE: config ?? join(root, "static-pages.json"),
      NEXT_APP_DIR: join(root, "app"),
    },
  });
  return { code: result.status, out: (result.stdout ?? "") + (result.stderr ?? "") };
}

let failures = 0;
function check(name, condition, detail) {
  if (condition) {
    console.log(`  ok    ${name}`);
  } else {
    failures += 1;
    console.error(`  FAIL  ${name}${detail ? `\n        ${detail}` : ""}`);
  }
}

// 1. Every listed route has prerendered HTML, including a route group and a page.html route.
{
  const root = fixture({
    html: ["index.html", "en/about.html", "kids/page.html", "kids/achievements.html", "(ar)/faq.html"],
    pages: ["/", "/en/about", "/kids", "/kids/achievements", "/faq"],
    prefixes: ["/kids/"],
  });
  const { code, out } = run({ root });
  check("all listed routes prerendered -> exit 0", code === 0, out);
  rmSync(root, { recursive: true, force: true });
}

// 2. One listed route has no HTML - the case that failed five deploys. It must fail and name it.
{
  const root = fixture({
    html: ["index.html", "en/about.html"],
    pages: ["/", "/en/about", "/en/faq"],
  });
  const { code, out } = run({ root });
  check("a listed route with no HTML -> exit 1", code === 1, out);
  check("the failing route is named", out.includes("/en/faq"), out);
  check("the passing routes are not named as missing", !/not prerendered.*\/en\/about/.test(out), out);
  rmSync(root, { recursive: true, force: true });
}

// 3. A prefix with no prerendered route under it publishes nothing and must fail.
{
  const root = fixture({
    html: ["index.html"],
    pages: ["/"],
    prefixes: ["/mushaf/"],
  });
  const { code, out } = run({ root });
  check("a prefix with no routes -> exit 1", code === 1, out);
  check("the empty prefix is named", out.includes("/mushaf/"), out);
  rmSync(root, { recursive: true, force: true });
}

// 4. No build output at all must not read as success.
{
  const root = mkdtempSync(join(tmpdir(), "static-pages-"));
  writeFileSync(join(root, "static-pages.json"), JSON.stringify({ pages: ["/"], prefixes: [] }));
  const { code, out } = run({ root });
  check("no build output -> exit 1", code === 1, out);
  rmSync(root, { recursive: true, force: true });
}

// 5. The route file exists and only the mapping is wrong. A file under a route group and a
//    nested directory must map to the URL it serves, and must NOT satisfy the URL that carries
//    the group's name. This is the bug the first version of the mapping had: it sliced paths
//    against the wrong root, so en/about.html was read as /about.
{
  const root = fixture({
    html: ["(ar)/library/knowledge/one.html", "en/about.html"],
    pages: ["/library/knowledge/one", "/en/about"],
  });
  const { code, out } = run({ root });
  check("group and nested paths map to the URL they serve", code === 0, out);
  rmSync(root, { recursive: true, force: true });
}

{
  const root = fixture({
    html: ["(ar)/library/knowledge/one.html"],
    pages: ["/ar/library/knowledge/one"],
  });
  const { code, out } = run({ root });
  check("a group name is not part of the URL", code === 1, out);
  check("the misnamed route is named", out.includes("/ar/library/knowledge/one"), out);
  rmSync(root, { recursive: true, force: true });
}

if (failures > 0) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nall static-pages checks passed");
