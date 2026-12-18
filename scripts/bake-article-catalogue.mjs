#!/usr/bin/env node
/**
 * Bake the article catalogue - shelf and published state, both from the database - into the build.
 *
 * The database is the only place either of those is ever set: the admin writes `articles.category_id`
 * and `articles.published`. The catalogue in content/articles carries a `category_id` and a
 * `published` flag from whenever it was exported, so it drifts the moment a row changes, and the
 * public page then counts, shelves and publishes a taxonomy nobody edits.
 *
 * This writes content/article-catalogue.json: slug to {shelf, published}, taken from the rows. The
 * app applies the shelf from it always, and applies the published flag only when the artefact says
 * the database decides that (`publishedState: "database"`). With `publishedState: "file"` the row's
 * published state is still measured, recorded and compared - it just does not take effect, so the
 * flip is one explicit value rather than a side effect of deploying.
 *
 * The comparison is this step, not a check run afterwards: the catalogue's count and per-shelf
 * distribution are compared against the database's own counts, asked for separately, and the build
 * fails when they differ. Two reads, so a generator that drops a page or a null shelf cannot pass.
 *
 * `--report` writes content/article-catalogue.report.json and leaves the committed catalogue alone,
 * so the diff a build would make can be read before it is made.
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { HIDDEN_BASELINE, hiddenRowsVerdict, readHiddenBaseline } from "./lib/article-catalogue-hidden.mjs";
import path from "node:path";
import { compareCatalogueToDatabase } from "./lib/article-catalogue-compare.mjs";

const ARTICLES_DIR = "content/articles";
const OUT = "content/article-catalogue.json";
const REPORT_OUT = "content/article-catalogue.report.json";
const ROWS_BUNDLE = "public/content-bundles/article-rows.json";
const CATEGORIES_SNAPSHOT = "public/offline-content/v1/article_categories.json";
const MAX_COMMITTED_AGE_DAYS = 30;
const PAGE_SIZE = 1000;
const ATTEMPTS = 3;
const RETRY_DELAY_MS = 5000;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const report = process.argv.includes("--report");
const strict = process.env.ARTICLE_CATALOGUE_STRICT === "1";
/**
 * Who is allowed to read the database for this catalogue.
 *
 * "committed" (the default) serves content/article-catalogue.json and never opens a connection: a
 * pull request, a static-pages build and a deploy all take this path, so none of them spends the
 * database's disk IO on a build. "live" is the refresh, and it is the only thing that reads the
 * rows; it runs on its own schedule and opens a pull request with what it found.
 *
 * On 18 December the project ran out of its free-tier disk IO burst budget and stopped answering
 * authenticated reads. The gate was reading roughly 1,200 PostgREST pages per build, twice per run,
 * about 370 runs a day - the gate had spent the allowance it then died of. This switch is the fix:
 * the volume leaves CI, and the age rule below is what stops a catalogue nobody refreshed.
 */
const source = process.env.ARTICLE_CATALOGUE_SOURCE === "live" ? "live" : "committed";
const publishedState = process.env.ARTICLE_CATALOGUE_PUBLISHED_STATE === "database" ? "database" : "file";
const URL_BASE = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL;

/**
 * Articles the row publishes that must not go live when the row starts deciding.
 *
 * The catalogue still records what the row says - the count assertion below depends on that - and
 * the hold is a separate list the app consults, so a hold never makes the build's comparison lie
 * about the database. Each entry carries the reason it exists, and the reason is written into the
 * artefact, so a hold is visible in the build rather than remembered in someone's head. An entry is
 * removed when its reason is gone.
 */
const PUBLISH_HOLDS = [
  {
    slug: "zikr-article-deep-10",
    reason:
      "near-duplicate: 81% of its body overlaps the live zikr-auto-522303436f1b37ff2cc740af; held for a merge or a rewrite, not deleted",
  },
  {
    slug: "zikr-auto-79762481ef21f258dd46a197",
    reason:
      "near-duplicate across batches: 40% of its body overlaps dhikr-work-and-responsibility; held for a merge rather than deleted",
  },
];
const heldSlugs = new Set(PUBLISH_HOLDS.map((hold) => hold.slug));

/** Rows whose own metadata holds them; filled by the export step below. */
const heldByRowMetadata = [];

const KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY;

const isTrue = (value) => String(value ?? "").toLowerCase() === "true";

function fileRows() {
  const rows = [];
  for (const name of readdirSync(ARTICLES_DIR).filter((name) => name.endsWith(".json")).sort()) {
    rows.push(JSON.parse(readFileSync(path.join(ARTICLES_DIR, name), "utf8")));
  }
  return rows;
}

/**
 * A build with no database configuration keeps the committed catalogue. That is a build serving a
 * taxonomy of some age, so it says which one, out loud, every time - and a release build refuses it
 * when it is older than the limit, because a month-old taxonomy is the thing this step exists to
 * stop.
 */
function keepCommittedCatalogue(reason = "NO DATABASE CONFIGURATION") {
  if (!existsSync(OUT)) {
    console.error(`[article-catalogue] ${reason.toLowerCase()} and no ${OUT}; there is nothing to build a catalogue from.`);
    process.exit(1);
  }
  let committed;
  try {
    committed = JSON.parse(readFileSync(OUT, "utf8"));
  } catch (error) {
    console.error(`[article-catalogue] ${OUT} is not readable JSON (${error.message}); refusing to build on it.`);
    process.exit(1);
  }
  const generatedAt = typeof committed.generatedAt === "string" ? committed.generatedAt : null;
  const generatedMs = generatedAt ? Date.parse(generatedAt) : NaN;
  const ageDays = Number.isFinite(generatedMs) ? Math.floor((Date.now() - generatedMs) / 86400000) : null;
  const articles = Object.keys(committed.articles ?? {}).length;
  const published = Object.values(committed.articles ?? {}).filter((entry) => entry?.published === true).length;

  console.error(
    `[article-catalogue] ${reason}: this build serves the committed catalogue, ` +
      `${generatedAt ?? "with no generation date"}, ${ageDays === null ? "age unknown" : `${ageDays} days old`}, ` +
      `${articles} articles (${published} published), shelf state "${committed.publishedState ?? "unknown"}". ` +
      `The database's shelves and published state are not in this build.`,
  );

  if (ageDays === null) {
    console.error("[article-catalogue] the committed catalogue has no readable generation date, so its age cannot be stated; refusing to present it as current.");
    process.exit(1);
  }

  // The catalogue records how many published articles exist only in the database, and those are served
  // from the rows bundle rather than from a repository file. If that bundle is absent or short, the
  // build serves fewer articles than the catalogue says exist and NOTHING ELSE NOTICES: on 2026-12-18
  // it would have been 24 articles, with the build green and the pages simply gone.
  //
  // So the count the catalogue already keeps is the assertion. A release build refuses; a pull request
  // warns, because the bundle is written by the refresh and a pull request must not be blocked by a
  // file the refresh has not written yet.
  // Not every published row without a file is exportable: some are held by their own metadata
  // (review state, provenance) and are deliberately not served. So the number to account for is the
  // rows without a file MINUS the ones the catalogue records as held - on 2026-12-18 that was 24
  // without a file and 11 held, so 13 exported. Comparing against 24 would refuse a correct bundle.
  const heldByMetadata = Array.isArray(committed.heldByRowMetadata) ? committed.heldByRowMetadata.length : 0;
  const expectedRows = Math.max(0, Number(committed.files?.databasePublishedWithoutFile ?? 0) - heldByMetadata);
  if (expectedRows > 0) {
    let actualRows = 0;
    let detail = `${ROWS_BUNDLE} is absent`;
    if (existsSync(ROWS_BUNDLE)) {
      try {
        const bundle = JSON.parse(readFileSync(ROWS_BUNDLE, "utf8"));
        actualRows = Array.isArray(bundle.articles) ? bundle.articles.length : 0;
        detail = `${ROWS_BUNDLE} carries ${actualRows}`;
      } catch (error) {
        detail = `${ROWS_BUNDLE} is not readable JSON (${error.message})`;
        actualRows = -1;
      }
    }
    if (actualRows !== expectedRows) {
      const message =
        `the committed catalogue records ${expectedRows} published article(s) with no repository file, ` +
        `and ${detail} - this build would serve ${actualRows < 0 ? "none of them" : `${actualRows} of ${expectedRows}`}.`;
      if (strict) {
        console.error(`[article-catalogue] ${message} A release build does not ship a catalogue it cannot account for.`);
        process.exit(1);
      }
      console.error(`[article-catalogue] WARNING: ${message} A release build stops here; the daily refresh writes this bundle.`);
    } else {
      console.error(`[article-catalogue] the rows bundle accounts for all ${expectedRows} published article(s) with no repository file.`);
    }
  }
  if (ageDays > MAX_COMMITTED_AGE_DAYS) {
    const message = `the committed catalogue is ${ageDays} days old (limit ${MAX_COMMITTED_AGE_DAYS}); it needs regenerating against the database`;
    if (strict) {
      console.error(`[article-catalogue] ${message}. This is a release build, so it stops here.`);
      process.exit(1);
    }
    console.error(`[article-catalogue] WARNING: ${message}. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to bake the rows instead.`);
  }
}

