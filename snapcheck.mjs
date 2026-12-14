import { chromium } from "playwright";
const browser = await chromium.launch({ channel: "chrome", args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.goto("http://localhost:3200/tiyar", { waitUntil: "networkidle" });
await page.waitForTimeout(800);
const read = () => page.evaluate(() => {
  const stream = document.querySelector(".tiyar__stream");
  const cards = [...document.querySelectorAll(".card")];
  const top = cards.map((c) => ({ id: c.dataset.cardId, top: Math.round(c.getBoundingClientRect().top) }));
  const atTop = top.filter((t) => Math.abs(t.top) < 4).map((t) => t.id);
  return { scrollTop: Math.round(stream.scrollTop), clientHeight: stream.clientHeight, cardHeight: Math.round(cards[0].getBoundingClientRect().height), total: cards.length, atTop: atTop[0] ?? null, order: top.slice(0, 4) };
});
console.log("start", JSON.stringify(await read()));
for (let i = 1; i <= 3; i++) {
  await page.evaluate(() => { const s = document.querySelector(".tiyar__stream"); s.scrollBy({ top: s.clientHeight }); });
  await page.waitForTimeout(800);
  console.log(`snap ${i}`, JSON.stringify(await read()));
}
await browser.close();
