// Does the full-page screenshot line up with the element coordinates the sweep records?
// For a spread of elements: crop the recorded box out of the page screenshot, screenshot the
// element itself, and compare the dominant colour of each. A mismatch means every pixel ratio
// in that run measured a different part of the page than the element it names.
import { chromium } from "playwright";
import { PNG } from "pngjs";

const BASE = (process.argv[2] || "https://zikr.mediaofficial.workers.dev").replace(/\/$/, "");
const PAGE = process.argv[3] || "/en";

const COLLECT = () => {
  const main = document.querySelector("#main-content") || document.body;
  const out = [];
  let i = 0;
  for (const el of main.querySelectorAll("p,span,h1,h2,h3,li,a,button")) {
    if (el.children.length > 0) continue;
    const text = (el.textContent || "").trim();
    if (text.length < 8) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width < 24 || rect.height < 10) continue;
    if (getComputedStyle(el).visibility === "hidden") continue;
    el.setAttribute("data-check", String(i));
    out.push({ i: i++, text: text.slice(0, 40), x: Math.round(rect.x), y: Math.round(rect.y + window.scrollY), w: Math.round(rect.width), h: Math.round(rect.height) });
  }
  return { scrollHeight: document.body.scrollHeight, items: out };
};

const dominant = (png) => {
  const counts = new Map();
  for (let row = 0; row < png.height; row++) {
    for (let col = 0; col < png.width; col++) {
      const i = (png.width * row + col) << 2;
      const key = (png.data[i] << 16) | (png.data[i + 1] << 8) | png.data[i + 2];
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  let best = -1, bestKey = 0;
  for (const [key, count] of counts) if (count > best) { best = count; bestKey = key; }
  return [(bestKey >> 16) & 255, (bestKey >> 8) & 255, bestKey & 255];
};

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 390, height: 900 }, deviceScaleFactor: 1 });
const page = await context.newPage();
await page.goto(BASE + PAGE, { waitUntil: "load", timeout: 60000 });
await page.waitForLoadState("domcontentloaded").catch(() => {});
await page.waitForTimeout(400);
await page.evaluate(async () => {
  const step = Math.round(window.innerHeight * 0.9);
  for (let y = 0; y < document.body.scrollHeight; y += step) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); }
  window.scrollTo(0, 0);
});
let collected = await page.evaluate(COLLECT);
let stable = 0;
for (let i = 0; i < 10; i++) {
  await page.waitForTimeout(500);
  const next = await page.evaluate(COLLECT);
  stable = next.items.length === collected.items.length ? stable + 1 : 0;
  collected = next;
  if (stable >= 3) break;
}
const probe = Math.max(await page.evaluate(() => document.body.scrollHeight), collected.scrollHeight);
const height = Math.min(8000, Math.max(900, probe + 40));
await page.setViewportSize({ width: 390, height });
await page.waitForTimeout(600);
collected = await page.evaluate(COLLECT);
const pageShot = PNG.sync.read(await page.screenshot({ fullPage: false }));
console.log(`page screenshot ${pageShot.width}x${pageShot.height}, scrollHeight ${probe}, ${collected.items.length} items`);

const picks = [];
const n = collected.items.length;
for (const fraction of [0.02, 0.15, 0.35, 0.5, 0.65, 0.85, 0.97]) picks.push(collected.items[Math.min(n - 1, Math.floor(n * fraction))]);

for (const item of picks) {
  const cropPng = new PNG({ width: Math.max(1, item.w), height: Math.max(1, item.h) });
  const ok = item.x >= 0 && item.y >= 0 && item.x + item.w <= pageShot.width && item.y + item.h <= pageShot.height;
  if (ok) {
    for (let row = 0; row < cropPng.height; row++) {
      for (let col = 0; col < cropPng.width; col++) {
        const si = ((item.y + row) * pageShot.width + (item.x + col)) << 2;
        const di = (row * cropPng.width + col) << 2;
        cropPng.data[di] = pageShot.data[si];
        cropPng.data[di + 1] = pageShot.data[si + 1];
        cropPng.data[di + 2] = pageShot.data[si + 2];
        cropPng.data[di + 3] = 255;
      }
    }
  }
  let own = null;
  try {
    own = PNG.sync.read(await page.locator(`[data-check="${item.i}"]`).screenshot({ timeout: 8000 }));
  } catch (error) {
    own = null;
  }
  const fromPage = ok ? dominant(cropPng) : null;
  const fromOwn = own ? dominant(own) : null;
  const same = fromPage && fromOwn && fromPage.every((v, k) => Math.abs(v - fromOwn[k]) <= 6);
  console.log(`${same ? "MATCH " : "OFF   "} y=${item.y} "${item.text}" pageCrop=${JSON.stringify(fromPage)} element=${JSON.stringify(fromOwn)} ownSize=${own ? own.width + "x" + own.height : "n/a"}`);
}
await browser.close();
