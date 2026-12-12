import { chromium } from "playwright";
import { writeFileSync } from "node:fs";

const BASE = (process.argv[2] || "https://zikr.mediaofficial.workers.dev").replace(/\/$/, "");
const PAGE = process.argv[3] || "/en";
const WANT = (process.argv[4] || "").split("|").filter(Boolean);
const OUT = process.argv[5] || "/downloads/contrast-shots";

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

const found = await page.evaluate((want) => {
  const main = document.querySelector("#main-content") || document.body;
  const root = getComputedStyle(document.documentElement);
  const vars = {};
  for (const name of ["--color-brand-cream", "--color-brand-gold", "--surface-ink", "--surface-gold"]) {
    vars[name] = root.getPropertyValue(name).trim();
  }
  const out = [];
  let i = 0;
  for (const el of main.querySelectorAll("p,span,h1,h2,h3,li,a,button")) {
    if (el.children.length > 0) continue;
    const text = (el.textContent || "").trim();
    if (text.length < 8) continue;
    if (!want.some((w) => text.includes(w))) continue;
    el.setAttribute("data-diag", String(i));
    const cs = getComputedStyle(el);
    const parent = el.parentElement ? getComputedStyle(el.parentElement) : null;
    out.push({
      i: i++, text: text.slice(0, 70), tag: el.tagName,
      cls: el.getAttribute("class") || "",
      color: cs.color, font: cs.fontSize + "/" + cs.fontWeight,
      parentColor: parent?.color, parentBg: parent?.backgroundColor,
      sectionCls: el.closest("section")?.getAttribute("class") || "",
    });
  }
  return { vars, out };
}, WANT);

console.log("vars " + JSON.stringify(found.vars));
for (const item of found.out) {
  const locator = page.locator(`[data-diag="${item.i}"]`);
  const file = `${OUT}/${PAGE.replace(/\//g, "_")}-diag${item.i}.png`;
  try {
    writeFileSync(file, await locator.screenshot({ timeout: 10000 }));
  } catch (error) {
    console.log(`shot failed ${file}: ${error.message.split("\n")[0]}`);
  }
  console.log(`\n== "${item.text}" <${item.tag}>`);
  console.log(`   color=${item.color} font=${item.font} parentColor=${item.parentColor} parentBg=${item.parentBg}`);
  console.log(`   cls=${item.cls}`);
  console.log(`   section=${item.sectionCls.slice(0, 160)}`);
  console.log(`   ${file}`);
}
await browser.close();
