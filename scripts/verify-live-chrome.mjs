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
 * The default base is the canonical public host, and every request carries the CI header the
 * zone's custom ruleset skips on. The workers.dev mirror this used to measure was turned off,
 * and a guard pointed at a host that no longer serves the app measures a 404: the nightly
 * contrast job once reported four elements on every page and called them clean. A base that
 * does not serve the app is a failed check, never a quiet pass.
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

const BASE = (arg("base", process.env.LIVE_BASE_URL ?? "https://zikrmediaofficial.dpdns.org")).replace(/\/$/, "");
const WIDTH = 390;
const HEIGHT = 844;
const ARABIC = /[\u0600-\u06FF]/;

/**
 * The canonical host is the only host now: the workers.dev mirror was turned off, so the old
 * default measured a 404 and reported it as a page that did not render (or, worse, as clean).
 * The zone challenges scripted clients, so every request carries the header its custom
 * ruleset skips on. Without the token the guard still runs, and fails loudly on the challenge
 * page rather than pretending to have measured the site.
 */
const CI_HEADER = "x-zikr-ci-smoke";
const CI_TOKEN = process.env.ZIKR_CI_SMOKE_TOKEN ?? "";
if (!CI_TOKEN && !/^http:\/\/(localhost|127\.0\.0\.1)/.test(BASE)) {
  console.warn(`warn  ZIKR_CI_SMOKE_TOKEN is not set; ${BASE} will answer with a challenge page`);
}

const failures = [];
function check(name, ok, detail) {
  console.log(`${ok ? "ok  " : "FAIL"}  ${name}${detail ? ` - ${detail}` : ""}`);
  if (!ok) failures.push(`${name}${detail ? `: ${detail}` : ""}`);
}

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: WIDTH, height: HEIGHT },
  deviceScaleFactor: 1,
  ...(CI_TOKEN ? { extraHTTPHeaders: { [CI_HEADER]: CI_TOKEN } } : {}),
});
const page = await context.newPage();

// The install banner only mounts when the browser offers an install prompt, which a headless
// run never gets. Hand it a synthetic one so the banner renders and its geometry can be read.
// The component attaches its listener after hydration, which on a cold production page can
// take longer than a single dispatch, so keep offering the event until it takes.
await page.addInitScript(() => {
  try { window.localStorage.removeItem("zikr_install_dismissed"); } catch {}
  const fire = () => {
    const event = new Event("beforeinstallprompt", { cancelable: true });
    event.prompt = async () => {};
    event.userChoice = Promise.resolve({ outcome: "dismissed" });
    window.dispatchEvent(event);
  };
  let tries = 0;
  const timer = setInterval(() => { fire(); if (++tries > 24) clearInterval(timer); }, 400);
});

/**
 * A page that did not render is not a page that failed the check. Cloudflare's "Worker
 * exceeded resource limits" page and its challenge page both arrive with a 200 and their own
 * <html lang>, which turned two real checks into nonsense verdicts on the first run
 * ("lang=en-US dir=" for a page that never loaded). Report it as a page that did not render,
 * so the job fails with a message someone can act on instead of a false defect.
 */
async function pageProblem() {
  const title = await page.title().catch(() => "");
  if (/Worker exceeded resource limits|Just a moment|Access denied|Error 10\d\d/i.test(title)) return title;
  return null;
}

async function goto(path) {
  await page.goto(BASE + path, { waitUntil: "domcontentloaded", timeout: 45_000 });
  await page.waitForTimeout(1500);
}

