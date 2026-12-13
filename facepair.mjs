import { chromium } from "playwright";
const browser = await chromium.launch({ channel: "chrome", args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.goto("http://localhost:3200/tiyar", { waitUntil: "networkidle" });
await page.waitForTimeout(1200);
await page.screenshot({ path: "/downloads/feed/face-scheherazade-390.png" });
await page.addStyleTag({ content: `
  @font-face {
    font-family: "NaskhCompare";
    src: url("/fonts/NotoNaskhArabic-Regular.ttf") format("truetype");
    font-display: block;
  }
  .card__script, .card__ayah-end, .card__question, .card__title-scene {
    font-family: "NaskhCompare", "Noto Naskh Arabic", serif !important;
  }
` });
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(1500);
await page.screenshot({ path: "/downloads/feed/face-naskh-390.png" });
const size = await page.evaluate(() => {
  const el = document.querySelector(".card__script");
  const cs = getComputedStyle(el);
  return { font: cs.fontFamily, size: cs.fontSize, weight: cs.fontWeight, lineHeight: cs.lineHeight };
});
console.log(JSON.stringify(size));
await browser.close();