const headers = { apikey: KEY, Authorization: `Bearer ${KEY}` };

/**
 * A build must not be stopped by a blip, and must not be fooled by one either. Three attempts over
 * about thirty seconds ride out a busy database; a real outage fails the build, loudly, naming the
 * read that failed and the last thing it said.
 */
async function request(query, prefer) {
  let lastError;
  let refused = false;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    try {
      const response = await fetch(`${URL_BASE}${query}`, {
        headers: prefer ? { ...headers, Prefer: prefer } : headers,
        signal: AbortSignal.timeout(20000),
      });
      if (response.ok) return response;
      lastError = new Error(`HTTP ${response.status} ${response.statusText}`);
      if (response.status >= 400 && response.status < 500 && response.status !== 408 && response.status !== 429) {
        refused = true;
        break;
      }
    } catch (error) {
      lastError = error;
    }
    if (attempt < ATTEMPTS) await wait(RETRY_DELAY_MS);
  }
  console.error(`[article-catalogue] could not read ${query} after ${ATTEMPTS} attempts: ${lastError?.message ?? lastError}`);
  // A request the database refused is a defect in the query or the key and stops the build. A
  // database that did not answer is not: on 2026-12-18 the project's keyed path returned zero bytes
  // for over an hour and this step failed every build that tried to run, which meant the site could
  // not deploy while the database was unwell. A build that serves the committed catalogue is worse
  // than a fresh bake and better than no build; the age check below still decides whether that
  // committed catalogue is too old to serve.
  if (!refused) {
    if (source === "live") {
      // The refresh is the only reader, so it has nothing to fall back to: a refresh that served
      // the committed catalogue would report success while the snapshot it was supposed to update
      // stayed exactly as old as it was. It fails, loudly, and the age rule keeps counting.
      console.error("[article-catalogue] REFRESH FAILED: the database did not answer, and a refresh has nothing to fall back to. The committed catalogue is unchanged.");
      process.exit(1);
    }
    keepCommittedCatalogue("THE DATABASE DID NOT ANSWER");
    process.exit(0);
  }
  process.exit(1);
}

const getJson = async (query) => (await request(query)).json();

async function pages(query) {
  const rows = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const page = await getJson(`${query}&limit=${PAGE_SIZE}&offset=${offset}`);
    rows.push(...page);
    if (page.length < PAGE_SIZE) break;
  }
  return rows;
}

/**
 * The database's own count for a filter, from PostgREST's exact count - never from the rows this
 * script fetched. A count that could not be measured is not zero: it stops the build.
 */
async function databaseCount(filter) {
  const response = await request(`/rest/v1/articles?select=slug&limit=1&${filter}`, "count=exact");
  const range = response.headers.get("content-range") ?? "";
  const total = range.includes("/") ? range.slice(range.lastIndexOf("/") + 1) : "";
  if (!/^\d+$/.test(total)) {
    console.error(`[article-catalogue] the database answered "${filter}" without a count (content-range: ${range || "none"}); a count that was not measured is not zero.`);
    process.exit(1);
  }
  return Number(total);
}

