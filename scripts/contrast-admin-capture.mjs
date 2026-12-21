#!/usr/bin/env node
// A stylesheet older than the source it styles turns every capture into a report on the previous
// layout, which is worse than no capture: it converts "not verified" into "verified". The branch
// render has a guard for this and it fired for real once, after three fixes rendered identically
// because a utility class the source had gained was not in the built CSS at all.
/**
 * Turn signed-in admin captures into the contrast baseline.
 *
 * Why this exists: every admin route answers the login page to an anonymous visitor, so the
 * sweep in contrast-sweep.mjs cannot reach one of them. The captures therefore come from a
 * signed-in browser the agent drives, and this script is the one place that decides what they
 * mean: it measures each box with the shared contrast-pixels.mjs arithmetic, refuses to record
 * anything below the floor, and refuses the whole run when the page it was given is not the app.
 *
 * Usage:
 *   node scripts/contrast-admin-capture.mjs --captures captures.jsonl \
 *     --baseline scripts/contrast-admin-baseline.json --json-out scripts/contrast-admin-captures.json
 *
 * captures.jsonl, one JSON object per line:
 *   { "route": "/admin/health", "width": 1280, "innerWidth": 1280, "image": "/downloads/x.png",
 *     "status": 200, "pageTitle": "...", "pageText": "first few hundred characters of the page",
 *     "boxes": [{ "label": "...", "text": "...", "x": 0, "y": 0, "w": 0, "h": 0 }],
 *     "scrollWidth": 390 }
 *
 * scrollWidth is the page's own layout width. When it is wider than the viewport the page
 * scrolls sideways on that screen, which is the "clipped right edge" defect a screenshot shows
 * as content cut off at the edge: it is refused rather than recorded, because a screen that
 * does not fit its own width is broken whatever its colours do.
 *
 * innerWidth is the width the page actually laid out at, and it must equal width. Headless
 * Chrome will not make a window narrower than about 500px from the command line, and a phone
 * capture that quietly rendered at 500 and was labelled 390 would give sixty-four confident
 * wrong measurements. A capture whose layout width disagrees with its label stops the run.
 *
 * A capture is refused, and the run stops, when the page is not the admin app. On 2026-12-12 the
 * panel answered Cloudflare Error 1027 ("temporarily rate limited") for every route, and a pass
 * that captured sixty-four identical error pages would have written a defect sweep that measured
 * Cloudflare instead of the panel. That is what the preflight below is for.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { PNG } from "pngjs";

import { measureBox } from "./contrast-pixels.mjs";

function arg(name, fallback) {
  const index = process.argv.indexOf("--" + name);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

const CAPTURES = arg("captures");
const BASELINE = arg("baseline", "scripts/contrast-admin-baseline.json");
const JSON_OUT = arg("json-out", "scripts/contrast-admin-captures.json");
const FLOOR = Number(arg("floor", process.env.ADMIN_CONTRAST_FLOOR ?? "4.5"));

if (!CAPTURES || !existsSync(CAPTURES)) {
  console.error("[contrast:capture] need --captures pointing at the captures JSONL");
  process.exit(2);
}

// A page that is not the app: the rate-limit page, a block page, a login redirect, an error.
// Matched on the recorded title and text so the check runs before any pixel is trusted.
const NOT_THE_APP = [
  /Error 1027/i,
  /temporarily rate limited/i,
  /reached their plan limits/i,
  /Access denied/i,
  /Attention Required/i,
  /Just a moment\.\.\./i,
  /^\s*$/,
];

const records = readFileSync(CAPTURES, "utf8")
  .split("\n")
  .filter((line) => line.trim())
  .map((line) => JSON.parse(line));

// Why a capture is refused. Every one of these is a reason the pixels under a box are not the
// panel, or not the layout the capture claims to be, so none of them may reach the baseline.
function refusal(record) {
  if (record.error) return `capture error: ${record.error}`;
  if (typeof record.innerWidth !== "number") return "the capture does not say what width the page laid out at";
  if (record.innerWidth !== record.width) return `labelled ${record.width}px but the page laid out at ${record.innerWidth}px`;
  if (record.status && record.status !== 200) return `status ${record.status}`;
  const text = `${record.pageTitle ?? ""}\n${record.pageText ?? ""}`;
  if (NOT_THE_APP.some((pattern) => pattern.test(text))) return "the page is not the admin app (rate limit, block, login or error page)";
  if (typeof record.scrollWidth === "number" && record.scrollWidth > record.innerWidth) {
    return `the page is ${record.scrollWidth - record.innerWidth}px wider than the ${record.width}px viewport, so it scrolls sideways`;
  }
  if (!Array.isArray(record.boxes) || record.boxes.length === 0) return "the page reported no text boxes";
  return null;
}

const blocked = [];
for (const record of records) {
  const reason = refusal(record);
  if (reason) blocked.push({ route: record.route, width: record.width, reason });
}

if (blocked.length) {
  for (const item of blocked) console.error(`[contrast:capture] REFUSED ${item.route} @${item.width}: ${item.reason}`);
  console.error(
    `[contrast:capture] stopping: ${blocked.length} of ${records.length} captures are not the panel. ` +
      "Nothing was written to the baseline. Check that the panel is serving before capturing again.",
  );
  process.exit(1);
}

// Every admin route the app actually has must be in this capture, or the sweep is an allowlist
// that quietly shrinks in coverage every time someone adds a page. On 2026-12-18 the baseline held
// 57 pages against 66 admin routes: nine had never been measured, and they were the newest
// surfaces - the video studio, OMNIS growth and project, step-up, site audio - which is exactly
// where a contrast defect would be hiding.
//
// The enumeration is the same trick as the shelf revalidation check: walk the tree, compare against
// what the capture covers, and fail naming what is missing rather than passing on a subset.
function adminRoutesOnDisk(root = "src/app") {
  const routes = new Set();
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name === "page.tsx") {
        const route = full
          .replace(/^src\/app/, "")
          .replace(/\/page\.tsx$/, "")
          .replace(/\/\((?:admin|ar|en)\)/g, "");
        routes.add(route === "" ? "/" : route);
      }
    }
  };
  if (existsSync(root)) walk(root);
  return [...routes].filter((route) => route.startsWith("/admin")).sort();
}

const captured = new Set(records.map((record) => record.route));
const uncovered = adminRoutesOnDisk().filter((route) => !captured.has(route));
// Coverage is enforced only when the run asks for it, with --require-coverage. The refusal tests
// capture one page on purpose and assert that a clean capture is accepted, so a rule that fires on
// every run fails them - correctly, because a fixture is not a sweep. The flag separates "this run
// claims to be the admin sweep" from "this run is exercising the guard".
if (uncovered.length) {
  for (const route of uncovered) console.error(`[contrast:capture] NOT COVERED ${route}`);
  if (process.argv.includes("--require-coverage")) {
    console.error(
      `[contrast:capture] stopping: ${uncovered.length} admin route(s) exist that this capture does not cover. ` +
        "Add them to the capture rather than letting the sweep report a clean subset.",
    );
    process.exit(1);
  }
  console.error(
    `[contrast:capture] ${uncovered.length} admin route(s) uncovered; pass --require-coverage to refuse a partial sweep`,
  );
}

const existing = existsSync(BASELINE) ? JSON.parse(readFileSync(BASELINE, "utf8")) : { pages: {} };
const pages = { ...(existing.pages ?? {}) };
const belowFloor = { ...(existing.belowFloor ?? {}) };
const summary = [];

for (const record of records) {
  const image = record.image;
  if (!image || !existsSync(image)) {
    console.error(`[contrast:capture] ${record.route}: no image at ${image ?? "(none)"}`);
    process.exit(1);
  }
  const png = PNG.sync.read(readFileSync(image));
  const passing = [];
  const failing = [];
  const refused = [];
  for (const box of record.boxes) {
    const sample = measureBox(png, box);
    if (!sample) {
      refused.push({ label: box.label, why: "the box falls outside the image" });
      continue;
    }
    // A box with no glyph is not a number: it is a capture that did not read the element, and it is
    // printed and counted rather than turned into a 1:1 entry in the baseline.
    if (sample.noGlyph) {
      refused.push({ label: box.label, why: `no glyph in the box (one colour, rgb(${sample.bg.join(",")}))` });
      continue;
    }
    const entry = { label: box.label, text: box.text ?? "", ratio: Number(sample.ratio.toFixed(2)), fg: sample.fg, bg: sample.bg, width: record.width };
    (entry.ratio < FLOOR ? failing : passing).push(entry);
  }
  // The baseline may not hold a number below the floor, so a screen with failures records its
  // passing elements and lists the rest in belowFloor, where they are visible instead of absent.
  if (passing.length) pages[record.route] = passing;
  else delete pages[record.route];
  if (failing.length) belowFloor[record.route] = failing;
  else delete belowFloor[record.route];
  for (const item of refused) console.log(`[contrast:capture] ${record.route} @${record.width}px: refused ${item.label} - ${item.why}`);
  summary.push({
    route: record.route,
    refused: refused.length,
    refusedDetail: refused,
    width: record.width,
    scrollWidth: record.scrollWidth ?? record.width,
    measured: passing.length + failing.length,
    belowFloor: failing.length,
    lowest: passing.length || failing.length ? Math.min(...[...passing, ...failing].map((entry) => entry.ratio)) : null,
    state: failing.length ? "measured-with-failures" : "clean",
  });
  console.log(
    `[contrast:capture] ${record.route} @${record.width}px: ${passing.length + failing.length} boxes, ` +
      `${failing.length} below ${FLOOR}:1 ${failing.length ? "(see belowFloor)" : "(clean)"}`,
  );
}

writeFileSync(
  BASELINE,
  JSON.stringify(
    {
      ...existing,
      floor: FLOOR,
      note: existing.note,
      widths: [...new Set(records.map((record) => record.width))].sort((a, b) => a - b),
      pages,
      belowFloor,
    },
    null,
    2,
  ) + "\n",
);

writeFileSync(
  JSON_OUT,
  JSON.stringify(
    {
      capturedAt: new Date().toISOString(),
      floor: FLOOR,
      note: "What each signed-in capture measured, per route and width. A route that is absent here was not captured; a route whose belowFloor is above zero measured real text under the floor and that text is named in contrast-admin-baseline.json.",
      screens: summary,
    },
    null,
    2,
  ) + "\n",
);

const failing = summary.filter((screen) => screen.belowFloor > 0);
console.log(`[contrast:capture] ${summary.length} screens: ${summary.length - failing.length} clean, ${failing.length} with text below ${FLOOR}:1`);
