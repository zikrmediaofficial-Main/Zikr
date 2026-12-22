#!/usr/bin/env node
/**
 * Pixel-true contrast sweep.
 *
 * Why pixels at all: computed styles lie about translucent layers and gradients. A card whose
 * background-color is transparent over a dark page reads as paper to a style-based check, and
 * that mistake shipped three regressions on 2026-12-11.
 *
 * How one element is measured now, after three defects in the measurement itself:
 *
 *  - The surface comes from a screenshot of the viewport the element is actually in, read from
 *    the inside of the element's box. The inside, because a rounded or inset element does not
 *    fill its own rectangle and the corners carry the surface behind it: that is what reported
 *    a black-on-gold button as 2.05:1 when it is 9.24:1.
 *  - The ink comes from the element's own computed colour, composited over that surface when
 *    the colour carries alpha. Only pixels can say what painted behind the text; only the
 *    browser knows what colour it painted the text.
 *  - The pure-pixel reading is kept beside it as a second opinion. When the two disagree the
 *    element is printed as a disagreement, not averaged into a verdict.
 *  - The page is read in viewport-sized slices at a phone viewport, with the element located
 *    again inside each slice. The old single eight-thousand-pixel viewport both changed how
 *    gradients painted and silently dropped every element past its cap.
 *
 * Usage:
 *   node scripts/contrast-sweep.mjs --base https://preview.example --pages /en,/en/kids
 *   SWEEP_BASE_URL=... SWEEP_PAGES=... node scripts/contrast-sweep.mjs
 *
 * Exits 1 when any measured element is below the floor, so it can be a required check.
 */
