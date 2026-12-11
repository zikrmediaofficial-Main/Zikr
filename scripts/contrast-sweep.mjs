#!/usr/bin/env node
/**
 * Pixel-true contrast sweep.
 *
 * Why pixels: computed styles lie about translucent layers and gradients. A card whose
 * background-color is transparent over a dark page reads as paper to a style-based check,
 * and that mistake shipped three regressions on 2026-12-11.
 *
 * Method, per text element: the background is the most common colour inside the element's
 * own box in a real screenshot; the text colour is the pixel farthest from that background
 * in the same box; contrast is the WCAG ratio between them.
 *
 * Usage:
 *   node scripts/contrast-sweep.mjs --base https://preview.example --pages /en,/en/kids
 *   SWEEP_BASE_URL=... SWEEP_PAGES=... node scripts/contrast-sweep.mjs
 *
 * Exits 1 when any measured element is below the floor, so it can be a required check.
 */
import { chromium } from "playwright";
import { PNG } from "pngjs";

function arg(name, fallback) {
  const index = process.argv.indexOf("--" + name);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

const BASE = (arg("base", process.env.SWEEP_BASE_URL) ?? "").replace(/\/$/, "");
const PAGES = (arg("pages", process.env.SWEEP_PAGES) ?? "/en,/en/kids,/en/sections,/en/hadith,/en/videos,/en/quran,/en/prophets,/en/ramadan")
  .split(",")
  .map((p) => p.trim())
  .filter(Boolean);
const FLOOR = Number(arg("floor", process.env.SWEEP_FLOOR ?? "4.5"));
const WIDTH = Number(arg("width", "390"));
const MAX_HEIGHT = 8000;
const MIN_ELEMENTS = Number(arg("min-elements", process.env.SWEEP_MIN_ELEMENTS ?? "5"));

if (!BASE) {
  console.error("[contrast] no base URL. Pass --base or SWEEP_BASE_URL.");
  process.exit(2);
}

const linear = (value) => {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
};
const luminance = (r, g, b) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
const ratio = (a, b) => {
  const la = luminance(a[0], a[1], a[2]);
  const lb = luminance(b[0], b[1], b[2]);
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
};

const COLLECT = () => {
  const main = document.querySelector("#main-content") || document.body;
  const out = [];
  for (const el of main.querySelectorAll("p,span,h1,h2,h3,li,a,button")) {
    if (el.children.length > 0) continue;
    const text = (el.textContent || "").trim();
    if (text.length < 8) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width < 24 || rect.height < 10) continue;
    if (getComputedStyle(el).visibility === "hidden") continue;
    out.push({
      text: text.slice(0, 44),
      x: Math.round(rect.x),
      y: Math.round(rect.y + window.scrollY),
      w: Math.round(rect.width),
      h: Math.round(rect.height),
    });
  }
  return { scrollHeight: document.body.scrollHeight, items: out };
};

const browser = await chromium.launch();
// The admin surface is behind a session, and this is the one place a session enters the
// sweep. Everything else about the run is identical, so an admin page is measured with the
// same floor and the same pixel sampling as a public one. Without a session the panel
// answers with its login page, which measures as a handful of clean elements, so a caller
// that asks for admin pages without a cookie is refused rather than quietly measuring the
// login screen and calling the panel clean.
const SESSION_COOKIE = (process.env.SWEEP_SESSION_COOKIE ?? "").trim();
const ADMIN_PAGES = (process.env.SWEEP_ADMIN_PAGES ?? "").trim().length > 0;
if (ADMIN_PAGES && !SESSION_COOKIE) {
  console.error("[contrast] admin pages were requested but SWEEP_SESSION_COOKIE is empty; refusing to measure a login page and call it the panel");
  process.exit(2);
}
const context = await browser.newContext({ viewport: { width: WIDTH, height: 900 }, deviceScaleFactor: 1 });
if (SESSION_COOKIE) {
  const url = new URL(BASE);
  const cookies = SESSION_COOKIE.split(";").map((pair) => {
    const index = pair.indexOf("=");
    return { name: pair.slice(0, index).trim(), value: pair.slice(index + 1).trim(), domain: url.hostname, path: "/" };
  }).filter((cookie) => cookie.name);
  await context.addCookies(cookies);
}
const page = await context.newPage();
const JSON_OUT = arg("json-out", process.env.SWEEP_JSON_OUT);
let failures = 0;
let measured = 0;
const emptyPages = [];
const perPage = [];

