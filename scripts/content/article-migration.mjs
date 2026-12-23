/**
 * Before and after a code-only article becomes a row: does the page still say the same thing?
 *
 * RUN BY HAND, IN TWO STEPS. This is not a guard and it is not wired into `pnpm verify`: it takes a
 * snapshot, the migration happens, and then it compares. There is no single run that can pass or
 * fail on its own, which is why it never belonged in scripts/ among the checks - it sat there with a
 * verify- prefix and was read as a guard that nothing ran.
 *
 *   node scripts/content/article-migration.mjs --snapshot /tmp/before.json
 *   node scripts/content/article-migration.mjs --compare /tmp/before.json /tmp/after.json
 *
 * The migration moves 58 articles out of src/features/articles/data and into content_library.
 * Fifty-eight live URLs are at stake, so an HTTP 200 is not the check - a migration that returns
 * 200 with a different article is worse than one that fails loudly. This reads each page, strips
 * the markup, keeps the words, and compares the words.
 *
 * The URLs are read from a list written by the generator, so the check cannot drift from the seed:
 * both come from the same 58 slugs.
 */
import "../ci-fetch-header.mjs"; // sends the CI header the canonical host skips on

import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const BASE = process.env.ARTICLE_MIGRATION_BASE_URL ?? "https://zikrmediaofficial.dpdns.org";
// The edge answers a request with no user agent with 403, which would look like a page that
// disappeared. A browser user agent is the one the site serves to a reader.
const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

function arg(name) {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

/** The words a reader sees: markup out, entities decoded, whitespace collapsed. */
export function readableText(html) {
  const withoutHead = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<head[\s\S]*?<\/head>/gi, " ");
  const text = withoutHead
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
  return text;
}

function digest(text) {
  return createHash("sha256").update(text, "utf8").digest("hex").slice(0, 16);
}

async function fetchPage(url) {
  // The site answers 503 on a cold cache miss and 200 on the retry - measured, not assumed: the
  // same URL returned 503 then 200 seconds apart. A baseline full of 503s would compare nothing,
  // so a retryable status is retried and the number of attempts is recorded with the page.
  let attempt = 0;
  let last = { status: 0, chars: 0, digest: "", text: "" };
  while (attempt < 3) {
    attempt += 1;
    const response = await fetch(url, { headers: { "User-Agent": USER_AGENT, Accept: "text/html" }, redirect: "follow" });
    const html = await response.text();
    const text = readableText(html);
    last = { status: response.status, chars: text.length, digest: digest(text), text, attempts: attempt };
    if (response.status !== 503 && response.status !== 429) return last;
    await new Promise((resolve) => setTimeout(resolve, 400 * attempt));
  }
  return last;
}

async function snapshot(outPath, slugs) {
  const pages = {};
  for (const slug of slugs) {
    for (const prefix of ["", "/en"]) {
      const url = `${BASE}${prefix}/library/${slug}`;
      const page = await fetchPage(url);
      pages[`${prefix}/library/${slug}`] = page;
      process.stdout.write(`${page.status} ${page.chars} ${url}\n`);
    }
  }
  writeFileSync(outPath, JSON.stringify({ base: BASE, takenAt: new Date().toISOString(), pages }, null, 1) + "\n", "utf8");
  const bad = Object.entries(pages).filter(([, page]) => page.status !== 200);
  console.log(`\n${Object.keys(pages).length} pages, ${bad.length} not 200`);
  if (bad.length) console.log(bad.map(([url, page]) => `  ${page.status} ${url}`).join("\n"));
  return bad.length === 0;
}

function compare(beforePath, afterPath) {
  const before = JSON.parse(readFileSync(beforePath, "utf8"));
  const after = JSON.parse(readFileSync(afterPath, "utf8"));
  const problems = [];
  for (const [url, page] of Object.entries(before.pages)) {
    const now = after.pages[url];
    if (!now) {
      problems.push(`${url}: missing from the after snapshot`);
      continue;
    }
    if (now.status !== 200) problems.push(`${url}: ${page.status} before, ${now.status} after`);
    else if (now.digest !== page.digest) {
      problems.push(`${url}: text changed (${page.chars} chars before, ${now.chars} after)`);
    }
  }
  if (problems.length) {
    console.log(`CHANGED: ${problems.length} of ${Object.keys(before.pages).length} pages`);
    console.log(problems.join("\n"));
    return false;
  }
  console.log(`IDENTICAL: all ${Object.keys(before.pages).length} pages read the same before and after`);
  return true;
}

const slugsFile = arg("slugs") ?? "scripts/code-only-article-slugs.txt";
const mode = arg("snapshot") ? "snapshot" : arg("compare") ? "compare" : null;
if (!mode) {
  console.error("usage: --snapshot <out.json> | --compare <before.json> <after.json>");
  process.exit(2);
}
if (mode === "snapshot") {
  const slugs = readFileSync(slugsFile, "utf8").split("\n").map((line) => line.trim()).filter(Boolean);
  const ok = await snapshot(arg("snapshot"), slugs);
  process.exit(ok ? 0 : 1);
} else {
  const [beforePath, afterPath] = process.argv.slice(process.argv.indexOf("--compare") + 1);
  process.exit(compare(beforePath, afterPath) ? 0 : 1);
}
