#!/usr/bin/env node
/**
 * Live chrome guard.
 *
 * Four defects shipped on this site that no test could see, because each one only exists in
 * a rendered page: an install banner covering the bottom tab bar, Arabic chrome under an
 * English heading, a sign-in page declared Arabic while showing English, and a search page
 * that answers 200 with nothing on it. A deploy-time contrast sweep cannot catch any of
 * them, and a guard that only runs on a deploy that touches the page is not a guard for a
 * page nobody touched.
 *
 * So this runs on a schedule, against production, in one browser session and four page
 * loads - no assets, no retries, no crawling. The quota it spends is the reason it is this
 * small: a guard has to be cheaper than the defect it prevents.
 *
 * The default base is the Worker's own hostname, not the public domain: the public domain
 * sits behind Bot Fight Mode, which answers a runner with a challenge page, and a guard that
 * measures a challenge page reports clean while the site is broken (the nightly contrast job
 * learned that on its first attempt).
 *
 *   node scripts/verify-live-chrome.mjs                       # production
 *   node scripts/verify-live-chrome.mjs --base http://localhost:3100
 *
 * Exits 1 if any check fails. It fails the job, never the deploy.
 */
import { chromium } from "playwright";

function arg(name, fallback) {
  const i = process.argv.indexOf("--" + name);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const BASE = (arg("base", process.env.LIVE_BASE_URL ?? "https://zikr.mediaofficial.workers.dev")).replace(/\/$/, "");
const WIDTH = 390;
const HEIGHT = 844;
const ARABIC = /[\u0600-\u06FF]/;

const failures = [];
function check(name, ok, detail) {
  console.log(`${ok ? "ok  " : "FAIL"}  ${name}${detail ? ` - ${detail}` : ""}`);
  if (!ok) failures.push(`${name}${detail ? `: ${detail}` : ""}`);
}

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1 });
const page = await context.newPage();

// The install banner only mounts when the browser offers an install prompt, which a headless
// run never gets. Hand it a synthetic one so the banner renders and its geometry can be read.
await page.addInitScript(() => {
  const fire = () => {
    const event = new Event("beforeinstallprompt");
    event.prompt = async () => {};
    event.userChoice = Promise.resolve({ outcome: "dismissed" });
    window.dispatchEvent(event);
  };
  setTimeout(fire, 400);
  setTimeout(fire, 1200);
});

async function goto(path) {
  await page.goto(BASE + path, { waitUntil: "domcontentloaded", timeout: 45_000 });
  await page.waitForTimeout(1500);
}

try {
  // 1. The install banner must sit above the bottom tab bar, not over it.
  await goto("/kids");
  const banner = await page.evaluate(() => {
    const bar = document.querySelector("[data-mobile-nav]");
    const prompt = document.querySelector("[data-install-prompt]");
    if (!bar || !prompt) return { bar: bar?.getBoundingClientRect().top ?? null, banner: prompt ? prompt.getBoundingClientRect().bottom : null };
    return { bar: Math.round(bar.getBoundingClientRect().top), banner: Math.round(prompt.getBoundingClientRect().bottom) };
  });
  if (banner.banner === null || banner.bar === null) {
    console.log("skip  install banner: not rendered in this run (banner " + banner.banner + ", bar " + banner.bar + ")");
  } else {
    check("install banner clears the tab bar", banner.banner <= banner.bar, `banner bottom ${banner.banner}, tab bar top ${banner.bar}`);
  }

  // 2. An English page must declare English, and its content guide must not be Arabic chrome.
  await goto("/en/kids/games");
  const english = await page.evaluate(() => {
    const root = document.documentElement;
    // The content guide is the section ContentGuide renders, and it labels itself: matching on
    // "the first section with an h2" picked the games index instead, which would have passed
    // this check while the guide underneath it stayed Arabic.
    const guide = document.querySelector('section[aria-labelledby="content-guide-title"]');
    const heading = guide?.querySelector("h2")?.textContent?.trim() ?? "";
    return { lang: root.lang, dir: root.dir, heading, guideDir: guide?.getAttribute("dir") ?? null, guideLang: guide?.getAttribute("lang") ?? null };
  });
  check("/en/kids/games declares lang=en", english.lang === "en", `lang=${english.lang} dir=${english.dir}`);
  check("/en/kids/games guide heading is English", !ARABIC.test(english.heading), `heading "${english.heading}"`);
  check("/en/kids/games guide is not declared Arabic", english.guideLang !== "ar" && english.guideDir !== "rtl", `lang=${english.guideLang} dir=${english.guideDir}`);

  // 3. Signing in from an English page lands on an English document that carries the locale.
  // /en/favorites redirects to the login page, and reading the document mid-redirect destroys
  // the execution context; wait for the login URL to settle first.
  await page.goto(BASE + "/en/favorites", { waitUntil: "domcontentloaded", timeout: 45_000 });
  await page.waitForURL(/\/auth\/login/, { timeout: 20_000 }).catch(() => {});
  await page.waitForTimeout(2500);
  const login = await page.evaluate(() => ({ url: location.href, lang: document.documentElement.lang, dir: document.documentElement.dir, title: document.title }));
  check("sign-in keeps the locale in next", /\/auth\/login\?/.test(login.url) && /next=%2Fen%2F|next=\/en\//.test(login.url), login.url);
  check("English sign-in page declares lang=en", login.lang === "en", `lang=${login.lang} dir=${login.dir} title="${login.title}"`);

  // 4. A search that cannot match anything must say so instead of rendering a blank page.
  await goto("/search?q=zzzqqqxx");
  const search = await page.evaluate(() => {
    const main = document.querySelector("#main-content") || document.body;
    const text = (main.innerText || "").replace(/\s+/g, " ");
    return { len: text.length, empty: /لا توجد نتائج|No results for/.test(text), text: text.slice(0, 160) };
  });
  check("empty search states it has no results", search.empty, `page text ${search.len} chars: "${search.text}"`);
} catch (error) {
  failures.push(`the guard itself broke: ${error.message}`);
  console.error(error);
} finally {
  await browser.close();
}

if (failures.length) {
  console.error(`\n${failures.length} live chrome check(s) failed:`);
  for (const f of failures) console.error(" - " + f);
  process.exit(1);
}
console.log("\nall live chrome checks passed");
