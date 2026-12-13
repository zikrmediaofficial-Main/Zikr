import { chromium } from "playwright";
const routes = process.argv.slice(2);
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "en" });
for (const route of routes) {
  const page = await ctx.newPage();
  await page.goto(`http://localhost:3100/en${route}`, { waitUntil: "networkidle", timeout: 90000 }).catch(() => {});
  await page.waitForTimeout(1500);
  const strings = await page.evaluate(() => {
    const out = [];
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walk.nextNode())) {
      const t = (node.textContent || "").trim();
      if (t && /[\u0600-\u06FF]/.test(t)) out.push(t.slice(0, 160));
    }
    return out;
  });
  const uniq = [...new Set(strings)];
  console.log(`== /en${route} : ${uniq.length} Arabic strings`);
  for (const s of uniq) console.log("   ", s);
  await page.close();
}
await browser.close();
