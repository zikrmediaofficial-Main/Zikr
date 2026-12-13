import { chromium } from "playwright";
const browser = await chromium.launch({ channel: "chrome", args: ["--no-sandbox"] });
async function open(path, locale) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale });
  const page = await ctx.newPage();
  await page.goto("http://localhost:3200" + path, { waitUntil: "networkidle" });
  await page.waitForTimeout(900);
  return { ctx, page };
}
async function goTo(page, id) {
  await page.evaluate((cardId) => {
    const stream = document.querySelector(".tiyar__stream");
    const el = document.querySelector(`[data-card-id="${cardId}"]`);
    if (!stream || !el) return;
    stream.style.scrollSnapType = "none";
    stream.scrollTop = el.offsetTop;
    requestAnimationFrame(() => { stream.style.scrollSnapType = ""; });
  }, id);
  await page.waitForTimeout(1200);
}
const a = await open("/tiyar", "ar");
await goTo(a.page, "hadith-chain-muslim-102");
await a.page.screenshot({ path: "/downloads/feed/tiyar-hadith-390.png" });
await a.page.click('.card__chain-toggle');
await a.page.waitForTimeout(600);
await a.page.screenshot({ path: "/downloads/feed/tiyar-hadith-chain-open-390.png" });
await goTo(a.page, "seerah-before-the-call");
await a.page.screenshot({ path: "/downloads/feed/tiyar-seerah-390.png" });
await goTo(a.page, "battle-badr");
await a.page.screenshot({ path: "/downloads/feed/tiyar-battle-390.png" });
await a.ctx.close();
const b = await open("/en/tiyar", "en");
await b.page.screenshot({ path: "/downloads/feed/tiyar-en-390.png" });
await b.ctx.close();
await browser.close();
console.log("shots done");
