import { chromium } from "playwright";
const browser = await chromium.launch({ channel: "chrome", args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.goto("http://localhost:3200/tiyar", { waitUntil: "networkidle" });
await page.waitForTimeout(900);
const ids = await page.evaluate(() => [...document.querySelectorAll("[data-card-id^='hadith-chain']")].map((e) => e.dataset.cardId));
async function align(id) {
  for (let i = 0; i < 4; i++) {
    const top = await page.evaluate((cid) => {
      const el = document.querySelector(`[data-card-id="${cid}"]`);
      const stream = document.querySelector(".tiyar__stream");
      return el.getBoundingClientRect().top - stream.getBoundingClientRect().top;
    }, id);
    if (Math.abs(top) < 2) break;
    await page.evaluate((d) => { document.querySelector(".tiyar__stream").scrollTop += d; }, top);
    await page.waitForTimeout(500);
  }
}
const out = [];
for (const id of ids) {
  await align(id);
  await page.click(".card__chain-toggle");
  await page.waitForTimeout(500);
  out.push(await page.evaluate((cid) => {
    const p = document.querySelector(".card__chain");
    const card = document.querySelector(`[data-card-id="${cid}"]`);
    return { id: cid, scrollH: p.scrollHeight, clientH: p.clientHeight, overflows: p.dataset.overflow, cardBottom: Math.round(card.getBoundingClientRect().bottom), viewport: window.innerHeight };
  }, id));
  if (id === "hadith-chain-ahmad-113" || id === "hadith-chain-muslim-102") {
    await page.screenshot({ path: `/downloads/feed/chain-${id}.png` });
  }
  await page.click(".card__chain-toggle");
  await page.waitForTimeout(300);
}
console.log(JSON.stringify(out, null, 1));
await browser.close();
