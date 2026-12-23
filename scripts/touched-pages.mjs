#!/usr/bin/env node
/**
 * Which pages a pull request is allowed to regress.
 *
 * The contrast check is required, but the site already carries hundreds of failures, so a
 * whole-site requirement would block every pull request until the last one is fixed. The
 * requirement is therefore scoped to the pages the diff touches, in both languages: an
 * Arabic page change also changes its English mirror, and that mirror is exactly how the
 * 2026-12-11 regressions spread.
 *
 * Rules:
 *   src/app/(ar)/<seg>/...   -> /<seg> and /en/<seg>
 *   src/app/(en)/<seg>/...   -> /en/<seg> and /<seg>
 *   shared code or styling    -> every page in the sweep set, in both languages
 *   nothing routable changed  -> no pages (the required check has nothing to assert)
 *
 * Usage: node scripts/touched-pages.mjs --base origin/main [--named-only]
 *
 * --named-only keeps only the routes the diff names, dropping the full set a shared change would
 * otherwise add. The deploy uses it: the full set belongs to the scheduled sweep.
 */
import { execFileSync } from "node:child_process";

function arg(name, fallback) {
  const i = process.argv.indexOf("--" + name);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const BASE = arg("base", process.env.GITHUB_BASE_REF ? `origin/${process.env.GITHUB_BASE_REF}` : "origin/main");

// Pages the sweep measures when the change is shared code rather than one page.
const FULL_SET = ["/en", "/en/kids", "/en/sections", "/en/hadith", "/en/videos", "/en/quran", "/en/prophets", "/en/ramadan"];

const SHARED = [
  "src/components/",
  "src/lib/",
  "src/features/",
  "src/app/globals.css",
  "tailwind.config",
  "postcss.config",
  "src/app/(ar)/layout.tsx",
  "src/app/(en)/layout.tsx",
  "src/app/(ar)/page.tsx",
];

// Routes the sweep cannot measure without a signed-in user.
const PRIVATE = ["admin", "api", "auth", "profile", "favorites", "settings", "account", "dashboard"];

// Drop the full set a shared-code change would add, keeping only the routes the diff names.
const NAMED_ONLY = process.argv.includes("--named-only");

let files = [];
try {
  files = execFileSync("git", ["diff", "--name-only", `${BASE}...HEAD`], { encoding: "utf8" })
    .split("\n")
    .map((f) => f.trim())
    .filter(Boolean);
} catch (error) {
  console.error(`[touched-pages] could not diff against ${BASE}: ${error.message}`);
  process.exit(2);
}

const mirror = (route) => (route.startsWith("/en") ? route.replace(/^\/en/, "") || "/" : `/en${route === "/" ? "" : route}`);

const pages = new Set();
let fullSite = false;

for (const file of files) {
  if (SHARED.some((prefix) => file.startsWith(prefix))) {
    fullSite = true;
    continue;
  }
  const match = file.match(/^src\/app\/\((ar|en)\)\/(.+)$/);
  if (!match) continue;
  const [, locale, rest] = match;
  const segments = rest.split("/").filter((s) => !s.startsWith("(") && !s.endsWith(".tsx") && !s.endsWith(".ts") && !s.endsWith(".css"));
  if (segments.length === 0) continue;
  // A dynamic segment is not a page the sweep can open; the parent route is.
  const routeSegments = [];
  for (const segment of segments) {
    if (segment.startsWith("[")) break;
    routeSegments.push(segment);
  }
  if (routeSegments.length === 0) continue;
  const first = routeSegments[0];
  if (PRIVATE.includes(first)) continue;
  const route = "/" + routeSegments.join("/");
  pages.add(locale === "ar" ? route : `/en${route}`);
  pages.add(mirror(locale === "ar" ? route : `/en${route}`));
}

if (fullSite) {
  if (NAMED_ONLY) {
    // The deploy sweeps only the routes its diff names, and a shared-code change names none. The
    // full set is the scheduled sweep's job: deployed-contrast-schedule.yml measures production
    // every six hours and republishes the reference only after a clean gate.
    console.error(
      "[touched-pages] shared code or styling changed; --named-only keeps only the routes the diff names, so the full set is not in scope here.",
    );
  } else {
    for (const page of FULL_SET) {
      pages.add(page);
      pages.add(mirror(page));
    }
  }
}

const list = [...pages].sort();
const sharedNote = fullSite
  ? NAMED_ONLY
    ? "Shared code or styling changed. `--named-only` keeps only the routes the diff names, so the full set is the scheduled sweep's job.\n"
    : "Shared code or styling changed, so the whole sweep set is in scope.\n"
  : "";
const summary = process.env.GITHUB_STEP_SUMMARY;
if (summary) {
  const body = list.length
    ? `### contrast scope: ${list.length} page(s) from the diff\n\n${list.map((p) => `- ${p}`).join("\n")}\n\n${sharedNote}`
    : "### contrast scope: no routable page changed in this diff\n";
  try {
    (await import("node:fs")).appendFileSync(summary, body);
  } catch {
    // The summary is a convenience; stdout is the contract.
  }
}

console.log(list.join(","));
