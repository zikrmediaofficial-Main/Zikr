#!/usr/bin/env node
/**
 * Arabic on an English route is a reviewed decision, not an accident.
 *
 * The audit found the same defect over and over: an English page serving Arabic prose. It
 * was found by a person reading the page, one route at a time, and the fixes were measured
 * the same way. This turns that into a check that runs every night against production.
 *
 * Some Arabic on an English page is correct and has to stay: a Quran verse, a hadith, a
 * poem, an Arabic letter being taught, a competition's real name, a video's published
 * title. So the check does not demand zero. It demands that the number of Arabic strings on
 * each English route is no higher than the number a person reviewed and wrote a reason for
 * in scripts/en-arabic-baseline.json.
 *
 * A route that gains Arabic fails. A route that loses Arabic passes and is reported, so the
 * budget can be lowered in the same pull request that fixed the page: the baseline only
 * ratchets down.
 *
 *   node scripts/verify-en-arabic.mjs                       # check production
 *   node scripts/verify-en-arabic.mjs --base http://localhost:3100
 *   node scripts/verify-en-arabic.mjs --update              # rewrite budgets from what is live
 *
 * ZIKR_CI_SMOKE_TOKEN carries the header the canonical host's custom ruleset skips on;
 * without it every route answers with a challenge page and the check says so instead of
 * reporting a clean site.
 */
import "./ci-fetch-header.mjs"; // sends the CI header the canonical host skips on

import { buildArabicStepSummary } from "./lib/live-chrome-summary.mjs";
import { appendStepSummary } from "./lib/guard-step-summary.mjs";

import { existsSync, readFileSync, writeFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { shardRoutes } from "./lib/en-route-sharding.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const enDir = join(root, "src", "app", "en");
const baselineFile = join(root, "scripts", "en-arabic-baseline.json");
const BASE = (process.argv.includes("--base")
  ? process.argv[process.argv.indexOf("--base") + 1]
  : "https://zikrmediaofficial.dpdns.org").replace(/\/$/, "");
const TOKEN = process.env.ZIKR_CI_SMOKE_TOKEN ?? "";
const UPDATE = process.argv.includes("--update");
const ARABIC = /[\u0600-\u06FF]/;

/**
 * Strings that are the same in both languages, and are not page copy.
 *
 * The wordmark belongs here in every spelling the site renders. It is the brand, not copy: it is
 * identical on both trees by design, and budgeting it per route means every new English route
 * starts one string over its budget and is flagged for existing. Measured 2026-12-21: twenty
 * routes were over budget by exactly 'ذِكرٌ' and nothing else, and /contact by 'Zikr | ذكر'.
 */
const ALWAYS_ALLOWED = new Set(["العربية", "ZIKR | ذِكرٌ", "ذِكرٌ", "Zikr | ذكر"]);

function walk(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name === "page.tsx") out.push(full);
  }
  return out;
}

