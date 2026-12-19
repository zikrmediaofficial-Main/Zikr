import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const cookies = JSON.parse(readFileSync("/tmp/cookies.json", "utf8"));
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const context = await browser.newContext({ viewport: { width: 1440, height: 1400 }, deviceScaleFactor: 1 });
await context.addCookies(cookies);
const page = await context.newPage();
for (const [path, name] of [["/admin/free-tier", "c1-free-tier"], ["/admin/occasions", "c2-occasions"]]) {
  await page.goto("http://localhost:3000" + path, { waitUntil: "domcontentloaded", timeout: 120000 });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `/downloads/frames/${name}.png` });
  console.log(name, "ok");
}
await browser.close();
