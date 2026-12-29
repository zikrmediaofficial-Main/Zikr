import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Every admin page carries its own title.
 *
 * The admin layout sets one title for the whole panel, so a page that declares
 * none inherits it and every tab reads «لوحة الإدارة | ذِكرٌ». On 2026-12-29
 * thirty of the sixty-one pages did exactly that - the whole audio section, the
 * whole kids section, battles, prophets, seerah, users, video and the studio -
 * and a person with six admin tabs open could not tell them apart.
 *
 * A redirect stub is not a page and needs no title: it answers with a location.
 */

const ROOT = join(process.cwd(), "src", "app", "(ar)", "admin");

function pageFiles(dir: string, found: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) pageFiles(path, found);
    else if (entry.name === "page.tsx") found.push(path);
  }
  return found;
}

const missing: string[] = [];
let pages = 0;
let stubs = 0;

for (const file of pageFiles(ROOT)) {
  const source = readFileSync(file, "utf8");
  const isStub = /redirect\(|permanentRedirect\(/.test(source) && source.split("\n").length < 12;
  if (isStub) {
    stubs += 1;
    continue;
  }
  pages += 1;
  const declares = source.includes("export const metadata") || source.includes("generateMetadata");
  if (!declares) missing.push(file.slice(process.cwd().length + 1));
}

assert.deepEqual(missing, [], `these admin pages inherit the layout title and need their own: ${missing.join(", ")}`);
assert.ok(pages > 50, `expected the admin tree to hold its pages; found ${pages} and ${stubs} redirect stubs`);

console.log(`admin page titles: ${pages} pages titled, ${stubs} redirect stubs skipped`);