// `--only /a /b` narrows the run to selected routes; shard flags spread the full
// production audit over seven days without changing its source of truth.
const args = process.argv.slice(2);
const optionValue = (name, fallback) => {
  const index = args.indexOf(name);
  if (index < 0) return fallback;
  const raw = args[index + 1];
  if (!raw || raw.startsWith("--")) throw new Error(`${name} requires a value`);
  const value = Number(raw);
  if (!Number.isSafeInteger(value)) throw new Error(`${name} must be an integer`);
  return value;
};
const ONLY = [];
for (let index = 0; index < args.length; index += 1) {
  const arg = args[index];
  if (["--base", "--shard-index", "--shard-count"].includes(arg)) {
    index += 1;
    continue;
  }
  if (arg === "--only" || arg.startsWith("--")) continue;
  ONLY.push(arg);
}
const allRoutes = (ONLY.length
  ? ONLY.map((route) => route.replace(/^\//, ""))
  : walk(enDir)
      .map((file) => relative(enDir, file).split(sep).join("/").replace(/\/?page\.tsx$/, ""))
      .filter((route) => !route.includes("["))
).sort();
const shardIndex = optionValue("--shard-index", 0);
const shardCount = optionValue("--shard-count", 1);
const routes = shardRoutes(allRoutes, { index: shardIndex, count: shardCount });
console.log(`[Arabic audit] shard ${shardIndex + 1}/${shardCount}: checking ${routes.length} of ${allRoutes.length} English routes`);

function arabicStrings(html) {
  const withoutCode = html.replace(/<(script|style|noscript)\b[\s\S]*?<\/\1>/gi, " ");
  const text = withoutCode.replace(/<[^>]+>/g, "\n");
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && ARABIC.test(line) && !ALWAYS_ALLOWED.has(line) && !line.startsWith("©"));
}

/**
 * The labels a search result and a browser tab carry, which must be English on an English route.
 *
 * The defect this closes shipped on 19 December: /en/stories/<slug> had an English body and an
 * Arabic <title>, so the tab and the snippet were Arabic on an English page. The page-level fix
 * landed in #1359; this is the check that stops the next detail route repeating it, because a
 * body can be English while its metadata comes from the row's Arabic title.
 */
function englishMetadata(html) {
  const pick = (pattern) => {
    const match = html.match(pattern);
    return match ? match[1].replace(/&amp;/g, "&").replace(/&quot;/g, '"').trim() : null;
  };
  const title = pick(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const ogTitle = pick(/property=["']og:title["'][^>]*content=["']([^"']*)["']/i)
    ?? pick(/content=["']([^"']*)["'][^>]*property=["']og:title["']/i);
  const description = pick(/name=["']description["'][^>]*content=["']([^"']*)["']/i)
    ?? pick(/content=["']([^"']*)["'][^>]*name=["']description["']/i);
  const ogDescription = pick(/property=["']og:description["'][^>]*content=["']([^"']*)["']/i)
    ?? pick(/content=["']([^"']*)["'][^>]*property=["']og:description["']/i);
  return { title, ogTitle, description, ogDescription };
}

async function countFor(route) {
  const url = `${BASE}/en${route ? "/" + route : ""}`;
  try {
    const response = await fetch(url, {
      headers: {
        "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
        ...(TOKEN ? { "x-zikr-ci-smoke": TOKEN } : {}),
      },
      redirect: "manual",
    });
    if (response.status >= 300 && response.status < 400) return { status: response.status, strings: [], redirected: true };
    const html = await response.text();
    if (/Just a moment|Access denied|Worker exceeded resource limits/i.test(html.slice(0, 4000))) {
      return { status: response.status, strings: [], challenged: true };
    }
    if (response.status !== 200) return { status: response.status, strings: [], failed: true };
    return { status: response.status, strings: arabicStrings(html), metadata: englishMetadata(html) };
  } catch (error) {
    return { status: null, strings: [], failed: true, measurementError: error?.name ?? "request error" };
  }
}


/**
 * Count the Arabic a VISITOR sees, by rendering the page in the browser the workflow already installs.
 *
 * The fetch above reads the server's HTML. On a route whose copy is fetched after hydration, that
 * HTML carries the chrome and nothing else, so the count comes back at or near zero and the guard
 * reported the route as "unmeasured" - neither pass nor fail. Measured 2026-12-21: nineteen routes
 * holding about 1,100 of the baseline's 2,060 budgeted strings were in that state, which means a
 * route could go from one Arabic string to fifty under a 216 budget and the guard would call it
 * fine. A check that cannot see a route has to say so, and it has to fail while it cannot.
 */
async function renderArabicStrings(browser, url, token) {
  const context = await browser.newContext({
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
    extraHTTPHeaders: token ? { "x-zikr-ci-smoke": token } : {},
  });
  try {
    const page = await context.newPage();
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
    // Wait for the content, not for the load event. The load event fires before the client-side
    // read that fills these pages has landed, and a count taken then measures a skeleton. Poll the
    // rendered text until it stops growing, so a page that fills in three waves is counted after
    // the last one rather than after the first.
    let text = "";
    let mainHeight = 0;
    let settled = false;
    // Stable, not timed. A fixed settle trades a false negative for a false positive: too short and a
    // slow runner reads the skeleton as the page, too long and every route pays for the slowest one.
    // So poll the main landmark and stop when it has not changed across two consecutive reads, and
    // treat the cap being reached as a page that did not settle rather than a page that is empty -
    // the two are different findings and only one of them is the site's fault.
    const settleStarted = Date.now();
    const SETTLE_CAP_MS = 10000;
    const SETTLE_INTERVAL_MS = 400;
    let signature = "";
    let unchanged = 0;
    while (Date.now() - settleStarted < SETTLE_CAP_MS) {
      await page.waitForTimeout(SETTLE_INTERVAL_MS);
      const measured = await page.evaluate(() => {
        // The main content, not the whole body: the nav and footer are the same on every route, so
        // counting the body lets a page with an empty main read as a page with no Arabic rather than
        // a page that did not render. Measured 2026-12-21: /en/qibla and /en/kids/puzzle carry 518
        // characters of body text and their own content in main.
        const main = document.querySelector("main");
        return {
          text: (main ?? document.body)?.innerText ?? "",
          height: Math.round(main?.getBoundingClientRect().height ?? 0),
        };
      });
      text = measured.text;
      mainHeight = measured.height;
      const next = `${mainHeight}:${text.length}`;
      if (next === signature) {
        unchanged += 1;
        if (unchanged >= 2) {
          settled = true;
          break;
        }
      } else {
        unchanged = 0;
        signature = next;
      }
    }
    const strings = text
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line && ARABIC.test(line) && !ALWAYS_ALLOWED.has(line) && !line.startsWith("©"));
    return { strings, textLength: text.length, mainHeight, settled, waitedMs: Date.now() - settleStarted };
  } finally {
    await context.close();
  }
}

/**
 * Does this route render copy the database owns?
 *
 * A route whose page reads from Supabase renders empty in a local build, so a zero here
 * means "nothing to read", not "nothing to translate". Reporting that zero as a pass is a
 * conclusion drawn from a page the run could not see, and reporting it as slack invites
 * somebody to lower a budget that was never measured. Those routes get a third verdict:
 * not measured here, neither passed nor failed, with the reason.
 */
function databaseBacked(route) {
  const page = join(root, "src", "app", "(ar)", route === "/" ? "" : route.slice(1), "page.tsx");
  const seen = new Set();
  const queue = [page];
  while (queue.length) {
    const file = queue.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    let source;
    try {
      source = readFileSync(file, "utf8");
    } catch {
      continue;
    }
    if (/lib\/supabase|supabaseServerAnonRequest|createServerClient/.test(source)) return true;
    for (const match of source.matchAll(/from\s+["']([^"']+)["']/g)) {
      const spec = match[1];
      const base = spec.startsWith("@/")
        ? join(root, "src", spec.slice(2))
        : spec.startsWith(".")
          ? join(dirname(file), spec)
          : null;
      if (!base) continue;
      for (const ext of [".tsx", ".ts", "/index.tsx", "/index.ts"]) {
        if (existsSync(base + ext)) queue.push(base + ext);
      }
    }
  }
  return false;
}

const baseline = JSON.parse(readFileSync(baselineFile, "utf8"));
const results = [];
for (const route of routes) {
  const path = route ? "/" + route : "/";
  const outcome = await countFor(route);
  results.push({ path, ...outcome, count: outcome.strings.length });
}

// Anything the fetch could not see gets rendered, so its count is the visitor's count.
const needsRender = results.filter(
  (result) =>
    !result.failed && !result.challenged && !result.redirected && result.count < (baseline[result.path]?.budget ?? 0) && databaseBacked(result.path),
);
if (needsRender.length) {
  let browser;
  try {
    const { chromium } = await import("playwright");
    browser = await chromium.launch();
  } catch (error) {
    console.error(`playwright could not launch, so ${needsRender.length} route(s) could not be rendered: ${error?.message ?? error}`);
  }
  if (browser) {
    for (const result of needsRender) {
      const url = `${BASE}/en${result.path === "/" ? "" : result.path}`;
      try {
        let render = await renderArabicStrings(browser, url, TOKEN);
        // A reading that contradicts the page gets taken again before it becomes a finding. One pass
        // read /en/kids/puzzle as a 0px main with 518 characters; two probes at 1280 and 390 both
        // showed a 1,214px and 1,457px main holding the same game from 400ms onward, so that reading
        // was the instrument, not the page. Two independent passes agreeing is a finding; one pass
        // alone is a suspect.
        let attempts = 1;
        if (render.settled && render.mainHeight < 200) {
          const second = await renderArabicStrings(browser, url, TOKEN);
          attempts = 2;
          if (second.settled && second.mainHeight >= 200) render = second;
          else render = second;
        }
        const { strings, textLength, mainHeight, settled, waitedMs } = render;
        // A page that renders almost nothing has not been measured, whatever its count is. An empty
        // body, a spinner and an error boundary all read as "no Arabic" and that zero is the most
        // dangerous number in this file: it would ratchet a budget down to the size of a broken page.
        // A page that never settled was not measured. Say that, and do not report its count: an
        // unsettled page and an empty page are different findings.
        if (!settled) {
          result.renderFailed = `the page had not settled after ${Math.round(waitedMs / 1000)}s (main ${mainHeight}px, ${textLength} characters at the cap)`;
        } else if (mainHeight < 200) {
          // Emptiness is a shape, not a character count. A sign-in page carries about 160 characters
          // of real copy and a qibla page carries a form; both are pages, not empty ones. A main that
          // occupies no height is the page that mounted nothing.
          result.renderFailed = `the rendered main landmark was ${mainHeight}px tall (${textLength} characters) on ${attempts === 2 ? "two attempts" : "the only attempt"}, so the page mounted nothing`;
        } else if (strings.length < result.count) {
          // Named, not failed: the raw HTML also carries hidden streamed copies and text that the
          // browser paints as an image, so a lower rendered count is expected on most routes. It is
          // reported so a route where the difference is large gets looked at.
          result.renderBelowRaw = result.count;
          result.rendered = true;
          result.strings = strings;
          result.count = strings.length;
        } else {
          result.rendered = true;
          result.strings = strings;
          result.count = strings.length;
        }
      } catch (error) {
        result.renderFailed = error?.message ?? String(error);
      }
    }
    await browser.close();
  }
}

const problems = [];
const canLower = [];
const unmeasured = [];
const rows = [];

for (const result of results) {
  const entry = baseline[result.path];
  if (result.challenged) {
    problems.push(`${result.path}: the host answered with a challenge page, so nothing was measured`);
    continue;
  }
  if (result.failed) {
    problems.push(result.measurementError
      ? `${result.path}: request failed (${result.measurementError}), so nothing was measured`
      : `${result.path}: answered ${result.status}, so nothing was measured`);
    continue;
  }
  if (result.redirected) {
    rows.push(`${String(result.count).padStart(4)}  ${result.path}  (redirect ${result.status})`);
    continue;
  }
  const budget = entry?.budget ?? 0;
  rows.push(`${String(result.count).padStart(4)}  ${result.path}  budget ${budget}${result.rendered ? "  (rendered)" : ""}`);
  // The label, not the body: an English route whose <title> or og:title is Arabic is the defect
  // #1359 fixed for stories, and it is invisible to a body-text count.
  for (const [field, value] of Object.entries(result.metadata ?? {})) {
    if (value && ARABIC.test(value)) {
      problems.push(`${result.path}: ${field} is Arabic on an English route: "${value.slice(0, 80)}"`);
    }
  }
  if (result.count > budget) {
    const extra = result.strings.slice(budget, budget + 3).map((s) => `"${s.slice(0, 60)}"`).join(", ");
    problems.push(`${result.path}: ${result.count} Arabic strings, budget ${budget}. New: ${extra}`);
  } else if (result.renderFailed) {
    // A route the guard could not see is not a route that passed. This used to be reported as
    // "unmeasured" and counted as neither, which is the fail-open shape: the route could gain
    // Arabic up to its budget and nothing would say so.
    unmeasured.push(`${result.path}: could not be rendered (${result.renderFailed.slice(0, 80)}), so nothing was measured`);
    problems.push(`${result.path}: the page could not be rendered, so this run cannot say whether it is clean`);
  } else if (result.count < budget && databaseBacked(result.path) && !result.rendered) {
    unmeasured.push(`${result.path}: ${result.count} read, budget ${budget}. Its copy is rendered from the database and it could not be rendered here.`);
    problems.push(`${result.path}: ${result.count} read against a budget of ${budget} and the page could not be rendered, so nothing was measured`);
  } else if (result.count < budget) {
    canLower.push(`${result.path}: ${result.count} now, budget ${budget}`);
  }
}

if (UPDATE) {
  const next = {};
  for (const result of results) {
    if (result.failed || result.challenged) continue;
    const previous = baseline[result.path];
    if (!result.count) continue;
    next[result.path] = {
      budget: result.count,
      reason: previous?.reason ?? "not yet translated; reviewed when the English copy lands",
    };
  }
  writeFileSync(baselineFile, JSON.stringify(next, null, 2) + "\n");
  console.log(`wrote ${Object.keys(next).length} budgets to ${relative(root, baselineFile)}`);
  process.exit(0);
}

if (!TOKEN && !BASE.includes("localhost")) {
  problems.push("ZIKR_CI_SMOKE_TOKEN is not set, so the canonical host answers with a challenge page");
}

const detailedFindings = [];
for (const result of results) {
  const budget = baseline[result.path]?.budget ?? 0;
  const findings = [];
  const metadata = Object.fromEntries(
    Object.entries(result.metadata ?? {}).filter(([, value]) => value && ARABIC.test(value)),
  );
  if (Object.keys(metadata).length) findings.push({ kind: "arabic-metadata", fields: metadata });
  if (result.count > budget) {
    findings.push({
      kind: "arabic-over-budget",
      budget,
      measuredCount: result.count,
      unreviewedStrings: result.strings.slice(budget),
    });
  }
  if (result.challenged || result.failed) {
    findings.push({
      kind: "measurement-unavailable",
      status: result.status,
      reason: result.measurementError ?? (result.challenged ? "challenge page" : "non-200 response"),
    });
  } else if (result.renderFailed) {
    findings.push({ kind: "render-unavailable", reason: result.renderFailed });
  } else if (result.count < budget && databaseBacked(result.path) && !result.rendered) {
    findings.push({ kind: "database-copy-unmeasured", reason: "database-backed copy was not rendered" });
  }
  if (findings.length) detailedFindings.push({ path: result.path, budget, measuredCount: result.count, findings });
}

const measurementKinds = new Set(["measurement-unavailable", "render-unavailable", "database-copy-unmeasured"]);
const unmeasuredRoutes = detailedFindings
  .filter(({ findings }) => findings.some(({ kind }) => measurementKinds.has(kind)))
  .map(({ path, findings }) => ({
    path,
    reasons: findings.filter(({ kind }) => measurementKinds.has(kind)).map(({ reason, status }) => reason ?? (status ? `HTTP ${status}` : "not measured")),
  }));
const scanComplete = unmeasuredRoutes.length === 0;
const redirectCount = results.filter((result) => result.redirected).length;
const measuredRouteCount = Math.max(0, results.length - redirectCount - unmeasuredRoutes.length);
const reportedRouteFindingCount = detailedFindings.filter(({ findings }) =>
  findings.some(({ kind }) => kind === "arabic-over-budget" || kind === "arabic-metadata"),
).length;
const verdict = {
  schema: "zikr-live-chrome-english-arabic-verdict/1",
  generatedAt: new Date().toISOString(),
  headSha: process.env.GITHUB_SHA ?? null,
  baseUrl: BASE,
  routesChecked: results.length,
  routesMeasured: measuredRouteCount,
  reportedRouteFindingCount,
  scanComplete,
  passed: problems.length === 0,
  findings: detailedFindings,
  unmeasuredRoutes,
  configurationFailure: !TOKEN && !BASE.includes("localhost") ? "ZIKR_CI_SMOKE_TOKEN is not set" : null,
};
writeFileSync(resolve(root, "live-chrome-verdict.json"), JSON.stringify(verdict, null, 2) + "\n");

const escapeSummary = (value) => String(value)
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/\|/g, "&#124;")
  .replace(/[\r\n]+/g, " ");
const detailSummary = detailedFindings.length
  ? "\n### Findings by English route\n\n" + detailedFindings.map(({ path, findings }) => {
      const details = findings.map((finding) => {
        if (finding.kind === "arabic-over-budget") {
          const strings = finding.unreviewedStrings.map((value) => `<code>${escapeSummary(value)}</code>`).join(", ");
          return `${finding.measuredCount} strings against budget ${finding.budget}; unreviewed: ${strings}`;
        }
        if (finding.kind === "arabic-metadata") {
          return Object.entries(finding.fields).map(([field, value]) => `${field}: <code>${escapeSummary(value)}</code>`).join("; ");
        }
        return `${finding.kind}: <code>${escapeSummary(finding.reason ?? finding.status ?? "not measured")}</code>`;
      }).join("; ");
      return `- <code>${escapeSummary(`/en${path === "/" ? "" : path}`)}</code>: ${details}`;
    }).join("\n") + "\n"
  : "\nNo route-level findings.\n";

const runSha = process.env.GITHUB_SHA ?? "unknown";
const scanStatusSummary = scanComplete
  ? `\n**Scan status: complete.** ${reportedRouteFindingCount} route(s) have reported content findings; all ${measuredRouteCount} non-redirect English routes were measured. Run SHA: <code>${escapeSummary(runSha)}</code>.\n`
  : `\n**Scan status: incomplete.** At least ${reportedRouteFindingCount} route(s) have reported content findings; ${unmeasuredRoutes.length} route(s) could not be measured. This is a lower bound, not a complete count; the true number of issues is unknown. Run SHA: <code>${escapeSummary(runSha)}</code>.\n`;

console.log(rows.join("\n"));
appendStepSummary(
  scanStatusSummary + buildArabicStepSummary(results, baseline, {
    configurationFailure: verdict.configurationFailure,
  }) + detailSummary,
);
if (unmeasured.length) {
  console.log(
    `\n${unmeasured.length} route(s) not measured here: neither passed nor failed, because this run could not see what they serve:`,
  );
  for (const line of unmeasured) console.log(" - " + line);
}
if (canLower.length) {
  console.log(`\n${canLower.length} route(s) now carry fewer Arabic strings than their budget. Lower the budget in the same pull request:`);
  for (const line of canLower) console.log(" - " + line);
}
if (problems.length) {
  console.error(`\n${problems.length} English route(s) carry Arabic that nobody reviewed:`);
  for (const problem of problems) console.error(" - " + problem);
  process.exit(1);
}
console.log(`\nno English route gained Arabic (${results.length - unmeasured.length} measured, ${unmeasured.length} not measurable here)`);
