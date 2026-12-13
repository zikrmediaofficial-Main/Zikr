import { chromium } from "playwright";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
await page.goto("http://localhost:3123/", { waitUntil: "domcontentloaded", timeout: 90000 });
await page.waitForTimeout(2000);
await page.locator("footer button[aria-controls='footer-groups']").click();
await page.waitForTimeout(400);
await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
await page.waitForTimeout(900);
const out = await page.evaluate(() => {
  const nav = document.querySelector("[data-mobile-nav]");
  const apk = document.querySelector("footer a[href='/api/download/android']");
  const details = document.querySelector("footer a[href='/platform#android-download']");
  const r = (el) => { const b = el.getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom), left: Math.round(b.left), right: Math.round(b.right), h: Math.round(b.height) }; };
  return {
    scrollY: Math.round(window.scrollY),
    docH: document.documentElement.scrollHeight,
    vh: window.innerHeight,
    atBottom: Math.abs(window.scrollY + window.innerHeight - document.documentElement.scrollHeight) <= 2,
    nav: nav ? r(nav) : null,
    apk: apk ? r(apk) : null,
    details: details ? r(details) : null,
  };
});
console.log(JSON.stringify(out, null, 1));
await page.screenshot({ path: "/downloads/footer-390-bottom-open.png" });
await browser.close();