for (const path of PAGES) {
  const url = BASE + path;
  // A page that navigates under the sweep destroys the execution context mid-evaluate and the
  // whole run dies with "Execution context was destroyed". That happened on the deployed net on
  // 2026-12-11: eleven of sixteen pages measured, the sweep crashed, no file was written, and the
  // step reported it as unmeasured and passed. One retry after the page settles, then it is a real
  // failure: a gate that dies on flake gets bypassed, and a gate that hides it protects nothing.
  const measurePage = async () => {
  await page.goto(url, { waitUntil: "load", timeout: 60_000 });
  // Client-rendered sections (the video grid) mount after load. Wait for the text to stop
  // growing before measuring, so an empty paint is never mistaken for a clean page.
  // Not networkidle: a page holding one analytics connection open makes that wait its full
  // thirty-second timeout, which is where the sweep's 33 seconds a page went. The settle
  // loop below already waits for the text to stop arriving.
  await page.waitForLoadState("domcontentloaded").catch(() => {});
  await page.waitForTimeout(400);
  // Lazy sections (the video grid) only mount once they are near the viewport, so walk the
  // page down and back before deciding nothing rendered. A page that already has plenty of
  // text does not need the walk, which is the slowest part of a sweep.
  const early = await page.evaluate(COLLECT);
  if (early.items.length < 30) await page.evaluate(async () => {
    const step = Math.round(window.innerHeight * 0.9);
    for (let y = 0; y < document.body.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise((resolve) => setTimeout(resolve, 120));
    }
    window.scrollTo(0, 0);
  });
  // Wait for the text to stop arriving, not merely for it to have started: a page that has
  // painted its shell reports a handful of elements and then grows. Three consecutive quiet
  // samples, or fifteen seconds, whichever comes first.
  let collected = await page.evaluate(COLLECT);
  let stable = 0;
  for (let attempt = 0; attempt < 10; attempt++) {
    await page.waitForTimeout(500);
    const next = await page.evaluate(COLLECT);
    stable = next.items.length === collected.items.length ? stable + 1 : 0;
    collected = next;
    if (stable >= 3) break;
  }
  const probe = Math.max(await page.evaluate(() => document.body.scrollHeight), collected.scrollHeight);
  const height = Math.min(MAX_HEIGHT, Math.max(900, probe + 40));
  await page.setViewportSize({ width: WIDTH, height });
  return collected;
  };
  let collected;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      collected = await measurePage();
      break;
    } catch (error) {
      if (attempt === 2) throw error;
      console.warn(`[contrast] ${path}: ${error.message}; settling the page and retrying once`);
      await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});
      await page.waitForTimeout(800);
    }
  }
  await page.waitForTimeout(600);
  collected = await page.evaluate(COLLECT);
  const buffer = await page.screenshot({ fullPage: false });
  const png = PNG.sync.read(buffer);
  const low = [];
  for (const item of collected.items) {
    if (item.x < 0 || item.y < 0 || item.x + item.w > png.width || item.y + item.h > png.height) continue;
    const counts = new Map();
    for (let y = item.y; y < item.y + item.h; y++) {
      for (let x = item.x; x < item.x + item.w; x++) {
        const i = (png.width * y + x) << 2;
        const key = (png.data[i] << 16) | (png.data[i + 1] << 8) | png.data[i + 2];
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    }
    if (counts.size === 0) continue;
    let bgKey = 0;
    let bgCount = -1;
    for (const [key, count] of counts) if (count > bgCount) { bgCount = count; bgKey = key; }
    const bg = [(bgKey >> 16) & 255, (bgKey >> 8) & 255, bgKey & 255];
    const bgLum = luminance(bg[0], bg[1], bg[2]);
    let fg = bg;
    let best = -1;
    for (const key of counts.keys()) {
      const candidate = [(key >> 16) & 255, (key >> 8) & 255, key & 255];
      const distance = Math.abs(luminance(candidate[0], candidate[1], candidate[2]) - bgLum);
      if (distance > best) { best = distance; fg = candidate; }
    }
    measured += 1;
    const value = ratio(fg, bg);
    if (value < FLOOR) {
      low.push({ text: item.text, ratio: Number(value.toFixed(2)), fg, bg, y: item.y });
    }
  }
  low.sort((a, b) => a.ratio - b.ratio);
  perPage.push({ path, elements: collected.items.length, below: low.length });
  console.log(`[contrast] ${path}: ${collected.items.length} elements, ${low.length} below ${FLOOR}:1`);
  // A page that measured nothing is a broken measurement, not a pass.
  if (collected.items.length < MIN_ELEMENTS) {
    emptyPages.push(path);
    console.error(`[contrast] ${path}: only ${collected.items.length} text elements found (minimum ${MIN_ELEMENTS}) — the page did not render for the sweep`);
  }
  for (const item of low.slice(0, 8)) {
    console.log(`    ${item.ratio}:1  fg rgb(${item.fg.join(",")}) on rgb(${item.bg.join(",")})  y=${item.y}  ${item.text}`);
  }
  failures += low.length;
}

await browser.close();

if (JSON_OUT) {
  const { writeFileSync } = await import("node:fs");
  writeFileSync(JSON_OUT, JSON.stringify({ floor: FLOOR, pages: perPage }, null, 2));
}

if (emptyPages.length > 0) {
  console.error(`[contrast] FAILED: no measurable text on ${emptyPages.join(", ")}`);
  process.exit(1);
}
if (failures > 0) {
  console.error(`[contrast] FAILED: ${failures} of ${measured} measured elements are below ${FLOOR}:1`);
  process.exit(1);
}
console.log(`[contrast] ok: ${measured} elements measured across ${PAGES.length} pages, none below ${FLOOR}:1`);