import { mkdirSync, readFileSync, writeFileSync, unlinkSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { chromium } from "playwright";
import { PNG } from "pngjs";
import AxeBuilder from "@axe-core/playwright";

import { isHtmlDocument, measureElement, sweepExitCode, sweepOutcome, sweepVerdict } from "./contrast-pixels.mjs";
import { contentVerdict, settleVerdict } from "./contrast-instruments.mjs";

/** Where a failing element's own picture is written, so a verdict carries its evidence. */
const CROP_DIR = process.env.SWEEP_CROP_DIR || join(tmpdir(), "contrast-crops");

function arg(name, fallback) {
  const index = process.argv.indexOf("--" + name);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

const BASE = (arg("base", process.env.SWEEP_BASE_URL) ?? "").replace(/\/$/, "");
const PAGES = (arg("pages", process.env.SWEEP_PAGES) ?? "/en,/en/kids,/en/sections,/en/hadith,/en/videos,/en/quran,/en/prophets,/en/ramadan")
  .split(",")
  .map((p) => p.trim())
  .filter(Boolean);

// A page's error state is part of the page. On 2026-12-14 a deploy was rolled back because /kids
// rendered its "activities are temporarily unavailable" alert in amber-200 on the cream surface at
// 1.16:1 - a state the sweep had never asked for, so it was measured only by accident, when a read
// failed mid-run. This pass asks for it: the page's content read is refused before navigation, and
// whatever the page shows instead is measured on purpose, under its own name.
const ERROR_STATE_FIXTURES = { "/kids": "**/api/kids/content" };
const FLOOR = Number(arg("floor", process.env.SWEEP_FLOOR ?? "4.5"));
// WCAG AA for large text: 3:1 at 18pt (24px), or 14pt (18.66px) bold.
const LARGE_FLOOR = Number(arg("large-floor", process.env.SWEEP_LARGE_FLOOR ?? "3"));
// Height of the fixed bottom tab bar, plus a margin: text under it is measured against the bar.
const BOTTOM_BAND = Number(arg("bottom-band", process.env.SWEEP_BOTTOM_BAND ?? "90"));
const WIDTH = Number(arg("width", "390"));
const SLICE = Number(arg("slice", "900"));
const MIN_ELEMENTS = Number(arg("min-elements", process.env.SWEEP_MIN_ELEMENTS ?? "5"));

// Extra request headers, `--header name:value`, repeatable or comma separated. The canonical
// host answers a scripted client with a challenge page unless the request carries the header
// the zone's custom ruleset skips on, so a sweep of production has to be able to send it.
const HEADERS = (() => {
  const out = {};
  const raw = [];
  for (let i = 0; i < process.argv.length; i += 1) {
    if (process.argv[i] === "--header" && process.argv[i + 1]) raw.push(process.argv[i + 1]);
  }
  if (process.env.SWEEP_HEADERS) raw.push(...process.env.SWEEP_HEADERS.split(","));
  // Both workflows already put the skip token in the environment and neither of them sent it, so
  // the comment above described a header the sweep never carried. On 2026-12-14 the deploy's
  // contrast net drove HeadlessChrome into the zone's scripted-client rule, was refused on 16 of
  // 16 pages, and reported success: a deploy shipped with its contrast unjudged. The load check
  // reads the same variable and sends the same header; this is that behaviour, here.
  const smokeToken = process.env.ZIKR_CI_SMOKE_TOKEN ?? "";
  if (smokeToken && !raw.some((item) => item.toLowerCase().startsWith("x-zikr-ci-smoke"))) {
    raw.push(`x-zikr-ci-smoke: ${smokeToken}`);
  }
  for (const item of raw) {
    const at = item.indexOf(":");
    if (at > 0) out[item.slice(0, at).trim()] = item.slice(at + 1).trim();
  }
  return out;
})();

// One sweep per host at a time. On 2026-12-12 a deploy sweep and a baseline sweep ran against the
// same hostname at the same moment while we were diagnosing self-inflicted load; that is exactly
// the load. A lock file named for the host makes the second one wait instead of adding to it.
const SWEEP_PAUSE_MS = Number(arg("pause-ms", process.env.SWEEP_PAUSE_MS ?? "250"));
const LOCK_FILE = join(tmpdir(), `zikr-contrast-${createHash("sha1").update(BASE).digest("hex").slice(0, 12)}.lock`);
const LOCK_STALE_MS = 20 * 60_000;

function lockIsStale() {
  try {
    return Date.now() - statSync(LOCK_FILE).mtimeMs > LOCK_STALE_MS;
  } catch {
    return true;
  }
}

async function acquireLock() {
  const deadline = Date.now() + 10 * 60_000;
  for (;;) {
    try {
      writeFileSync(LOCK_FILE, String(process.pid), { flag: "wx" });
      return true;
    } catch {
      if (lockIsStale()) {
        try { unlinkSync(LOCK_FILE); } catch { /* raced with the other sweep */ }
        continue;
      }
      if (Date.now() > deadline) {
        console.error(`[contrast] another sweep has been holding ${BASE} for more than ten minutes; not starting a second one`);
        return false;
      }
      console.warn("[contrast] another sweep is running against this host; waiting 15s rather than adding to the load");
      await new Promise((resolve) => setTimeout(resolve, 15_000));
    }
  }
}

function releaseLock() {
  try { unlinkSync(LOCK_FILE); } catch { /* already gone */ }
}

if (!BASE) {
  console.error("[contrast] no base URL. Pass --base or SWEEP_BASE_URL.");
  process.exit(2);
}

// Stamp every candidate element once, with its computed colour and the section that owns it.
// A section that hides itself when its data is empty is a section no sweep can see: the
// featured-videos block shipped with nine failures on 2026-12-11 because the YouTube sync was
// returning nothing, so the block never rendered, so it was never measured, and it appeared the
// first night there was content to show. So every section is enumerated and counted, and a
// section that first appears already failing is a named finding rather than a surprise in a total.
const STAMP = () => {
  const main = document.querySelector("#main-content") || document.body;
  const canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  // Chrome reports some computed colours as oklch() or oklab(); a canvas resolves any CSS
  // colour to the 8-bit sRGB that actually paints, alpha included.
  const toRgba = (css) => {
    try {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = "#000";
      ctx.fillStyle = css;
      ctx.fillRect(0, 0, 1, 1);
      const data = ctx.getImageData(0, 0, 1, 1).data;
      return [data[0], data[1], data[2], Math.round((data[3] / 255) * 100) / 100];
    } catch {
      return null;
    }
  };
  const sections = [...main.querySelectorAll("section")];
  const labelOf = (section, index) => {
    if (section.id) return "#" + section.id;
    const heading = section.querySelector("h1,h2,h3");
    const text = (heading?.textContent || "").trim();
    if (text) return text.slice(0, 40);
    const label = section.getAttribute("aria-label");
    if (label) return label.slice(0, 40);
    return "section" + index;
  };
  const meta = [];
  // Hidden on purpose is not a contrast result. A closed <details> still lays its content out, so
  // the element has a box and a colour, and on 2026-12-17 the sweep measured cream ink against the
  // cream page around the panel: 6 on /admin/video/studio and 2 on /admin/kids, none of them
  // visible to a person, and all 8 reported as failures. They are counted and named instead of
  // being measured, and instead of being dropped in silence.
  const hiddenAncestor = (el) => {
    const closed = el.closest("details:not([open])");
    if (closed) {
      const summary = closed.querySelector("summary");
      if (!summary || !summary.contains(el)) return "closed details";
    }
    if (el.closest("[hidden]")) return "[hidden]";
    if (el.closest('[aria-hidden="true"]')) return "aria-hidden";
    return null;
  };
  // The element's own opacity times every ancestor's, up to the root. A computed colour does not
  // carry opacity: a disabled button at 0.72 painting cream over a dark card declares cream and
  // paints cream at 72%, and the ink-presence check then refuses an element that is simply faded.
  // The product travels with the element so the declared ink can be faded the same way the page
  // fades it.
  const opacityProduct = (el) => {
    let product = 1;
    let node = el;
    while (node) {
      const value = parseFloat(getComputedStyle(node).opacity);
      if (Number.isFinite(value)) product *= value;
      node = node.parentElement;
    }
    return Math.max(0, Math.min(1, product));
  };
  const hidden = [];
  let idx = 0;
  for (const el of main.querySelectorAll("p,span,h1,h2,h3,li,a,button")) {
    if (el.children.length > 0) continue;
    const text = (el.textContent || "").trim();
    if (text.length < 8) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width < 24 || rect.height < 10) continue;
    const style = getComputedStyle(el);
    if (style.visibility === "hidden") continue;
    const hiddenBy = hiddenAncestor(el);
    if (hiddenBy) {
      hidden.push({ text: text.slice(0, 44), why: hiddenBy });
      continue;
    }
    el.setAttribute("data-sweep-idx", String(idx));
    const owner = el.closest("section");
    meta.push({
      idx: idx++,
      text: text.slice(0, 44),
      // What the element IS, not only what it says. A verdict that names a label and a colour
      // pair cannot be told apart from a measurement artifact: on 2026-12-16 a WORSE verdict
      // reported "Go to search" at 1.51 on rgb(188,198,186), a colour that appears nowhere in
      // the source, and two people went looking for a regression the tree could not produce.
      // The tag and the class list are what make the next red a five-minute read.
      tag: el.tagName.toLowerCase(),
      classes: (typeof el.className === "string" ? el.className : "").slice(0, 240),
      color: toRgba(style.color),
      // Opacity multiplies down the tree, and a computed colour does not carry it. The product of
      // every ancestor's opacity (the element's own included) is what fades the ink, so it travels
      // with the element and is folded into the declared ink before the presence check.
      opacity: opacityProduct(el),
      // WCAG AA asks 4.5:1 of normal text and 3:1 of large text, which is 18pt (24px) or 14pt
      // (18.66px) when bold. Applying 4.5 to a page of large gold display type fails text that
      // is legible and conformant, so the threshold is computed from the element itself.
      fontSize: parseFloat(style.fontSize) || 16,
      bold: (parseInt(style.fontWeight, 10) || 400) >= 700,
      section: owner ? labelOf(owner, sections.indexOf(owner)) : "(page)",
    });
  }
  return {
    meta,
    hidden,
    sections: sections.map((section, index) => ({ label: labelOf(section, index) })),
    scrollHeight: document.body.scrollHeight,
  };
};

// Where the stamped elements are right now. Re-read inside every slice, so a page that mounts
// content above the element between slices cannot leave the sweep measuring a different part of
// the page than the element it names.
// Where the stamped elements are right now. Re-read inside every slice, so a page that mounts
// content above the element between slices cannot leave the sweep measuring a different part of
// the page than the element it names.
//
// The box has to be WHOLLY inside the viewport to be measured, and the topmost element at its
// centre has to be the element itself.
//
// On 2026-12-21 neither was true and the sweep reported 1.06:1 for the "Go to search" button on
// /en/hadith. The button sits at y=3119 in a 390x844 viewport; `rect.top < band` was satisfied
// while the box ran far past the bottom, so the crop was taken from coordinates that were not on
// screen, the sampler read the paper behind the button, and the ratio was attributed to the
// button. A rendered check of the same element measured 7.95:1. `document.elementFromPoint`
// returns null outside the viewport, which is the tell: a sample nobody could see was treated as
// a sample.
//
// So a partially visible box is not measured here at all - it is named, and the band pass that
// scrolls it fully into view measures it later. A box whose topmost element is something else is
// reported as covered, with the cover named, because that is a finding about the page rather than
// a ratio about the element.
const IN_VIEW = ({ band, bottomBand }) => {
  const out = [];
  const refused = [];
  const height = window.innerHeight;
  for (const el of document.querySelectorAll("[data-sweep-idx]")) {
    const rect = el.getBoundingClientRect();
    const idx = Number(el.getAttribute("data-sweep-idx"));
    const insideViewport = rect.top >= 0 && rect.bottom <= height && rect.height > 0;
    const insideBand = rect.top >= band && rect.bottom <= height - bottomBand;
    if (!insideBand) {
      if (rect.top >= band && rect.top < height - bottomBand && !insideViewport) {
        refused.push({ idx, why: `only ${Math.max(0, Math.round(height - rect.top))}px of ${Math.round(rect.height)}px is inside the ${height}px viewport` });
      }
      continue;
    }
    const cx = Math.round(rect.x + rect.width / 2);
    const cy = Math.round(rect.top + rect.height / 2);
    const top = document.elementFromPoint(cx, cy);
    if (!top) {
      refused.push({ idx, why: "the sample point is outside the viewport, so nothing is painted there" });
      continue;
    }
    if (top !== el && !el.contains(top)) {
      const cover = typeof top.className === "string" && top.className ? `${top.tagName.toLowerCase()}.${top.className.split(/\s+/)[0]}` : top.tagName.toLowerCase();
      refused.push({ idx, why: `covered by ${cover}` });
      continue;
    }
    out.push({
      idx,
      x: Math.round(rect.x),
      y: Math.round(rect.top),
      w: Math.round(rect.width),
      h: Math.round(rect.height),
    });
  }
  return { boxes: out, refused };
};

if (!(await acquireLock())) process.exit(3);
process.on("exit", releaseLock);
process.on("SIGINT", () => { releaseLock(); process.exit(130); });

// The admin surface is behind a session, and this is the one place a session enters the sweep.
// Everything else about the run is identical, so an admin page is measured with the same floor and
// the same pixel sampling as a public one. Without a session the panel answers with its login page,
// which measures as a handful of clean elements - so a caller that asks for admin pages without a
// cookie is refused rather than quietly measuring the login screen and calling the panel clean.
// The refusal happens before the browser is launched: it is a question about the request, not about
// the page, and it must be answerable without Chromium.
const SESSION_COOKIE = (process.env.SWEEP_SESSION_COOKIE ?? "").trim();
const ADMIN_PAGES = (process.env.SWEEP_ADMIN_PAGES ?? "").trim().length > 0;
if (ADMIN_PAGES && !SESSION_COOKIE) {
  console.error(
    "[contrast] admin pages were requested but SWEEP_SESSION_COOKIE is empty; refusing to measure a login page and call it the panel",
  );
  process.exit(2);
}

// SWEEP_CHROME points the sweep at a browser this machine already has. The bundled headless
// shell is the default; a runner or a workstation with only a system Chrome can still measure,
// which is what makes the fixture check runnable outside CI.
const browser = await chromium.launch(
  process.env.SWEEP_CHROME ? { executablePath: process.env.SWEEP_CHROME } : {},
);
// axe-core refuses a page created straight off the browser, and a context is what a session
// cookie needs anyway, so the sweep opens one context and one page inside it.
const context = await browser.newContext({
  viewport: { width: WIDTH, height: SLICE },
  deviceScaleFactor: 1,
  ...(Object.keys(HEADERS).length ? { extraHTTPHeaders: HEADERS } : {}),
});
if (SESSION_COOKIE) {
  const url = new URL(BASE);
  const cookies = SESSION_COOKIE.split(";")
    .map((pair) => {
      const index = pair.indexOf("=");
      return { name: pair.slice(0, index).trim(), value: pair.slice(index + 1).trim(), domain: url.hostname, path: "/" };
    })
    .filter((cookie) => cookie.name);
  await context.addCookies(cookies);
}
let page = await context.newPage();
const ATTEMPTS = 4;
const SLOW_ATTEMPTS = 2;
const SLOW_FAILURE_MS = 20_000;
const PAGE_BUDGET_MS = 90_000;

// How long a page gets to finish loading its fonts and its viewport images before the capture is
// abandoned. The video grid's thumbnails settle well inside it, and a page that has not settled
// by then is not going to.
const SETTLE_TIMEOUT_MS = 8_000;
// How long the CONTENT may keep arriving after the shell is up. The two pages that fooled settle()
// on 2026-12-17 resolved their data within a second or two of the shell; six seconds is generous
// for that and short enough that a page which never resolves is named instead of measured.
const CONTENT_TIMEOUT_MS = 6_000;
const RETRY_BACKOFF_MS = 1_000;
const JSON_OUT = arg("json-out", process.env.SWEEP_JSON_OUT);
let failures = 0;
let measured = 0;
const emptyPages = [];
// Routes that answer with something other than a document: named in the report, never failed.
const nonHtmlPages = [];
const unmeasured = [];
// A declared error-state fixture that did not render its state. Separate from unmeasured: the
// page was read, it was just the wrong page.
const fixtureMisses = [];
const perPage = [];

// Write what has been measured so far, after every page.
//
// A sweep that is killed - by the deploy's own cap, by a cancelled run, by the runner - writes
// nothing at the end, and a missing artifact is then read downstream as "no measurements at all".
// On 2026-12-19 that is exactly what happened: the sweep was killed at 482 s against a 480 s cap
// after measuring 21 pages, every one of them clean, and the deploy rolled back a good build
// because the file it would have written never existed. A kill must leave the reading it took.
function flushPartialArtifact() {
  if (!JSON_OUT) return;
  try {
    writeFileSync(JSON_OUT, JSON.stringify({
      floor: FLOOR,
      viewport: { width: WIDTH, sliceHeight: SLICE },
      base: BASE,
      pages: perPage,
      unmeasured,
      notHtml: nonHtmlPages,
      complete: false,
      verdict: null,
    }, null, 2));
  } catch {
    // A sweep that cannot write is still a sweep that measured; the console carries the reading.
  }
}

let lastFetch = null;

// One entry per measurement: the page list, plus a deliberate pass per declared error state.
const SWEEP_TARGETS = [
  ...PAGES.map((path) => ({ path, url: BASE + path, refuse: null })),
  ...Object.entries(ERROR_STATE_FIXTURES)
    .filter(([path]) => PAGES.includes(path))
    .map(([path, pattern]) => ({ path: path + "#content-error", url: BASE + path, refuse: pattern })),
];

for (const target of SWEEP_TARGETS) {
  const { path, url, refuse } = target;
  if (refuse) await page.route(refuse, (route) => route.abort());
  lastFetch = null;
  // A page that navigates under the sweep destroys the execution context mid-evaluate and the
  // whole run dies with "Execution context was destroyed". That happened on the deployed net on
  // 2026-12-11: eleven of sixteen pages measured, the sweep crashed, no file was written, and the
  // step reported it as unmeasured and passed. One retry after the page settles, then it is a real
  // failure: a gate that dies on flake gets bypassed, and a gate that hides it protects nothing.
  // What the fetch actually answered, kept for the report. "Could not measure" is what sent a
  // whole night after the wrong cause on 2026-12-12: a page the net cannot read must say what
  // came back, its status, the few headers that identify a challenge or an edge error, and the
  // first bytes of the body, so the next reader is not left guessing.
  const describeFetch = async (response) => {
    if (!response) return { status: null, note: "no response object: the navigation failed before a document arrived" };
    const headers = response.headers();
    let firstBytes = "";
    try {
      const body = await response.text();
      firstBytes = body.replace(/\s+/g, " ").trim().slice(0, 200);
    } catch {
      firstBytes = "(body not readable)";
    }
    return {
      status: response.status(),
      contentType: headers["content-type"] ?? null,
      server: headers.server ?? null,
      cfRay: headers["cf-ray"] ?? null,
      cfMitigated: headers["cf-mitigated"] ?? null,
      firstBytes,
    };
  };

  const loadPage = async () => {
    let response;
    try {
      response = await page.goto(url, { waitUntil: "load", timeout: 60_000 });
    } catch (error) {
      lastFetch = { status: null, timedOut: /timeout/i.test(`${error?.name ?? ""} ${error?.message ?? ""}`), note: error?.message ?? "navigation failed" };
      throw error;
    }
    lastFetch = await describeFetch(response);
    // A route that is not a document is not a page to measure. Named, skipped, and not a failure:
    // measuring /llms.txt reported "no measurable text" and failed a real job on 2026-12-12.
    if (response && !isHtmlDocument(lastFetch?.contentType)) {
      const notHtml = new Error(`not an HTML document: ${lastFetch?.contentType ?? "no content type"}`);
      notHtml.notHtml = true;
      notHtml.contentType = lastFetch?.contentType ?? null;
      throw notHtml;
    }
    // A refusal is not a page. On 2026-12-12 the sweep was met with 429s and bot challenges on
    // 6,718 requests in one hour, and a sweep that measures the refusal page reports a number for
    // a document the visitor never sees. It is unmeasured, and it says why.
    if (response && response.status() >= 400) {
      const refusal = new Error(`the host refused the page: HTTP ${response.status()}`);
      refusal.refused = true;
      refusal.status = response.status();
      throw refusal;
    }
    // A 200 that is not the page: a challenge or an empty shell. The body is what says which.
    if (response && lastFetch?.firstBytes && lastFetch.firstBytes.length < 40) {
      const thin = new Error(`the host answered 200 with a body of ${lastFetch.firstBytes.length} bytes: "${lastFetch.firstBytes}"`);
      thin.refused = true;
      thin.status = 200;
      throw thin;
    }
    // Client-rendered sections (the video grid) mount after load. Not networkidle: a page holding
    // one analytics connection open makes that wait its full thirty-second timeout.
    await page.waitForLoadState("domcontentloaded").catch(() => {});
    // Sections marked .cv-auto carry content-visibility: auto, so the browser skips rendering them
    // until they approach the viewport. A measurement taken through a scroll can therefore catch a
    // section unrendered: its text reports the colour of whatever is behind it, which reads as a
    // 1.04:1 failure on text that is perfectly legible on the live page (the homepage heading read
    // rgb(116,85,26) on white at 6.87:1 when asked directly, and 1.04:1 in the sweep). It also
    // makes the element count move between runs, which is the 8-and-13 swing on identical bytes.
    // The reader still gets the optimisation; the instrument renders everything, once, before it
    // counts anything.
    await page.addStyleTag({ content: '.cv-auto, [style*="content-visibility"] { content-visibility: visible !important; }' }).catch(() => {});
    await page.waitForTimeout(400);
    // Lazy sections only mount once they are near the viewport, so walk the page down and back
    // before deciding nothing rendered.
    await page.evaluate(async () => {
      const step = Math.round(window.innerHeight * 0.9);
      for (let y = 0; y < document.body.scrollHeight; y += step) {
        window.scrollTo(0, y);
        await new Promise((resolve) => setTimeout(resolve, 120));
      }
      window.scrollTo(0, 0);
    });
    // The camera waits for the page to be settled before it photographs it. On 2026-12-13 the
    // same /videos header measured 6.87:1, then 3.06:1, then 2.8:1 across three captures on
    // bytes no branch had changed: a header over a grid of thumbnails that load asynchronously.
    // A value that moves by a factor of two between captures is measuring what had loaded when
    // the shot was taken, not the page. So fonts and the images in the viewport must be done,
    // and a page that does not settle inside the budget is not measured at all - it is retried
    // and, if it still will not settle, recorded as unmeasured with the reason. No numbers from
    // a half-loaded page.
    const settle = async () => {
      const startedAt = Date.now();
      const read = () =>
        page.evaluate(() => {
          const inViewport = (img) => {
            const rect = img.getBoundingClientRect();
            return rect.bottom > 0 && rect.top < window.innerHeight && rect.right > 0 && rect.left < window.innerWidth;
          };
          const images = Array.from(document.images);
          const viewportImages = images.filter(inViewport);
          const pending = viewportImages.filter((img) => !img.complete);
          return {
            fontsLoaded: !document.fonts || document.fonts.status === "loaded",
            pendingImages: pending.length,
            brokenImages: viewportImages.filter((img) => img.complete && img.naturalWidth === 0).length,
            pendingSample: pending.slice(0, 3).map((img) => img.currentSrc || img.src),
          };
        });
      let state = await read();
      for (;;) {
        const verdict = settleVerdict({ ...state, waitedMs: Date.now() - startedAt, timeoutMs: SETTLE_TIMEOUT_MS });
        if (verdict.settled) return verdict;
        if (Date.now() - startedAt >= SETTLE_TIMEOUT_MS) {
          const unsettled = new Error(
            `the page did not settle: ${verdict.reason}${state.pendingSample?.length ? ` (${state.pendingSample.join(", ")})` : ""}`,
          );
          unsettled.unsettled = true;
          throw unsettled;
        }
        await page.waitForTimeout(150);
        state = await read();
      }
    };
    await settle();
    // Fonts and images are not the content. Two admin pages - the dashboard and the video request
    // queue - were measured at 34 and 50 elements on one build and 196 and 1156 on the previous
    // one, on bytes that changed neither page: both fill from a data read that resolves after the
    // shell paints, and a skeleton table has no pending image for settle() to wait on. So give the
    // network a bounded moment to go quiet, then require the element count to hold still, and
    // treat a page that still declares [data-contrast-pending] as unfinished rather than clean.
    await page.waitForLoadState("networkidle", { timeout: 3_000 }).catch(() => {});
    const contentStartedAt = Date.now();
    let stamped = await page.evaluate(STAMP);
    let stable = 0;
    for (let attempt = 0; attempt < 12; attempt++) {
      await page.waitForTimeout(500);
      const next = await page.evaluate(STAMP);
      const pendingMarker = await page
        .evaluate(() => document.querySelector("[data-contrast-pending]") !== null)
        .catch(() => false);
      stable = next.meta.length === stamped.meta.length && !pendingMarker ? stable + 1 : 0;
      stamped = next;
      const verdict = contentVerdict({
        quietSamples: stable,
        pendingMarker,
        waitedMs: Date.now() - contentStartedAt,
        timeoutMs: CONTENT_TIMEOUT_MS,
      });
      if (verdict.settled) return stamped;
      if (Date.now() - contentStartedAt >= CONTENT_TIMEOUT_MS) {
        // Not a pass. The page never finished arriving, so nothing measured on it counts.
        const unfinished = new Error(`the page never finished arriving: ${verdict.reason}`);
        unfinished.unsettled = true;
        throw unfinished;
      }
    }
    const unfinished = new Error("the page never finished arriving: the element count was still moving");
    unfinished.unsettled = true;
    throw unfinished;
  };
  const pageStartedAt = Date.now();
  const isSlowFailure = (error) => {
    const message = String(error?.message ?? "");
    return /timeout/i.test(message) || Date.now() - pageStartedAt > SLOW_FAILURE_MS;
  };
  let stamped;
  let lastError = null;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    // The whole point of the retries is a page that might come back; a page that has already
    // spent the budget is not going to. Stop and record it.
    if (attempt > 1 && Date.now() - pageStartedAt > PAGE_BUDGET_MS) break;
    try {
      stamped = await loadPage();
      lastError = null;
      break;
    } catch (error) {
      lastError = error;
      // A refusal is not a flake: retrying a 429 three times is how a sweep becomes the load
      // that produced the 429. One attempt, then it is recorded as refused.
      if (error.refused || error.notHtml) break;
      if (attempt === ATTEMPTS) break;
      // A slow timeout is not the same failure as a fast connection error. Four attempts is
      // right for a socket that dropped immediately; on a page that burns its whole navigation
      // timeout, four attempts turned one unreadable page into seven minutes of a deploy step
      // on 2026-12-12. Slow failures get two attempts, and the wall clock is bounded below.
      if (isSlowFailure(error) && attempt >= SLOW_ATTEMPTS) break;
      // A fresh page in a fresh context is a fresh connection: reusing the one that just failed
      // keeps whatever the edge did to it, which is what turned one bad socket into a rolled-back
      // deploy. Backoff doubles, so a busy edge gets a moment before the next attempt.
      console.warn(`[contrast] ${path}: ${error.message}; retrying on a fresh connection (${attempt} of ${ATTEMPTS - 1} retries)`);
      const delay = RETRY_BACKOFF_MS * 2 ** (attempt - 1);
      await page.waitForTimeout(delay);
      await page.close().catch(() => {});
      page = await context.newPage();
    }
  }
  if (!stamped) {
    // Two retries and still unreadable: record it, name it, and let the verdict decide
    // whether a flake is a flake or the net losing sight of a page it needs.
    const reason = lastError?.message ?? "the page could not be read";
    if (lastError?.notHtml) {
      const contentType = lastError.contentType ?? null;
      nonHtmlPages.push({ path, contentType });
      perPage.push({ path, elements: 0, below: 0, unmeasured: false, notHtml: true, contentType });
      flushPartialArtifact();
      console.log(`[contrast] ${path}: not an HTML document (${contentType ?? "no content type"}); skipped, not a failure`);
      continue;
    }
    unmeasured.push({
      path,
      error: reason,
      fetch: lastFetch ?? null,
      ...(lastError?.refused ? { refused: true, status: lastError.status } : {}),
    });
    perPage.push({ path, elements: 0, below: 0, unmeasured: true, refused: Boolean(lastError?.refused), error: reason, fetch: lastFetch ?? null });
    flushPartialArtifact();
    console.warn(
      lastError?.refused
        ? `[contrast] ${path}: refused by the host (${reason}); not measured`
        : `[contrast] ${path}: unmeasured after ${ATTEMPTS} attempts on fresh connections (${reason})`,
    );
    continue;
  }

  // ONE MORE READ BEFORE A PAGE IS CALLED EMPTY, 2026-12-22.
  //
  // On run 51105379564 /en/videos came back with zero text elements in the same sweep that took
  // two 503s from the host, and that single empty page rolled a build back that had measured
  // clean on every other page. A second read costs one navigation; a false empty page costs a
  // deploy, so the page is read once more before the sweep records it as having rendered
  // nothing. A page that is genuinely empty still lands in emptyPages below.
  if (stamped.meta.length < MIN_ELEMENTS) {
    console.warn(
      `[contrast] ${path}: only ${stamped.meta.length} text element(s) on the first read (minimum ${MIN_ELEMENTS}); reading the page once more before calling it empty`,
    );
    try {
      await page.close().catch(() => {});
      page = await context.newPage();
      stamped = await loadPage();
    } catch (error) {
      console.warn(`[contrast] ${path}: the second read failed too (${error.message}); the first read stands`);
    }
  }
  const metaByIdx = new Map(stamped.meta.map((item) => [item.idx, item]));
  const seen = new Set();
  const unverified = [];
  // Boxes the page refused to show us: outside the viewport, or covered by something else. Named
  // rather than skipped, because a sample nobody could see must never become a ratio.
  const refusedBoxes = [];
  const noGlyph = [];
  const agreed = [];
  const disagreements = [];
  // Every element measured, keyed, so the gate can compare the same element across two builds
  // instead of comparing two totals. Emitted only when asked: the page totals are small and the
  // per-element set is not, and only the gate reads this.
  const elementRatios = [];
  let belowInk = 0;
  let belowPixels = 0;
  let belowNormal = 0;
  const unmeasuredSurface = [];
  let belowLarge = 0;

  // One element, measured once. A failure is only counted when both instruments agree it is
  // below the floor; when they disagree the element is reported as its own number rather than
  // resolved silently, because a gate that believes one instrument alone either blocks a
  // correct page or waves a broken one through.
  const record = (box, meta, slice) => {
    const sample = measureElement(slice, box, meta.color, meta.opacity ?? 1);
    if (!sample) return false;
    // The ink and the surface have to describe the same element. When they do not, the box we
    // sampled is not the element's box - a stale rect against a fresh screenshot - and the
    // ratio is a number about two different places on the page. It is not a pass and it is not
    // a failure, so the element stays unread and the fallback pass tries again. On 2026-12-15
    // this is the shape that rolled back a good deploy: the correct ink against the page paper.
    if (sample.noGlyph) {
      // The sampler found one colour in the box: no glyph reached the screenshot. That is a third
      // state - not a pass, not a failure - and it is printed with the rest of the unread elements
      // so the run says what it could not read instead of quietly leaving it out.
      noGlyph.push({ idx: box.idx, text: meta.text, section: meta.section, bg: sample.bg, coverage: Number(sample.coverage.toFixed(2)) });
      return false;
    }
    if (sample.verified === false || sample.lowCoverage) {
      // Two ways a box is not a reading: the ink the browser declared is not in it, or the colour
      // it did find is a sliver rather than the surface (the rounded-button case, 2026-12-17).
      unverified.push({
        idx: box.idx,
        text: meta.text,
        section: meta.section,
        ink: sample.ink,
        bg: sample.bg,
        inkDistance: sample.inkDistance,
        coverage: Number(sample.coverage.toFixed(2)),
        why: sample.lowCoverage
          ? "the colour it measured covers a sliver of the box, not the surface"
          : sample.degenerate
            ? "the ink and its surface composite to the same colour, so there is nothing to measure"
            : "the box did not contain the ink it was measured with",
      });
      return false;
    }
    seen.add(box.idx);
    measured += 1;
    // THE 0.6 COVERAGE GATE CAME OUT, 2026-12-21.
    //
    // It was added to stop a button being judged against the paper around it - a real defect, from the
    // ink-contamination fallback picking the card through a rounded corner. But the floor cannot tell that
    // defect from an ordinary small element: a 10px label in a 17px pill has its own surface on 59% of its
    // box, and on 50% of the rows the measurement actually samples, because the rest of the box is the text
    // it exists to display. Measured on the fixture's pale badge: box 111.8 x 17, surface rgb(243,236,222)
    // on 59.0% of the box and 50.3% of the inset box, 136 distinct colours in 17 rows of antialiasing, and
    // the ink rgb(230,215,179) only 59 levels from the surface it sits on - so at 1.21:1 no brightness rule
    // can separate the letters from the fill either.
    //
    // A floor at 0.6 therefore refuses every small badge on the site silently, and the fixture asserted one.
    // The module's own SURFACE_COVERAGE_FLOOR (0.1, with its evidence: 15% real surface, 3% corner) is what
    // refuses a genuine sliver. A surface that touches the glyphs is the element's own and needs no floor at
    // all; that rule is the next change, and this one stops the silent non-measurement in the meantime.
    const large = meta.fontSize >= 24 || (meta.fontSize >= 18.66 && meta.bold);
    const threshold = large ? LARGE_FLOOR : FLOOR;
    const inkLow = sample.ratio < threshold;
    const pixelLow = sample.pixelRatio < threshold;
    if (inkLow) belowInk += 1;
    if (pixelLow) belowPixels += 1;
    const row = {
      // The element's identity across two renders: where it sits and what it says. A count
      // cannot say which element moved, and on 2026-12-13 two unrelated branches reported the
      // same page deltas down to the element counts, which is only possible if the set moved.
      key: `${meta.section}|${meta.text}`,
      large,
      threshold,
      fontSize: meta.fontSize,
      text: meta.text,
      tag: meta.tag,
      classes: meta.classes,
      ratio: Number(sample.ratio.toFixed(2)),
      pixelRatio: Number(sample.pixelRatio.toFixed(2)),
      bg: sample.bg,
      ink: sample.ink,
      section: meta.section,
      coverage: Number(sample.coverage.toFixed(2)),
      // Provenance: the surface this ratio was computed against, how much of the box carried it,
      // and how close the nearest pixel in that box came to the ink the browser declared. A
      // number without these cannot be argued with after the fact.
      surfaceCoverage: Number(sample.coverage.toFixed(2)),
      // The median row's share of the surface: what the element looks like on the rows it occupies, rather
      // than over a box whose other rows are the text it exists to display.
      rowCoverage: Number((sample.rowCoverage ?? 0).toFixed(2)),
      inkDistance: sample.inkDistance,
    };
    // A failing element leaves its own picture. The number says how dark it read; the crop says
    // what was read, which is the only way to tell a pale control from a pale scrim over a dark
    // one after the run has finished.
    if (inkLow && pixelLow) {
      try {
        const width = Math.max(1, Math.round(box.width));
        const height = Math.max(1, Math.round(box.height));
        const crop = new PNG({ width, height });
        PNG.bitblt(slice, crop, Math.round(box.x), Math.round(box.y), width, height, 0, 0);
        mkdirSync(CROP_DIR, { recursive: true });
        const file = join(CROP_DIR, `${path.replace(/[^a-z0-9]+/gi, "_")}-${box.idx}.png`);
        writeFileSync(file, PNG.sync.write(crop));
        row.crop = file;
      } catch (error) {
        row.crop = null;
        row.cropError = String(error).slice(0, 160);
      }
    }
    elementRatios.push(row);
    if (inkLow !== pixelLow) {
      disagreements.push({ ...row, inkSays: inkLow ? "below" : "above", pixelsSay: pixelLow ? "below" : "above" });
    } else if (inkLow) {
      if (large) belowLarge += 1;
      else belowNormal += 1;
      agreed.push(row);
    }
    return true;
  };

  const step = SLICE - 120;
  const lastTop = Math.max(0, (stamped.scrollHeight ?? 0) - SLICE);
  const tops = [];
  for (let top = 0; top < lastTop; top += step) tops.push(top);
  tops.push(lastTop);
  for (const top of tops) {
    await page.evaluate((y) => window.scrollTo(0, y), top);
    await page.waitForTimeout(150);
    const actual = await page.evaluate(() => window.scrollY);
    // A sticky header paints over the top of a slice and would be read as the surface behind
    // the text, so an element is only read below that band.
    const band = actual === 0 ? 0 : 100;
    // The fixed bottom tab bar paints a 95% opaque deep green over the last ~77px of every
    // viewport. An element under it would be measured against the bar instead of its own
    // surface, so it is left for the pass below, which scrolls it above the band and reads it
    // there. Skipping it outright would lose the bottom of every slice.
    const inView = await page.evaluate(IN_VIEW, { band, bottomBand: BOTTOM_BAND });
    refusedBoxes.push(...inView.refused);
    if (inView.boxes.length === 0) continue;
    const slice = PNG.sync.read(await page.screenshot({ fullPage: false }));
    for (const box of inView.boxes) {
      if (seen.has(box.idx)) continue;
      const meta = metaByIdx.get(box.idx);
      if (!meta) continue;
      record(box, meta, slice);
    }
  }

  // Elements the slices never caught whole are not left unmeasured: each one is brought to the
  // middle of the viewport and read there. A number nobody measured is not a pass.
  for (let pass = 0; pass < 2; pass++) {
    const unread = stamped.meta.filter((item) => !seen.has(item.idx));
    if (unread.length === 0) break;
    for (const meta of unread) {
      if (seen.has(meta.idx)) continue;
      const placed = await page.evaluate((idx) => {
        const el = document.querySelector(`[data-sweep-idx="${idx}"]`);
        if (!el) return false;
        const rect = el.getBoundingClientRect();
        window.scrollBy(0, rect.top - Math.round(window.innerHeight * 0.35));
        return true;
      }, meta.idx);
      if (!placed) continue;
      await page.waitForTimeout(120);
      const inView = await page.evaluate(IN_VIEW, { band: 0, bottomBand: BOTTOM_BAND });
      refusedBoxes.push(...inView.refused);
      const box = inView.boxes.find((candidate) => candidate.idx === meta.idx);
      if (!box) continue;
      const slice = PNG.sync.read(await page.screenshot({ fullPage: false }));
      record(box, meta, slice);
    }
  }

  // A box the page would not show whole is refused by name: the reason travels with the element so
  // the next reader knows whether the page was covered or the measurement was.
  for (const item of refusedBoxes) {
    if (seen.has(item.idx)) continue;
    const meta = metaByIdx.get(item.idx);
    if (!meta) continue;
    unverified.push({ idx: item.idx, text: meta.text, section: meta.section, why: item.why });
  }

  // Nothing is dropped in silence: an element no slice read whole is counted and named.
  const unreadElements = stamped.meta.filter((item) => !seen.has(item.idx));
  const low = agreed;
  low.sort((a, b) => a.ratio - b.ratio);

  // A second opinion from axe-core, whose color-contrast rule resolves the real background by
  // walking ancestors and handles opacity and blending. The pixel method is kept because it is
  // the only thing that can judge text over an image or a gradient, which axe declines to
  // decide (it reports those as incomplete, not as passes). Two numbers side by side, and a
  // disagreement is a page worth a human look rather than a number to argue about.
  let axeBelow = null;
  let axeIncomplete = null;
  let axeNodes = [];
  let axeError = null;
  try {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(200);
    const axe = await new AxeBuilder({ page }).withRules(["color-contrast"]).analyze();
    // Named, not counted. A count of four is a finding nobody can examine: the run that reported it
    // is the only place those four ever existed, so the person who asked for the verdict cannot get
    // one. Each node carries the selector, the text, the colours axe resolved and its ratio.
    const describeAxeNode = (node, verdict) => ({
      verdict,
      selector: Array.isArray(node.target) ? node.target.join(" ") : String(node.target ?? ""),
      text: String(node.html ?? "").replace(/\s+/g, " ").slice(0, 160),
      failureSummary: String(node.failureSummary ?? "").replace(/\s+/g, " ").slice(0, 240),
      ...(node.any?.[0]?.data ? { axeData: node.any[0].data } : {}),
    });
    axeNodes = [
      ...axe.violations.flatMap((violation) => violation.nodes.map((node) => describeAxeNode(node, "below"))),
      ...axe.incomplete.flatMap((item) => item.nodes.map((node) => describeAxeNode(node, "incomplete"))),
    ];
    axeBelow = axe.violations.flatMap((violation) => violation.nodes).length;
    axeIncomplete = axe.incomplete.flatMap((item) => item.nodes).length;
  } catch (error) {
    axeError = String(error?.message ?? error).slice(0, 120);
  }

  const sectionCounts = new Map();
  for (const item of stamped.meta) sectionCounts.set(item.section, (sectionCounts.get(item.section) ?? 0) + 1);
  const sections = stamped.sections.map((section) => ({
    label: section.label,
    text: sectionCounts.get(section.label) ?? 0,
  }));

  perPage.push({
    path,
    elements: stamped.meta.length,
    unreadElements: unreadElements.length,
    hiddenElements: (stamped.hidden ?? []).length,
    hiddenDetail: (stamped.hidden ?? []).slice(0, 20),
    unverifiedElements: unverified.length,
    // Elements the net could not measure, kept out of the below counts entirely: a coverage gap is
    // not a pass and not a failure, and it must never be reported as a ratio.
    unmeasuredSurfaceElements: unmeasuredSurface.length,
    unmeasuredSurfaceDetail: unmeasuredSurface.slice(0, 20),
    noGlyphElements: noGlyph.length,
    noGlyphDetail: noGlyph.slice(0, 20),
    unverifiedDetail: unverified.slice(0, 20),
    below: agreed.length,
    belowNormal,
    belowLarge,
    belowInk,
    belowPixels,
    disagreements: disagreements.length,
    disagreementDetail: disagreements.slice(0, 20),
    failing: low.slice(0, 40),
    ...(process.env.SWEEP_EMIT_ALL ? { elementRatios } : {}),
    failingSections: [...new Set(low.map((item) => item.section))],
    sections,
    emptySections: sections.filter((section) => section.text === 0).map((section) => section.label),
    axeBelow,
    axeIncomplete,
    axeNodes,
    axeError,
  });
  // Every page, as it lands, so a kill at any point leaves the pages already read.
  flushPartialArtifact();
  console.log(
    `[contrast] ${path}: ${stamped.meta.length} elements, ${agreed.length} below by both methods — normal text below ${FLOOR}:1: ${belowNormal}, large text below ${LARGE_FLOOR}:1: ${belowLarge} (computed ink alone says ${belowInk}, pure pixels alone say ${belowPixels}), axe ${axeBelow ?? "n/a"} below (${axeIncomplete ?? "n/a"} incomplete)`,
  );
  // Four lines per page that has any, rather than a count nobody can examine.
  for (const node of axeNodes) {
    const data = node.axeData ?? {};
    console.log(
      `    axe ${node.verdict}: ${node.selector} — "${node.text}"` +
        (data.contrastRatio ? ` ratio ${data.contrastRatio}:1 (fg ${data.fgColor} bg ${data.bgColor}, ${data.fontSize} ${data.fontWeight})` : "") +
        (node.failureSummary ? ` | ${node.failureSummary}` : ""),
    );
  }
  if (unreadElements.length > 0) {
    console.log(`[contrast] ${path}: ${unreadElements.length} element(s) no slice read whole, named in the artifact`);
  }
  if ((stamped.hidden ?? []).length > 0) {
    // Counted, never silently zero: hidden content is where a defect would otherwise go to die.
    console.log(`[contrast] ${path}: ${stamped.hidden.length} element(s) not measured (hidden) - inside a closed details, [hidden] or aria-hidden, named in the artifact`);
  }
  if (noGlyph.length > 0) {
    // Named, not counted away: a box with no glyph is a box the capture could not read, and the
    // person reading the run needs to see which ones before deciding the page is fine.
    console.log(`[contrast] ${path}: ${noGlyph.length} box(es) held no glyph, so nothing was measured - not a pass and not a failure; named in the artifact`);
  }
  if (unverified.length > 0) {
    console.log(`[contrast] ${path}: ${unverified.length} element(s) refused as unverified - the box did not contain the ink it was measured with, or did not carry one surface, named in the artifact`);
  }
  if (axeBelow !== null && axeBelow !== agreed.length) {
    console.log(`[contrast] ${path}: the two methods disagree (both-agree ${agreed.length}, axe ${axeBelow}); this page needs a human look`);
  }
  // A page that measured nothing is a broken measurement, not a pass.
  if (stamped.meta.length < MIN_ELEMENTS) {
    emptyPages.push(path);
    console.error(`[contrast] ${path}: only ${stamped.meta.length} text elements found (minimum ${MIN_ELEMENTS}) — the page did not render for the sweep`);
  }
  for (const item of low.slice(0, 8)) {
    console.log(`    ${item.ratio}:1 (needs ${item.threshold}:1, ${item.fontSize}px${item.large ? " large" : ""})  [pixels ${item.pixelRatio}:1, surface coverage ${item.coverage}]  on rgb(${item.bg.join(",")})  ${item.section}  ${item.text}`);
  }
  for (const item of disagreements.slice(0, 5)) {
    console.log(`    disagree: "${item.text}" computed ${item.ratio}:1, pixels ${item.pixelRatio}:1 (ink rgb(${item.ink?.join(",")}) on rgb(${item.bg.join(",")}))`);
  }
  failures += agreed.length;

  // The refusal belongs to one measurement, not to the rest of the sweep.
  if (refuse) {
    // A fixture that does not force the state measures the healthy page twice and proves nothing.
    // This says out loud which of the two happened, in the deploy log, until the pass has been seen
    // working once and can be made a hard assertion.
    const alerts = await page.locator('[role="alert"]').count().catch(() => 0);
    if (alerts === 0) {
      // Seen working on 2026-12-14: the 404 refusal rendered two alert elements and the pass
      // measured 105 elements of the error state. A fixture that cannot force its state measures
      // the healthy page twice and reports it as a clean error state, which is worse than no
      // fixture, so this is a failure rather than a line in the log.
      fixtureMisses.push(path);
      console.error(`[contrast] ${path}: refused ${refuse} and the page showed no alert element - the error state did not render, so this pass measured the healthy page and proves nothing.`);
    } else {
      console.log(`[contrast] ${path}: refused ${refuse}, page showed ${alerts} alert element(s)`);
    }
    await page.unroute(refuse);
  }

  // A pause between pages so a sweep is not itself the burst that trips a rate limit. The
  // default is small: this is pacing, not throttling to a crawl.
  if (SWEEP_PAUSE_MS > 0) await page.waitForTimeout(SWEEP_PAUSE_MS);
}