if (!URL_BASE || !KEY || source === "committed") {
  keepCommittedCatalogue(
    source === "committed" && URL_BASE && KEY
      ? "BUILD READS THE COMMITTED CATALOGUE"
      : "NO DATABASE CONFIGURATION",
  );
  // The committed catalogue records the same disagreement, so a build that serves it checks it
  // too: regenerating the catalogue without updating the baseline fails here, not in a deploy.
  let committedHidden = [];
  try {
    committedHidden = JSON.parse(readFileSync(OUT, "utf8")).wouldPublish ?? [];
  } catch {
    committedHidden = [];
  }
  enforceHiddenBaseline(committedHidden);
  process.exit(0);
}

/**
 * The shelf mapping is a five-row list that changes when someone edits a category. It does not need
 * the network to build a page, so the build reads the committed export of it - the same file the
 * offline bundle ships - and refreshes from the database only when asked, with the snapshot as the
 * answer if that refresh fails.
 */
function snapshotCategories() {
  if (!existsSync(CATEGORIES_SNAPSHOT)) {
    console.error(`[article-catalogue] ${CATEGORIES_SNAPSHOT} is missing; without the shelf mapping no article can be shelved, so the build stops here.`);
    process.exit(1);
  }
  let rows;
  try {
    rows = JSON.parse(readFileSync(CATEGORIES_SNAPSHOT, "utf8"));
  } catch (error) {
    console.error(`[article-catalogue] ${CATEGORIES_SNAPSHOT} is not readable JSON (${error.message}); refusing to shelve on it.`);
    process.exit(1);
  }
  if (!Array.isArray(rows) || rows.length === 0) {
    console.error(`[article-catalogue] ${CATEGORIES_SNAPSHOT} holds no categories; refusing to bake a catalogue with no shelves.`);
    process.exit(1);
  }
  return rows.map((row) => ({ id: row.id, slug: row.slug }));
}

async function categoriesForThisBuild() {
  const snapshot = snapshotCategories();
  // A refresh reads everything live. The snapshot is a build's answer, not a refresh's: on
  // 2026-12-18 it held 5 categories while the database had 9, so the per-shelf counts below covered
  // five shelves and reported 0 for the four the snapshot did not know - 41 published articles that
  // looked unshelved and stopped the refresh with a mismatch that was the snapshot's, not the data's.
  if (source === "live") {
    try {
      const live = await getJson("/rest/v1/article_categories?select=id,slug&order=slug.asc");
      console.error(`[article-catalogue] shelf mapping: ${live.length} categories read live (a refresh reads live)`);
      return live;
    } catch (error) {
      console.error(`[article-catalogue] REFRESH FAILED: the live category read failed (${error?.message ?? error}); a refresh has no snapshot to fall back to.`);
      process.exit(1);
    }
  }
  if (process.env.ARTICLE_CATEGORIES_LIVE !== "1") {
    console.error(`[article-catalogue] shelf mapping: ${snapshot.length} categories from ${CATEGORIES_SNAPSHOT}`);
    return snapshot;
  }
  try {
    const live = await getJson("/rest/v1/article_categories?select=id,slug&order=slug.asc");
    console.error(`[article-catalogue] shelf mapping: ${live.length} categories read live`);
    return live;
  } catch (error) {
    console.error(`[article-catalogue] WARNING: the live category read failed (${error?.message ?? error}); using the committed snapshot of ${snapshot.length} categories.`);
    return snapshot;
  }
}

const categories = await categoriesForThisBuild();
const shelfByCategoryId = new Map(categories.map((row) => [String(row.id), String(row.slug)]));

const shelfOf = (row) => {
  if (row.category_id == null) return null;
  return shelfByCategoryId.get(String(row.category_id)) ?? undefined;
};

const publishedRows = await pages("/rest/v1/articles?select=slug,category_id&published=eq.true&order=slug.asc");
const unpublishedRows = await pages("/rest/v1/articles?select=slug,category_id&published=eq.false&order=slug.asc");
if (publishedRows.length === 0) {
  console.error("[article-catalogue] the database returned no published articles; refusing to bake an empty catalogue over a live one.");
  process.exit(1);
}

