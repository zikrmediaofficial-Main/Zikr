#!/usr/bin/env node
// Content that the admin flow writes as files in the repository has to reach
// the Worker as one static asset: the Worker has no filesystem, so walking
// content/articles or content/competitions at request time returns nothing.
// This script writes the two bundles the app reads instead, and `prebuild`
// runs it so a deploy always carries the current files.
import { readdir, readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "public", "content-bundles");

async function walk(dir, base = dir) {
  const files = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(full, base)));
    else if (entry.isFile() && entry.name.endsWith(".json")) files.push(path.relative(base, full));
  }
  return files.sort();
}

export async function buildContentBundles() {
  const articleFiles = await walk(path.join(root, "content", "articles"));
  const articles = [];
  for (const file of articleFiles) {
    articles.push(JSON.parse(await readFile(path.join(root, "content", "articles", file), "utf8")));
  }

  // Same rule the runtime used to apply: every JSON file under
  // content/competitions except the scratch `data/` directory, with a series
  // file's array flattened next to the single-competition files.
  const competitionFiles = (await walk(path.join(root, "content", "competitions"))).filter(
    (file) => !file.startsWith(`data${path.sep}`),
  );
  const competitions = [];
  for (const file of competitionFiles) {
    const parsed = JSON.parse(await readFile(path.join(root, "content", "competitions", file), "utf8"));
    if (Array.isArray(parsed)) competitions.push(...parsed);
    else competitions.push(parsed);
  }

  // السيرة النبوية: every JSON file under content/narrative-corpus/seerah,
  // ordered by the stage `order` so the page bundle carries the chronology.
  const seerahDir = path.join(root, "content", "narrative-corpus", "seerah");
  const seerahNarratives = [];
  for (const file of await walk(seerahDir)) {
    seerahNarratives.push(JSON.parse(await readFile(path.join(seerahDir, file), "utf8")));
  }
  seerahNarratives.sort((a, b) => a.order - b.order);

  // العلماء: every JSON file under content/narrative-corpus/scholars, keyed by slug.
  // The sources/ directory is the stored page text the entries were written on and checked
  // against; it is evidence, not copy, so it stays out of the bundle the page reads.
  const scholarsDir = path.join(root, "content", "narrative-corpus", "scholars");
  const scholarNarratives = [];
  for (const file of await walk(scholarsDir)) {
    if (file.startsWith(`sources${path.sep}`)) continue;
    scholarNarratives.push(JSON.parse(await readFile(path.join(scholarsDir, file), "utf8")));
  }
  scholarNarratives.sort((a, b) => String(a.slug).localeCompare(String(b.slug)));

  // القصص: every JSON file under content/narrative-corpus/stories, keyed by slug, ordered by
  // slug so the index does not move between deploys. The stations inside an entry carry their
  // own `order`, and the reader sorts on it.
  // The sources/ directory holds the stored tafsir page text the entries were written on and
  // checked against; it is evidence, not copy, so it stays out of the bundle the page reads -
  // the same rule the scholars branch above applies for the same reason.
  const storiesDir = path.join(root, "content", "narrative-corpus", "stories");
  const storyNarratives = [];
  for (const file of await walk(storiesDir)) {
    if (file.startsWith(`sources${path.sep}`)) continue;
    storyNarratives.push(JSON.parse(await readFile(path.join(storiesDir, file), "utf8")));
  }
  storyNarratives.sort((a, b) => String(a.slug).localeCompare(String(b.slug)));

  return {
    "article-files.json": articles,
    "competitions.json": competitions,
    "seerah-narratives.json": seerahNarratives,
    "scholar-narratives.json": scholarNarratives,
    "story-narratives.json": storyNarratives,
  };
}

async function main() {
  const bundles = await buildContentBundles();
  await mkdir(outDir, { recursive: true });
  for (const [name, rows] of Object.entries(bundles)) {
    const target = path.join(outDir, name);
    await writeFile(target, `${JSON.stringify(rows)}\n`, "utf8");
    console.log(`[content-bundles] ${path.relative(root, target)} (${rows.length} rows)`);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  await main();
}