try {
  // 1. The install banner must sit above the bottom tab bar, not over it.
  await goto("/kids");
  await page.waitForSelector("[data-install-prompt]", { timeout: 12_000 }).catch(() => {});
  const banner = await page.evaluate(() => {
    const bar = document.querySelector("[data-mobile-nav]");
    const prompt = document.querySelector("[data-install-prompt]");
    const reserved = parseFloat(getComputedStyle(document.body).paddingBottom) || 0;
    return {
      bar: bar ? Math.round(bar.getBoundingClientRect().top) : null,
      banner: prompt ? Math.round(prompt.getBoundingClientRect().bottom) : null,
      bannerHeight: prompt ? Math.round(prompt.getBoundingClientRect().height) : null,
      reserved: Math.round(reserved),
    };
  });
  // The bar publishes its own height, and the banner's offset is a read of that property. This
  // check does not need the install event, so unlike the geometry check below it judges the
  // contract every run rather than skipping when the banner never mounts.
  const published = await page.evaluate(() => {
    const bar = document.querySelector("[data-mobile-nav]");
    const raw = getComputedStyle(document.documentElement).getPropertyValue("--zikr-mobile-nav-h").trim();
    return { bar: bar ? Math.round(bar.getBoundingClientRect().height) : null, raw, value: Number.parseFloat(raw) };
  });
  check(
    "the tab bar publishes its height",
    published.bar !== null && Number.isFinite(published.value) && Math.abs(published.value - published.bar) <= 1,
    `--zikr-mobile-nav-h is "${published.raw}" for a ${published.bar}px bar`,
  );

  if (banner.banner === null || banner.bar === null) {
    // Not a pass: the banner never mounted, so its geometry was not judged. The reserved
    // space on the body is the component's other half of the contract and is only written
    // while the banner is up, so there is nothing to read here either.
    console.log(`skip  install banner: never mounted in this run (tab bar top ${banner.bar}, reserved ${banner.reserved}px)`);
  } else {
    check("install banner clears the tab bar", banner.banner <= banner.bar, `banner bottom ${banner.banner}, tab bar top ${banner.bar}`);
    check(
      "the page reserves the banner's height",
      banner.reserved >= banner.bannerHeight,
      `body padding-bottom ${banner.reserved}px for a ${banner.bannerHeight}px banner`,
    );
  }

  // 2. An English page must declare English, and its content guide must not be Arabic chrome.
  await goto("/en/kids/games");
  const guideProblem = await pageProblem();
  const english = guideProblem ? null : await page.evaluate(() => {
    const root = document.documentElement;
    // The content guide is the section ContentGuide renders, and it labels itself: matching on
    // "the first section with an h2" picked the games index instead, which would have passed
    // this check while the guide underneath it stayed Arabic.
    const guide = document.querySelector('section[aria-labelledby="content-guide-title"]');
    const heading = guide?.querySelector("h2")?.textContent?.trim() ?? "";
    return { lang: root.lang, dir: root.dir, heading, guideDir: guide?.getAttribute("dir") ?? null, guideLang: guide?.getAttribute("lang") ?? null };
  });
  if (!english) {
    check("/en/kids/games rendered", false, `the page did not render: "${guideProblem}"`);
  } else {
    check("/en/kids/games declares lang=en", english.lang === "en", `lang=${english.lang} dir=${english.dir}`);
    check("/en/kids/games guide heading is English", !ARABIC.test(english.heading), `heading "${english.heading}"`);
    check("/en/kids/games guide is not declared Arabic", english.guideLang !== "ar" && english.guideDir !== "rtl", `lang=${english.guideLang} dir=${english.guideDir}`);
  }

  // 3. Signing in from an English page lands on an English document that carries the locale.
  // /en/favorites redirects to the login page, and reading the document mid-redirect destroys
  // the execution context; wait for the login URL to settle first.
  await page.goto(BASE + "/en/favorites", { waitUntil: "domcontentloaded", timeout: 45_000 });
  await page.waitForURL(/\/auth\/login/, { timeout: 20_000 }).catch(() => {});
  await page.waitForTimeout(2500);
  const loginProblem = await pageProblem();
  const login = loginProblem ? null : await page.evaluate(() => ({ url: location.href, lang: document.documentElement.lang, dir: document.documentElement.dir, title: document.title }));
  if (!login) {
    check("the sign-in page rendered", false, `the page did not render: "${loginProblem}"`);
  } else {
    check("sign-in keeps the locale in next", /\/auth\/login\?/.test(login.url) && /next=%2Fen%2F|next=\/en\//.test(login.url), login.url);
    check("English sign-in page declares lang=en", login.lang === "en", `lang=${login.lang} dir=${login.dir} title="${login.title}"`);
  }

  // 3b. The English sign-in route has to exist. It did not: /en/auth/login answered 404, and
  // the language switcher offered exactly that URL. A guard that only checked the Arabic
  // route's title would have kept reporting clean.
  await goto("/en/auth/login");
  const englishLoginProblem = await pageProblem();
  const englishLogin = englishLoginProblem ? null : await page.evaluate(() => ({
    lang: document.documentElement.lang,
    dir: document.documentElement.dir,
    title: document.title,
    text: (document.body.innerText || "").replace(/\s+/g, " ").trim().length,
  }));
  if (!englishLogin) {
    check("/en/auth/login exists and rendered", false, `the page did not render: "${englishLoginProblem}"`);
  } else {
    check("/en/auth/login has a form on it", englishLogin.text > 100, `${englishLogin.text} characters of page`);
    check("/en/auth/login declares lang=en", englishLogin.lang === "en" && englishLogin.dir === "ltr", `lang=${englishLogin.lang} dir=${englishLogin.dir}`);
    check("/en/auth/login title is English", !ARABIC.test(englishLogin.title), `title "${englishLogin.title}"`);
  }

  // 3c. Nothing may hang past the right edge at phone width without a way to scroll to it.
  // The English header did: its action cluster ended 18px past a 390px viewport, and because
  // the page has no horizontal scroll the Sign in button was simply cut off. Desktop was
  // clean, Arabic was clean, so only a measurement at phone width on an English page sees it.
  //
  // The other direction cost a night's red for nothing: /en/kids carries a decorative sky
  // blob that ends 96px past a 390px viewport inside an overflow-hidden section. The page
  // does not scroll, nothing is cut off, and no reader can reach it - but a bounding-box
  // check called it a defect every night, and a guard that reports a box the page never
  // shows teaches people to ignore it. So an element past the edge is skipped only when all
  // of it is true: a clipping ancestor hides the part past the edge, it holds no text, it
  // holds nothing interactive or media, and it is pointer-events none or aria-hidden. A
  // button that is cut off fails every one of those and still fails this check.
  for (const path of ["/en", "/en/kids"]) {
    await goto(path);
    const overflowProblem = await pageProblem();
    const overflow = overflowProblem ? null : await page.evaluate(() => {
      const vw = document.documentElement.clientWidth;
      const scrollable = (el) => {
        for (let node = el.parentElement; node; node = node.parentElement) {
          const style = getComputedStyle(node);
          if (/(auto|scroll)/.test(style.overflowX) && node.scrollWidth > node.clientWidth) return true;
        }
        return false;
      };
      const clipped = (el) => {
        for (let node = el.parentElement; node; node = node.parentElement) {
          if (/(hidden|clip)/.test(getComputedStyle(node).overflowX)) return true;
        }
        return false;
      };
      const CONTENT = "a,button,input,select,textarea,img,svg,canvas,video,iframe";
      const decorative = (el) => {
        if ((el.innerText || "").trim().length > 0) return false;
        if (el.matches(CONTENT) || el.querySelector(CONTENT)) return false;
        return getComputedStyle(el).pointerEvents === "none" || el.getAttribute("aria-hidden") === "true";
      };
      const offenders = [];
      for (const el of document.querySelectorAll("body *")) {
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.right <= vw + 1) continue;
        const style = getComputedStyle(el);
        if (style.visibility === "hidden" || style.opacity === "0") continue;
        if (scrollable(el)) continue;
        if (clipped(el) && decorative(el)) continue;
        offenders.push(el.tagName.toLowerCase() + "." + (el.className || "").toString().split(" ").slice(0, 2).join(".") + " right=" + Math.round(rect.right));
      }
      return { vw, scrollWidth: document.documentElement.scrollWidth, offenders: offenders.slice(0, 5), count: offenders.length };
    });
    if (!overflow) {
      check(path + " rendered for the overflow check", false, 'the page did not render: "' + overflowProblem + '"');
    } else {
      // Whether the page actually scrolls sideways is a different fact from whether an
      // element's box crosses the edge, and the failure message says both so the next
      // reader does not have to open the page to find out which one it is.
      check(
        path + " does not scroll sideways at phone width",
        overflow.scrollWidth <= overflow.vw + 1,
        `the document is ${overflow.scrollWidth}px wide in a ${overflow.vw}px viewport`,
      );
      check(path + " keeps every element inside the phone viewport", overflow.count === 0, overflow.count + " past " + overflow.vw + "px: " + overflow.offenders.join(", "));
    }
  }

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
