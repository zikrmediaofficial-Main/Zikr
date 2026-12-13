import { chromium } from "playwright";
const browser = await chromium.launch({ channel: "chrome", args: ["--no-sandbox"] });
const out = {};
for (const [w, h, name] of [[1280, 800, "scene-1280"], [390, 844, "scene-390"]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: w < 500 ? 2 : 1, isMobile: w < 500, hasTouch: w < 500 });
  const page = await ctx.newPage();
  await page.goto("http://localhost:3300/tiyar", { waitUntil: "networkidle" });
  await page.waitForTimeout(900);
  for (let i = 0; i < 6; i++) {
    const delta = await page.evaluate(() => {
      const el = document.querySelector('[data-card-id="battle-badr"]');
      const stream = document.querySelector(".tiyar__stream");
      return el.getBoundingClientRect().top - stream.getBoundingClientRect().top;
    });
    if (Math.abs(delta) < 1.5) break;
    await page.evaluate((d) => { document.querySelector(".tiyar__stream").scrollTop += d; }, delta);
    await page.waitForTimeout(400);
  }
  await page.waitForTimeout(900);
  await page.screenshot({ path: "/downloads/feed/tiyar-" + name + ".png" });
  out[name] = await page.evaluate(() => {
    const card = document.querySelector('[data-card-id="battle-badr"]');
    const rects = (sel) => [...card.querySelectorAll(sel)].flatMap((el) => [...el.getClientRects()]);
    const box = (r) => ({ l: Math.round(r.left), r: Math.round(r.right), c: Math.round((r.left + r.right) / 2) });
    const bar = document.querySelector(".tiyar__bar");
    const nm = bar.querySelector(".tiyar__name").getBoundingClientRect();
    const chips = bar.querySelector(".tiyar__chips").getBoundingClientRect();
    const body = card.querySelector(".card__body > *").getBoundingClientRect();
    return {
      viewport: window.innerWidth,
      title: rects(".card__title-scene").map(box),
      body: rects(".card__script").map(box),
      ribbon: box(card.querySelector(".card__ribbon").getBoundingClientRect()),
      headerName: { l: Math.round(nm.left), r: Math.round(nm.right) },
      headerChips: { l: Math.round(chips.left), r: Math.round(chips.right) },
      column: { l: Math.round(body.left), r: Math.round(body.right) },
    };
  });
  await ctx.close();
}
console.log(JSON.stringify(out, null, 1));
await browser.close();