const articles = {};
const unknownShelf = [];
const rowCategory = new Map();
for (const row of publishedRows) {
  const slug = String(row.slug ?? "");
  if (!slug) {
    console.error("[article-catalogue] a published article has no slug.");
    process.exit(1);
  }
  const shelf = shelfOf(row);
  rowCategory.set(slug, row.category_id);
  if (shelf === undefined) unknownShelf.push(slug);
  articles[slug] = { shelf: shelf ?? null, published: true };
}
for (const row of unpublishedRows) {
  const slug = String(row.slug ?? "");
  if (!slug || articles[slug]) continue;
  const shelf = shelfOf(row);
  rowCategory.set(slug, row.category_id);
  articles[slug] = { shelf: shelf ?? null, published: false };
}
if (unknownShelf.length > 0) {
  // A shelf the snapshot does not know is either a category added since the snapshot was taken, or a
  // row pointing at a category that does not exist. Ask the database once before deciding which: the
  // first is a snapshot that needs refreshing, the second is a defect, and only one of them should
  // stop a build.
  let resolvedLive = false;
  try {
    const live = await getJson("/rest/v1/article_categories?select=id,slug&order=slug.asc");
    const liveShelf = new Map(live.map((row) => [String(row.id), String(row.slug)]));
    for (const slug of [...unknownShelf]) {
      const shelf = liveShelf.get(String(rowCategory.get(slug)));
      if (shelf === undefined) continue;
      articles[slug] = { ...articles[slug], shelf };
      unknownShelf.splice(unknownShelf.indexOf(slug), 1);
      resolvedLive = true;
    }
    if (resolvedLive) {
      console.error(`[article-catalogue] the snapshot did not know ${unknownShelf.length + 1} shelf(s) the database does; read live and used. Regenerate ${CATEGORIES_SNAPSHOT} when convenient.`);
    }
  } catch (error) {
    console.error(`[article-catalogue] the shelf check could not reach the database (${error?.message ?? error}); deciding on the snapshot alone.`);
  }
}
if (unknownShelf.length > 0) {
  console.error(
    `[article-catalogue] published articles point at a category that does not exist: ${unknownShelf.slice(0, 5).join(", ")}` +
      `${unknownShelf.length > 5 ? ` and ${unknownShelf.length - 5} more` : ""}.`,
  );
  process.exit(1);
}

const catalogue = { published: 0, byShelf: {}, unshelved: 0 };
for (const entry of Object.values(articles)) {
  if (!entry.published) continue;
  catalogue.published += 1;
  if (entry.shelf) catalogue.byShelf[entry.shelf] = (catalogue.byShelf[entry.shelf] ?? 0) + 1;
  else catalogue.unshelved += 1;
}

const database = { published: await databaseCount("published=eq.true"), byShelf: {}, unshelved: 0 };
for (const category of categories) {
  database.byShelf[String(category.slug)] = await databaseCount(
    `published=eq.true&category_id=eq.${encodeURIComponent(String(category.id))}`,
  );
}
database.unshelved = await databaseCount("published=eq.true&category_id=is.null");

const problems = compareCatalogueToDatabase(database, catalogue);
if (problems.length > 0) {
  for (const problem of problems) console.error(`[article-catalogue] MISMATCH: ${problem}`);
  console.error("[article-catalogue] the catalogue this build generated does not match the database's own counts; the build stops here rather than shipping it.");
  process.exit(1);
}

const files = fileRows();
const filePublished = new Set(files.filter((row) => isTrue(row.published)).map((row) => String(row.slug)));
const fileUnpublished = new Set(files.filter((row) => !isTrue(row.published)).map((row) => String(row.slug)));
const databaseSlugs = Object.keys(articles).filter((slug) => articles[slug].published);
const heldByFile = databaseSlugs.filter((slug) => fileUnpublished.has(slug)).sort();
const withoutFile = databaseSlugs.filter((slug) => !filePublished.has(slug) && !fileUnpublished.has(slug)).sort();
const unpublishedInDatabase = [...filePublished].filter((slug) => articles[slug] && !articles[slug].published).sort();
const notInDatabase = [...filePublished].filter((slug) => !articles[slug]).sort();

