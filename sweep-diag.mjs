import { chromium } from "playwright";
import { PNG } from "pngjs";
import { writeFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { measureBox, contrastRatio } from "./scripts/contrast-pixels.mjs";

const BASE = (process.argv[2] || "https://zikr.mediaofficial.workers.dev").replace(/\/$/, "");
const PAGES = (process.argv[3] || "/en").split(",");
const FLOOR = Number(process.argv[4] || "4.5");
const WIDTH = 390;
const OUT = process.argv[5] || "/downloads/contrast-shots";

const COLLECT = () => {
  const main = document.querySelector("#main-content") || document.body;
  const out = [];
  for (const el of main.querySelectorAll("p,span,h1,h2,h3,li,a,button")) {
    if (el.children.length > 0) continue;
    const text = (el.textContent || "").trim();
    if (text.length < 8) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width < 24 || rect.height < 10) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === "hidden") continue;
    let par = el.parentElement;
    let parBg = null;
    let hops = 0;
    while (par && hops < 8) {
      const pcs = getComputedStyle(par);
      if (pcs.backgroundColor && !/rgba\(0, 0, 0, 0\)|transparent/.test(pcs.backgroundColor)) { parBg = pcs.backgroundColor; break; }
      par = par.parentElement; hops++;
    }
    out.push({
      text: text.slice(0, 60),
      x: Math.round(rect.x), y: Math.round(rect.y + window.scrollY),
      w: Math.round(rect.width), h: Math.round(rect.height),
      color: cs.color, ownBg: cs.backgroundColor, nearestBg: parBg,
      font: cs.fontSize + "/" + cs.fontWeight,
      html: el.outerHTML.slice(0, 260),
      svg: el.querySelectorAll("svg,img").length,
    });
  }
  return { scrollHeight: document.body.scrollHeight, items: out };
};

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: WIDTH, height: 900 }, deviceScaleFactor: 1 });
const page = await context.newPage();
const parse = (s) => (s.match(/\d+/g) || []).slice(0, 3).map(Number);

for (const path of PAGES) {
  await page.goto(BASE + path, { waitUntil: "load", timeout: 60000 });
  await page.waitForLoadState("domcontentloaded").catch(() => {});
  await page.waitForTimeout(400);
  const early = await page.evaluate(COLLECT);
  if (early.items.length < 30) await page.evaluate(async () => {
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
  await page.setViewportSize({ width: WIDTH, height: Math.min(8000, Math.max(900, probe + 40)) });
  await page.waitForTimeout(600);
  collected = await page.evaluate(COLLECT);
  const png = PNG.sync.read(await page.screenshot({ fullPage: false }));

  console.log(`== ${path}: ${collected.items.length} elements`);
  const low = [];
  for (const item of collected.items) {
    const sample = measureBox(png, item);
    if (!sample) continue;
    const own = parse(item.ownBg);
    const near = parse(item.nearestBg || "");
    const computedPair = own.length === 3 ? contrastRatio(parse(item.color), own)
      : near.length === 3 ? contrastRatio(parse(item.color), near) : null;
    if (sample.ratio < FLOOR) low.push({ item, sample, computedPair, verdict: computedPair === null ? "?" : computedPair.toFixed(2) });
  }
  low.sort((a, b) => a.sample.ratio - b.sample.ratio);
  for (const { item, sample, computedPair, verdict } of low) {
    console.log(`\n-- pixels ${sample.ratio.toFixed(2)}:1 fg rgb(${sample.fg}) on rgb(${sample.bg}) | computed pair ${verdict}:1 | y=${item.y}`);
    console.log(`   color=${item.color} ownBg=${item.ownBg} nearestBg=${item.nearestBg} font=${item.font} svg=${item.svg}`);
    console.log(`   "${item.text}"`);
    console.log(`   ${item.html}`);
    const crop = { x: Math.max(0, item.x - 4), y: Math.max(0, item.y - 4), w: Math.min(item.w + 8, 390), h: item.h + 8 };
    const file = `${OUT}/${path.replace(/\//g, "_")}-y${item.y}.png`;
    writeFileSync(file, PNG.sync.write(png, { width: png.width, height: png.height }));
    console.log(`   shot ${file} crop ${JSON.stringify(crop)}`);
  }

  try {
    const axe = await new AxeBuilder({ page }).withRules(["color-contrast"]).analyze();
    const nodes = axe.violations.flatMap((v) => v.nodes);
    console.log(`\n== axe color-contrast violations on ${path}: ${nodes.length}`);
    for (const n of nodes) {
      console.log(`   ${JSON.stringify(n.target)} :: ${(n.html || "").slice(0, 200)}`);
      console.log(`     ${(n.failureSummary || "").replace(/\n/g, " | ")}`);
    }
    const inc = axe.incomplete.flatMap((i) => i.nodes);
    console.log(`== axe incomplete: ${inc.length} :: ${inc.map((n) => JSON.stringify(n.target)).slice(0, 12).join(", ")}`);
  } catch (e) {
    console.log("axe error " + e.message);
  }
}
await browser.close();
