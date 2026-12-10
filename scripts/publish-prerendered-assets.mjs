#!/usr/bin/env node
/**
 * Publishes the prerendered HTML of the routes approved for the static asset
 * layer.
 *
 * A prerendered page that only exists as an incremental-cache entry is served
 * by the Worker, so every request to it costs an invocation. Copying the same
 * HTML into .open-next/assets lets Cloudflare's asset layer answer the document
 * request before the Worker runs, and the address bar never changes: the asset
 * layer maps /quran to quran.html itself, with no redirect hop.
 *
 * Only the routes listed here are published. A route whose HTML is missing,
 * empty or not a document fails the build instead of shipping a 404 or a blank
 * page. Nothing is guessed: the source has to exist in the build that is being
 * deployed.
 */
import { existsSync, mkdirSync, copyFileSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";

const BUILD_DIR = process.argv[2] ?? ".open-next";

/** Routes approved for the asset layer, per locale. Anything else stays on the Worker. */
const ROUTES = ["", "quran", "adhkar", "dua", "hadith", "audio", "articles", "search", "kids"];
const LOCALES = ["", "en"];

/** Where Next writes prerendered documents inside an OpenNext build. */
const SOURCE_ROOTS = [
  join(BUILD_DIR, "server-functions", "default", ".next", "server", "app"),
  join(BUILD_DIR, ".next", "server", "app"),
  join(BUILD_DIR, "server-functions", "default", ".next", "server", "pages"),
];

const ASSETS_DIR = join(BUILD_DIR, "assets");

function candidates(route) {
  const relative = route === "" ? "" : route;
  const out = [];
  for (const root of SOURCE_ROOTS) {
    if (relative === "") {
      out.push(join(root, "index.html"));
    } else {
      out.push(join(root, `${relative}.html`));
      out.push(join(root, relative, "index.html"));
    }
  }
  return out;
}

function locate(route, locale) {
  const localeRoute = locale === "" ? route : route === "" ? locale : `${locale}/${route}`;
  for (const candidate of candidates(localeRoute)) {
    if (!existsSync(candidate)) continue;
    const size = statSync(candidate).size;
    const body = readFileSync(candidate, "utf8");
    if (size < 512) throw new Error(`${candidate} is only ${size} bytes; refusing to publish an empty document`);
    if (!body.includes("<html")) throw new Error(`${candidate} is not an html document; refusing to publish it`);
    return { source: candidate, body };
  }
  return null;
}

const published = [];
const missing = [];

for (const locale of LOCALES) {
  for (const route of ROUTES) {
    const localeRoute = locale === "" ? route : route === "" ? locale : `${locale}/${route}`;
    const found = locate(route, locale);
    if (!found) {
      missing.push(localeRoute === "" ? "/" : `/${localeRoute}`);
      continue;
    }
    const destination = join(ASSETS_DIR, `${localeRoute === "" ? "index" : localeRoute}.html`);
    mkdirSync(dirname(destination), { recursive: true });
    copyFileSync(found.source, destination);
    published.push({ route: localeRoute === "" ? "/" : `/${localeRoute}`, source: found.source, destination, bytes: found.body.length });
  }
}

for (const entry of published) {
  console.log(`published ${entry.route} from ${entry.source} (${entry.bytes} bytes) -> ${entry.destination}`);
}

if (missing.length > 0) {
  console.error(`no prerendered html found for: ${missing.join(", ")}`);
  process.exit(1);
}

console.log(`published ${published.length} prerendered documents into ${ASSETS_DIR}`);
