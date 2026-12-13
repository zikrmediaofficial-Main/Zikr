import { chromium } from "playwright";
const browser = await chromium.launch({ channel: "chrome", args: ["--no-sandbox"] });
const out = [];
for (const [w, h] of [[390, 844], [1280, 800]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: w < 500, hasTouch: w < 500 });
  const page = await ctx.newPage();
  await page.goto("http://localhost:3200/tiyar", { waitUntil: "networkidle" });
  await page.waitForTimeout(900);
  const ids = await page.evaluate(() => [...document.querySelectorAll("[data-card-id^='hadith-chain']")].map((e) => e.dataset.cardId));
  for (const id of ids) {
    await page.evaluate((cid) => {
      const el = document.querySelector(`[data-card-id="${cid}"]`);
      document.querySelector(".tiyar__stream").scrollTop = el.offsetTop;
    }, id);
    await page.waitForTimeout(400);
    await page.locator(`.card[data-card-id="${id}"] .card__chain-toggle`).click({ force: true });
    await page.waitForTimeout(400);
    out.push(await page.evaluate((cid) => {
      const p = document.querySelector(`.card[data-card-id="${cid}"] .card__chain`);
      return { w: window.innerWidth, id: cid, scrollH: p.scrollHeight, clientH: p.clientHeight, overflows: p.dataset.overflow };
    }, id));
    await page.locator(`.card[data-card-id="${id}"] .card__chain-toggle`).click({ force: true });
    await page.waitForTimeout(200);
  }
  await ctx.close();
}
console.log(JSON.stringify(out));
await browser.close();
