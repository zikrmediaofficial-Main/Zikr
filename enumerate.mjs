import { chromium } from "playwright";
import { PNG } from "pngjs";
import { measureElement } from "./scripts/contrast-pixels.mjs";

const BASE = (process.argv[2] || "https://zikr.mediaofficial.workers.dev").replace(/\/$/, "");
const PAGES = (process.argv[3] || "/en").split(",");
const FLOOR = 4.5;

const COLLECT = () => {
  const main = document.querySelector("#main-content") || document.body;
  const canvas = document.createElement("canvas");
  canvas.width = 1; canvas.height = 1;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const toRgba = (css) => {
    try {
      ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = "#000"; ctx.fillStyle = css; ctx.fillRect(0, 0, 1, 1);
      const d = ctx.getImageData(0, 0, 1, 1).data;
      return [d[0], d[1], d[2], Math.round((d[3] / 255) * 100) / 100];
    } catch { return null; }
  };
  const labelOf = (section) => {
    if (!section) return "(page)";
    if (section.id) return "#" + section.id;
    const h = section.querySelector("h1,h2,h3");
    return ((h?.textContent || "").trim() || section.getAttribute("aria-label") || "section").slice(0, 36);
  };
  const out = [];
  for (const el of main.querySelectorAll("p,span,h1,h2,h3,li,a,button")) {
    if (el.children.length > 0) continue;
    const text = (el.textContent || "").trim();
    if (text.length < 8) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width < 24 || rect.height < 10) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === "hidden") continue;
    const section = el.closest("section");
    out.push({
      text: text.slice(0, 50), x: Math.round(rect.x), y: Math.round(rect.y + window.scrollY),
      w: Math.round(rect.width), h: Math.round(rect.height), color: toRgba(cs.color),
      section: labelOf(section),
      onDark: !!el.closest(".on-dark"),
      cls: (el.getAttribute("class") || "").slice(0, 90),
      secCls: (section?.getAttribute("class") || "").slice(0, 120),
    });
  }
  return { scrollHeight: document.body.scrollHeight, items: out };
};

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 390, height: 900 }, deviceScaleFactor: 1 });
const page = await context.newPage();
for (const path of PAGES) {
  await page.goto(BASE + path, { waitUntil: "load", timeout: 60000 });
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
  await page.setViewportSize({ width: 390, height: Math.min(8000, Math.max(900, probe + 40)) });
  await page.waitForTimeout(600);
  collected = await page.evaluate(COLLECT);
  const png = PNG.sync.read(await page.screenshot({ fullPage: false }));
  const rows = [];
  for (const item of collected.items) {
    const sample = measureElement(png, item, item.color);
    if (!sample) continue;
    const bad = sample.ratio < FLOOR || sample.pixelRatio < FLOOR;
    if (!bad) continue;
    rows.push({ item, sample });
  }
  rows.sort((a, b) => a.sample.ratio - b.sample.ratio);
  console.log(`\n===== ${path}: ${collected.items.length} elements, ${rows.length} flagged by either method`);
  for (const { item, sample } of rows) {
    const flag = sample.ratio < FLOOR && sample.pixelRatio < FLOOR ? "BOTH"
      : sample.ratio < FLOOR ? "ink " : "pixels";
    console.log(`${flag.padEnd(6)} ${sample.ratio.toFixed(2)}/${sample.pixelRatio.toFixed(2)} onDark=${item.onDark} [${item.section}] "${item.text}"`);
    console.log(`       cls=${item.cls}`);
    if (!item.onDark) console.log(`       section=${item.secCls}`);
  }
}
await browser.close();
