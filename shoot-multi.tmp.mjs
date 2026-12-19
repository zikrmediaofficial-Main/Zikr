import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const cookies = JSON.parse(readFileSync("/tmp/cookies.json", "utf8"));
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
await context.addCookies(cookies);
const page = await context.newPage();
const pages = [["/admin", "a9-dashboard"], ["/admin/notes", "a9-notes"], ["/admin/audit", "a9-audit"]];
for (const [path, name] of pages) {
  await page.goto("http://localhost:3000" + path, { waitUntil: "domcontentloaded", timeout: 120000 });
  await page.waitForTimeout(2500);
  const head = (await page.innerText("body")).slice(0, 120).replace(/\s+/g, " ");
  const hasPublicHeader = await page.evaluate(() => Boolean(document.querySelector('nav[aria-label="القائمة الرئيسية"]')));
  const paper = await page.evaluate(() => getComputedStyle(document.querySelector(".admin-surface")).backgroundColor);
  console.log(name, "| publicHeader:", hasPublicHeader, "| surface:", paper, "|", head.slice(0, 60));
  await page.screenshot({ path: `/downloads/frames/${name}.png` });
}
await browser.close();