await browser.close();
releaseLock();

let finalVerdict = null;
if (JSON_OUT) {
  const { writeFileSync } = await import("node:fs");
  const baselineFile = arg("baseline", process.env.SWEEP_BASELINE ?? "scripts/contrast-baseline.json");
  let baselinePages = {};
  let baselineFloor = FLOOR;
  try {
    const baseline = JSON.parse(readFileSync(baselineFile, "utf8"));
    baselinePages = baseline.pages ?? {};
    baselineFloor = baseline.floor ?? FLOOR;
    baselinePages.floor = baselineFloor;
  } catch {
    baselinePages = {};
  }
  const verdict = sweepVerdict({ askedPages: SWEEP_TARGETS.map((target) => target.path), unmeasured, baselinePages });
  finalVerdict = verdict;
  // The artifact carries the same three-state answer the console does, so a later reader does
  // not have to infer "could not measure" from a count.
  const kindForArtifact = sweepOutcome({ verdict, failures, emptyPages, unreadPages: unmeasured });
  // The viewport goes in the artifact. A sweep that says "clean" without recording the width it
  // measured is the same defect as a deploy that reports success without deploying: the number
  // survives being read by someone else, and it does not say what it is a number about. Two
  // invocations (the deploy runs one at a time today) are then distinguishable in the artifact
  // instead of only in the log nobody keeps.
  writeFileSync(JSON_OUT, JSON.stringify({
    floor: FLOOR,
    viewport: { width: WIDTH, sliceHeight: SLICE },
    base: BASE,
    pages: perPage,
    unmeasured,
    notHtml: nonHtmlPages,
    complete: true,
    verdict: { ...verdict, kind: kindForArtifact },
  }, null, 2));
  if (verdict.reasons.length > 0) {
    for (const reason of verdict.reasons) console.error(`[contrast] ${reason}`);
  }
}

