// Settle one question: when the slice crop and the element's own screenshot disagree about
// the surface behind the text, which one is the surface a reader sees?
import { chromium } from "playwright";
import { PNG } from "pngjs";
import { writeFileSync } from "node:fs";

const BASE = (process.argv[2] || "https://zikr.mediaofficial.workers.dev").replace(/\/$/, "");
const PAGE = process.argv[3] || "/en";
const WANT = process.argv[4].split("|").filter(Boolean);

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
    const cs = getComputedStyle(el);
    if (cs.visibility === "hidden") continue;
    el.setAttribute("data-check", String(i));
    out.push({ i: i++, text: text.slice(0, 60), x: Math.round(rect.x), y: Math.round(rect.y + window.scrollY), w: Math.round(rect.width), h: Math.round(rect.height), color: cs.color });
  }
  return { scrollHeight: document.body.scrollHeight, items: out };
};

const dominant = (png) => {
  const counts = new Map();
  for (let row = 0; row < png.height; row++) for (let col = 0; col < png.width; col++) {
    const i = (png.width * row + col) << 2;
    const key = (png.data[i] << 16) | (png.data[i + 1] << 8) | png.data[i + 2];
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  let best = -1, bestKey = 0;
  for (const [key, count] of counts) if (count > best) { best = count; bestKey = key; }
  return { bg: [(bestKey >> 16) & 255, (bestKey >> 8) & 255, bestKey & 255], coverage: best / (png.width * png.height) };
};

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 390, height: 900 }, deviceScaleFactor: 2 });
const page = await context.newPage();
await page.goto(BASE + PAGE, { waitUntil: "load", timeout: 60000 });
await page.waitForLoadState("domcontentloaded").catch(() => {});
await page.waitForTimeout(400);
await page.evaluate(async () => {
  const step = Math.round(window.innerHeight * 0.9);
  for (let y = 0; y < document.body.scrollHeight; y += step) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); }
  window.scrollTo(0, 0);
});
await page.waitForTimeout(1500);
const collected = await page.evaluate(COLLECT);
console.log(`scrollHeight ${collected.scrollHeight}, ${collected.items.length} items`);

for (const item of collected.items) {
  if (!WANT.some((w) => item.text.includes(w))) continue;
  // Scroll so the element sits in the middle of the viewport, then crop it out of that slice.
  const target = Math.max(0, item.y - 400);
  await page.evaluate((y) => window.scrollTo(0, y), target);
  await page.waitForTimeout(300);
  const actual = await page.evaluate(() => window.scrollY);
  const slice = PNG.sync.read(await page.screenshot({ fullPage: false }));
  const relY = (item.y - actual) * 2;
  const relX = item.x * 2;
  const w = Math.min(item.w * 2, slice.width - relX);
  const h = Math.min(item.h * 2, slice.height - relY);
  const crop = new PNG({ width: w, height: h });
  for (let row = 0; row < h; row++) for (let col = 0; col < w; col++) {
    const si = ((relY + row) * slice.width + (relX + col)) << 2;
    const di = (row * w + col) << 2;
    crop.data[di] = slice.data[si]; crop.data[di + 1] = slice.data[si + 1]; crop.data[di + 2] = slice.data[si + 2]; crop.data[di + 3] = 255;
  }
  const sliceFile = `/downloads/contrast-shots/slice-${item.i}.png`;
  writeFileSync(sliceFile, PNG.sync.write(crop));
  let own = null, ownFile = null;
  try {
    const buf = await page.locator(`[data-check="${item.i}"]`).screenshot({ timeout: 8000 });
    own = PNG.sync.read(buf);
    ownFile = `/downloads/contrast-shots/own-${item.i}.png`;
    writeFileSync(ownFile, buf);
  } catch {}
  console.log(`\n"${item.text}" y=${item.y} color=${item.color} scrollY=${actual}`);
  console.log(`  slice crop ${sliceFile} dominant=${JSON.stringify(dominant(crop))}`);
  if (own) console.log(`  own shot   ${ownFile} dominant=${JSON.stringify(dominant(own))}`);
}
await browser.close();