const artefact = {
  generatedAt: new Date().toISOString(),
  source: "public.articles + public.article_categories",
  publishedState,
  database,
  catalogue,
  files: {
    published: filePublished.size,
    unpublished: fileUnpublished.size,
    databasePublishedHeldByFile: heldByFile.length,
    databasePublishedWithoutFile: withoutFile.length,
    filePublishedUnpublishedInDatabase: unpublishedInDatabase.length,
    filePublishedNotInDatabase: notInDatabase.length,
  },
  holds: PUBLISH_HOLDS,
  heldByRowMetadata,
  wouldPublish: heldByFile.filter((slug) => !heldSlugs.has(slug)),
  heldOutOfTheFlip: heldByFile.filter((slug) => heldSlugs.has(slug)),
  wouldUnpublish: unpublishedInDatabase,
  unreachable: { count: withoutFile.length, slugs: withoutFile },
  notInDatabase,
  articles,
};

/**
 * The bodies of published rows the repository has no file for.
 *
 * The page renders from files, so a published row with no file is invisible however complete it is.
 * This exports those rows into the bundle the page already reads, with the row's identity on every
 * article (`origin: "database"`) and on the bundle itself, so a generated file is obviously
 * generated and nobody hand-edits one. The repository's own files stay the seed: they are not
 * replaced here, and the reader merges the rows over them by slug.
 */
const ROW_COLUMNS =
  "slug,id,title_ar,title_en,summary_ar,summary_en,content_ar,content_en,author,category_id,tags,featured_image_url,metadata,created_at";
/**
 * A row's own metadata can hold it, and a hold in the row outranks `published`: on 3 December an
 * automation held eleven articles below the editorial depth bar and set review_status to
 * pending_editorial_review, and the rows were never published again - so exporting them on the
 * strength of `published` alone would publish articles the site had explicitly held. The check is
 * deliberately tolerant of the stored shape, because the metadata is written as a Python-style
 * dict in places and is not JSON.
 */