if (!finalVerdict) finalVerdict = sweepVerdict({ askedPages: SWEEP_TARGETS.map((target) => target.path), unmeasured, baselinePages: {} });
const problems = [];
for (const reason of finalVerdict.reasons) problems.push(reason);
if (nonHtmlPages.length > 0) {
  console.log(`[contrast] not HTML, not measured: ${nonHtmlPages.map((entry) => `${entry.path} (${entry.contentType ?? "no content type"})`).join(", ")}`);
}
if (emptyPages.length > 0) problems.push(`no measurable text on ${emptyPages.join(", ")}`);
if (fixtureMisses.length > 0) {
  problems.push(`the error-state fixture rendered nothing to measure on ${fixtureMisses.join(", ")}: the page was read, but it was the healthy one`);
}
if (failures > 0) problems.push(`${failures} of ${measured} measured elements are below ${FLOOR}:1`);
if (unmeasured.length > 0) {
  // One verdict, stated once. The page list and the consequence are printed together, and the
  // consequence is read from the same verdict that decides the exit code, so this line cannot
  // say "not fatal" about a page the run is failing on.
  const overLimit = finalVerdict.reasons.some((reason) => reason.includes("could not be read, above the"));
  const named = unmeasured.map((entry) => entry.path).join(", ");
  console.warn(
    overLimit
      ? `[contrast] unmeasured and fatal this run: ${named} (${unmeasured.length} of ${SWEEP_TARGETS.length} pages asked for, above the ${finalVerdict.limit}-page tolerance)`
      : `[contrast] unmeasured, recorded, and tolerated this run: ${named} (${unmeasured.length} of ${SWEEP_TARGETS.length} pages asked for, within the ${finalVerdict.limit}-page tolerance)`,
  );
}
if (problems.length > 0) {
  // Two verdicts, because they are two different things. "unmeasured" means the host refused
  // the pages: there is no reading of the site here, and a reader must not take it for a
  // regression. "FAILED" is reserved for a page or an element that was read and is wrong.
  const kind = sweepOutcome({ verdict: finalVerdict, failures, emptyPages, unreadPages: unmeasured });
  for (const problem of problems) {
    const isSilence = finalVerdict.reasons.includes(problem);
    console.error(`[contrast] ${isSilence && kind === "unmeasured" ? "UNMEASURED" : "FAILED"}: ${problem}`);
  }
  // The artifact is written above this line, and this line runs whether or not it was: a run
  // that saves its numbers and fails still exits non-zero.
  process.exit(sweepExitCode({ failures, emptyPages, verdict: finalVerdict, kind }));
}
console.log(`[contrast] ok: ${measured} elements measured across ${SWEEP_TARGETS.length} pages, none below ${FLOOR}:1`);
