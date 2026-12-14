import { chromium } from "playwright";

const url = process.argv[2] ?? "https://zikrmediaofficial.dpdns.org/platform";
const out = process.argv[3] ?? "/downloads/android-notice-390.png";

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  locale: "ar",
});
const page = await context.newPage();
await page.goto(url, { waitUntil: "networkidle", timeout: 60000 });

// The card mounts its version block after hydration; the notice itself is static.
const section = page.locator("#android-download");
await section.waitFor({ state: "visible", timeout: 30000 });
await page.waitForTimeout(1500);

const metrics = await page.evaluate(() => {
  const section = document.querySelector("#android-download");
  const notice = section?.querySelector("div[dir]");
  const apk = [...(section?.querySelectorAll("a") ?? [])].find((a) => (a.textContent ?? "").includes("APK"));
  const rect = (el) => (el ? el.getBoundingClientRect() : null);
  const r = rect(notice);
  const a = rect(apk);
  return {
    viewportWidth: window.innerWidth,
    documentScrollWidth: document.documentElement.scrollWidth,
    horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
    noticeTop: r ? Math.round(r.top + window.scrollY) : null,
    noticeHeight: r ? Math.round(r.height) : null,
    apkTop: a ? Math.round(a.top + window.scrollY) : null,
    noticeBeforeApk: r && a ? r.top < a.top : null,
    noticeText: notice ? notice.innerText.replace(/\s+/g, " ").trim() : null,
    dir: notice ? notice.getAttribute("dir") : null,
  };
});

await section.scrollIntoViewIfNeeded();
await page.waitForTimeout(400);
await section.screenshot({ path: out });
console.log(JSON.stringify(metrics, null, 2));
await browser.close();
