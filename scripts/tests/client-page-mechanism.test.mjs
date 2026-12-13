import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * A page that is a client component cannot name itself.
 *
 * `"use client"` at the top of a route file makes the whole route a client component, and a
 * client component cannot export generateMetadata. That is not a style question: the page
 * cannot declare a title, a canonical, openGraph or robots. For a static route the English
 * title map rescues the title, because it is keyed by path — which is why 17 of 19 looked
 * fine and nobody noticed. For a dynamic route nothing can rescue it, because a path key can
 * never cover `/kids/[slug]`. Those two were live defects: /en/kids/zikr-runner and
 * /en/reciters/<slug> served the generic site title.
 *
 * So:
 *  1. No page under a dynamic segment may be a client component. No baseline, no exemption:
 *     a dynamic route has no other way to name itself, so the rule is always right there.
 *  2. The static ones are listed in scripts/client-page-baseline.json, two-way, so the list
 *     can only shrink and a new client page cannot slip in quietly.
 *  3. Each entry says what kind it is, and that is checked rather than trusted: a "client"
 *     page must actually use a browser or React hook, and a "wrapper" page must not — those
 *     are the ones that only need the client because they render a client child, and they
 *     should become server pages.
 */
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const baseline = JSON.parse(readFileSync(join(root, "scripts/client-page-baseline.json"), "utf8"));

function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else if (entry === "page.tsx") out.push(full);
  }
  return out;
}

const CLIENT_DIRECTIVE = /^\s*['"]use client['"]/;
const CLIENT_API =
  /\b(useState|useEffect|useRef|useReducer|useLayoutEffect|useMemo|useCallback|useLanguage|navigator\.|window\.|document\.|localStorage|sessionStorage|matchMedia|Notification|deviceorientation)\b/;

const pages = walk(join(root, "src/app")).sort();
const clientPages = [];
for (const file of pages) {
  const source = readFileSync(file, "utf8");
  const head = source.split("\n").slice(0, 3).join("\n");
  if (!CLIENT_DIRECTIVE.test(head)) continue;
  clientPages.push({
    route: "/" + relative(join(root, "src/app"), file).split(sep).join("/").replace(/\/?page\.tsx$/, ""),
    file: relative(root, file).split(sep).join("/"),
    usesClientApi: CLIENT_API.test(source.replace(/^\s*['"]use client['"];?/, "")),
  });
}

// 1. A dynamic route may not be a client component.
const dynamicOffenders = clientPages.filter((page) => page.route.includes("[")).map((page) => page.file);
assert.deepEqual(
  dynamicOffenders,
  [],
  "a page under a dynamic segment is a client component, so it can never declare its own title:\n  " +
    dynamicOffenders.join("\n  ") +
    "\n  split the route into a server page plus the client component it renders",
);

// 2. Every static client page is acknowledged, and the list only shrinks.
const known = new Map((baseline.pages ?? []).map((entry) => [entry.file, entry]));
const added = clientPages.filter((page) => !known.has(page.file)).map((page) => page.file);
assert.deepEqual(
  added,
  [],
  "these pages are client components and are not in scripts/client-page-baseline.json:\n  " +
    added.join("\n  ") +
    "\n  a page that is a client component cannot declare metadata; move the interactive part into a child component, " +
    "or acknowledge it in the baseline with what it needs the browser for",
);

const present = new Set(clientPages.map((page) => page.file));
const stale = [...known.keys()].filter((file) => !present.has(file));
assert.deepEqual(
  stale,
  [],
  "these pages are in scripts/client-page-baseline.json but are no longer client components:\n  " +
    stale.join("\n  ") +
    "\n  remove them, so the list keeps shrinking",
);

// 3. The stated kind is checked, not trusted.
const wrongKind = [];
for (const page of clientPages) {
  const entry = known.get(page.file);
  if (!entry) continue;
  if (typeof entry.why !== "string" || entry.why.trim().length < 40) {
    wrongKind.push(page.file + " — the note does not say what it needs the browser for");
    continue;
  }
  if (entry.kind === "client" && !page.usesClientApi) {
    wrongKind.push(page.file + " — listed as a client page but uses no browser or React hook, so it can be a server page");
  }
  if (entry.kind === "wrapper" && page.usesClientApi) {
    wrongKind.push(page.file + " — listed as a wrapper but uses a client API, so it needs to be reclassified");
  }
  if (entry.kind !== "client" && entry.kind !== "wrapper") {
    wrongKind.push(page.file + " — kind must be \"client\" or \"wrapper\"");
  }
}
assert.deepEqual(wrongKind, [], "the client-page baseline no longer matches the files:\n  " + wrongKind.join("\n  "));

const wrappers = clientPages.filter((page) => known.get(page.file)?.kind === "wrapper").length;
console.log(
  "client-page-mechanism: ok (" +
    clientPages.length +
    " client pages acknowledged, none dynamic, " +
    wrappers +
    " of them wrapper-only and waiting to become server pages)",
);
