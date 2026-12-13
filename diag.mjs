import { chromium } from "playwright";
const browser = await chromium.launch({ channel: "chrome", args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.goto("http://localhost:3200/tiyar", { waitUntil: "networkidle" });
await page.waitForTimeout(800);
await page.evaluate(() => {
  const stream = document.querySelector(".tiyar__stream");
  const el = document.querySelector('[data-card-id="hadith-chain-muslim-102"]');
  stream.style.scrollSnapType = "none"; stream.scrollTop = el.offsetTop;
});
await page.waitForTimeout(800);
await page.click(".card__chain-toggle");
await page.waitForTimeout(800);
console.log(JSON.stringify(await page.evaluate(() => {
  const p = document.querySelector(".card__chain");
  const f = document.querySelector(".card__chain-fade");
  const w = document.querySelector(".card__chain-wrap");
  return {
    overflow: p?.dataset.overflow, atend: p?.dataset.atend,
    scrollH: p?.scrollHeight, clientH: p?.clientHeight,
    fadeDisplay: f ? getComputedStyle(f).display : "missing",
    wrapH: w?.getBoundingClientRect().height,
    panelBottom: Math.round(p.getBoundingClientRect().bottom),
  };
})));
await browser.close();