const rowIsHeld = (row) => {
  const text = typeof row.metadata === "string" ? row.metadata : JSON.stringify(row.metadata ?? {});
  const hold = /['"]hold['"]\s*:/.test(text);
  const pendingReview = /['"]review_status['"]\s*:\s*['"]pending/.test(text);
  return { held: hold || pendingReview, reason: hold ? "the row's metadata carries a hold" : pendingReview ? "review_status is pending_editorial_review" : null };
};

let exportedRows = [];
if (withoutFile.length > 0) {
  const list = withoutFile.map((slug) => `"${slug}"`).join(",");
  const rows = await pages(`/rest/v1/articles?select=${ROW_COLUMNS}&published=eq.true&slug=in.(${list})&order=slug.asc`);
  for (const row of rows) {
    const hold = rowIsHeld(row);
    if (hold.held) heldByRowMetadata.push({ slug: String(row.slug), reason: hold.reason });
  }
  const publishable = rows.filter((row) => !rowIsHeld(row).held);
  exportedRows = publishable.map((row) => ({
    origin: "database",
    id: String(row.id),
    slug: String(row.slug),
    title_ar: row.title_ar ?? "",
    title_en: row.title_en ?? null,
    summary_ar: row.summary_ar ?? null,
    summary_en: row.summary_en ?? null,
    content_ar: row.content_ar ?? null,
    content_en: row.content_en ?? null,
    author: row.author ?? null,
    // The shelf slug, not the category's uuid: the catalogue carries the shelf anyway, and a bundle
    // that reads like the files is easier to trust.
    category_id: shelfOf(row) ?? null,
    tags: row.tags ?? null,
    featured_image_url: row.featured_image_url ?? null,
    metadata: row.metadata ?? null,
    // No translation_status here any more. Whether the English body exists is derived from the
    // body itself by hasRealEditorialBody in src/lib/content-quality.ts, so this script cannot be
    // the place where a second threshold disagrees with the first: the 400 that used to live on
    // this line IS that predicate's floor now.
    published: true,
    created_at: row.created_at ?? null,
  }));
  if (exportedRows.length !== publishable.length) {
    console.error(
      `[article-catalogue] exported ${exportedRows.length} row bodies for ${publishable.length} publishable articles with no file; a row the build cannot render is not something to discover on the page.`,
    );
    process.exit(1);
  }
}

const target = report ? REPORT_OUT : OUT;
writeFileSync(target, `${JSON.stringify(artefact, null, 2)}\n`);

if (!report) {
  writeFileSync(
    ROWS_BUNDLE,
    `${JSON.stringify(
      {
        generatedAt: artefact.generatedAt,
        source: "public.articles - published rows the repository has no file for",
        origin: "database",
        count: exportedRows.length,
        articles: exportedRows,
      },
      null,
      2,
    )}\n`,
  );
}

const summary = (counts) => JSON.stringify(counts);
console.log(`[article-catalogue] database: ${database.published} published ${summary(database.byShelf)}, unshelved ${database.unshelved}`);
console.log(`[article-catalogue] catalogue: ${catalogue.published} published ${summary(catalogue.byShelf)}, unshelved ${catalogue.unshelved} - equal to the database`);
console.log(
  `[article-catalogue] the build can render ${filePublished.size} published articles from ${ARTICLES_DIR}; ` +
    `${heldByFile.length} are held unpublished by their file while the row publishes them, ` +
    `${withoutFile.length} have no file at all, ${unpublishedInDatabase.length} are published in a file the rows do not publish, ` +
    `and ${notInDatabase.length} published files are not rows`,
);
if (publishedState === "database") {
  console.log(
    `[article-catalogue] publishedState "database": the row decides, so this build publishes ${heldByFile.length - heldSlugs.size} ` +
      `(${heldSlugs.size} held out) and unpublishes ${unpublishedInDatabase.length} against the files`,
  );
} else {
  console.log(
    `[article-catalogue] publishedState "file": the shelf comes from the rows, the published flag still comes from the files. ` +
      `The ${heldByFile.length} articles above would go live if the database decided, and are recorded in wouldPublish`,
  );
}
if (notInDatabase.length > 0) {
  console.warn(
    `[article-catalogue] WARNING: ${notInDatabase.length} repository article(s) are published in a file the rows do not publish; they are served from the repository and named here: ${notInDatabase.slice(0, 10).join(", ")}${notInDatabase.length > 10 ? " and more" : ""}`,
  );
}
console.log(
  `[article-catalogue] ${exportedRows.length} published rows with no file ${report ? "would be exported" : "exported"} with their bodies into ${ROWS_BUNDLE}` +
    `${heldByRowMetadata.length > 0 ? `; ${heldByRowMetadata.length} held by their own metadata and not exported: ${heldByRowMetadata.map((h) => h.slug).join(", ")}` : ""}`,
);
console.log(`[article-catalogue] wrote ${target}${report ? " (report mode: the committed catalogue and the rows bundle are unchanged)" : ""}`);


// The hidden-row check, run last so the catalogue and the rows bundle are written first: the
// artifacts are the evidence for the failure.
if (!report) {
  enforceHiddenBaseline(artefact.wouldPublish ?? []);
}

function enforceHiddenBaseline(hidden) {
  const baseline = readHiddenBaseline();
  if (baseline === null) {
    console.error(
      `[article-catalogue] ${HIDDEN_BASELINE} is missing or unreadable; a hidden-row check with no baseline cannot tell a new disagreement from a known one.`,
    );
    process.exit(1);
  }
  const verdict = hiddenRowsVerdict({ hidden, baseline });
  if (hidden.length > 0) {
    console.log(
      `[article-catalogue] ${hidden.length} published row${hidden.length === 1 ? "" : "s"} the file catalogue hides: ${hidden.join(", ")}`,
    );
  }
  if (verdict.newOnes.length > 0) {
    console.error(
      `::error::${verdict.newOnes.length} published row${verdict.newOnes.length === 1 ? "" : "s"} the file catalogue hides and ${HIDDEN_BASELINE} does not know about: ${verdict.newOnes.join(", ")}. The publisher will write ${verdict.newOnes.length === 1 ? "this row" : "these rows"} and no listing will show ${verdict.newOnes.length === 1 ? "it" : "them"}. Publish the file, unpublish the row, or add it to the baseline with a reason.`,
    );
  }
  if (verdict.healed.length > 0) {
    console.error(
      `::error::${verdict.healed.length} slug${verdict.healed.length === 1 ? "" : "s"} in ${HIDDEN_BASELINE} no longer hidden: ${verdict.healed.join(", ")}. The baseline may only shrink, so remove ${verdict.healed.length === 1 ? "it" : "them"} in the change that fixed ${verdict.healed.length === 1 ? "it" : "them"}.`,
    );
  }
  if (!verdict.ok) {
    process.exit(1);
  }
}
