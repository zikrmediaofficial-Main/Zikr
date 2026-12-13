import { chromium } from "playwright";
const browser = await chromium.launch({ channel: "chrome", args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
await page.goto("http://localhost:3300/tiyar", { waitUntil: "networkidle" });
await page.waitForTimeout(1000);
for (let i = 0; i < 6; i++) {
  const delta = await page.evaluate(() => {
    const el = document.querySelector('[data-card-id="battle-badr"]');
    const stream = document.querySelector(".tiyar__stream");
    return el.getBoundingClientRect().top - stream.getBoundingClientRect().top;
  });
  if (Math.abs(delta) < 1.5) break;
  await page.evaluate((d) => { document.querySelector(".tiyar__stream").scrollTop += d; }, delta);
  await page.waitForTimeout(500);
}
await page.waitForTimeout(900);
const aligned = await page.evaluate(() => {
  const el = document.querySelector('[data-card-id="battle-badr"]');
  const stream = document.querySelector(".tiyar__stream");
  return { cardTop: Math.round(el.getBoundingClientRect().top), streamTop: Math.round(stream.getBoundingClientRect().top), cardH: Math.round(el.getBoundingClientRect().height), streamH: stream.clientHeight };
});
console.log("aligned", JSON.stringify(aligned));
await page.screenshot({ path: "/downloads/feed/tiyar-scene-1280.png" });
// measure the column and the art at desktop width
const m = await page.evaluate(() => {
  const card = document.querySelector('[data-card-id="battle-badr"]');
  const bg = card.querySelector(".card__bg");
  const body = card.querySelector(".card__body > *");
  const script = card.querySelector(".card__script");
  const r = (el) => (el ? el.getBoundingClientRect() : null);
  const b = r(bg), c = r(body), s = r(script);
  return {
    art: b && { w: Math.round(b.width), h: Math.round(b.height) },
    column: c && Math.round(c.width),
    copyWidth: s && Math.round(s.width),
    fontSize: getComputedStyle(script).fontSize,
  };
});
console.log(JSON.stringify(m));
await browser.close();
