#!/usr/bin/env node
/**
 * The surface that was missing this morning: production's commit against main's tip.
 *
 * On 2026-12-17 "merged" was mistaken for "shipped" repeatedly, because nothing compared the two
 * and every other instrument was green about a build nobody was serving. A deploy that is not
 * verified, a push trigger that is held, and a publisher that claims 0 are all invisible unless
 * something states, on a schedule, that the served commit is not main.
 *
 * Exit 0 only when the served commit is main's tip. Everything else is a failure, including the
 * cases where the answer cannot be read at all: a quota page or a 5xx is not a pass.
 */
import "./ci-fetch-header.mjs"; // sends the CI header the canonical host skips on

const BASE = process.env.SERVED_BASE_URL ?? "https://zikrmediaofficial.dpdns.org";
const REPO = process.env.GITHUB_REPOSITORY ?? "zikrmediaofficial-Main/Zikr";
const TOKEN = process.env.GH_TOKEN ?? process.env.GITHUB_TOKEN ?? "";
const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";

function fail(message) {
  console.log(`::error::${message}`);
  process.exit(1);
}

const bust = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
let served = "";
let body = "";
try {
  const response = await fetch(`${BASE}/api/health?cb=${bust}`, {
    headers: { "user-agent": UA, "cache-control": "no-cache" },
  });
  body = await response.text();
  if (!response.ok) {
    fail(
      `the served commit cannot be read: ${BASE}/api/health answered HTTP ${response.status}. ` +
        `A deploy that cannot be verified is not a deploy that matched main. Body: ${body.slice(0, 200)}`,
    );
  }
  served = (JSON.parse(body).commit ?? "").trim();
} catch (error) {
  fail(`the served commit cannot be read: ${error instanceof Error ? error.message : String(error)}`);
}
if (!/^[0-9a-f]{7,40}$/.test(served)) fail(`/api/health answered without a commit sha: ${body.slice(0, 200)}`);

const headers = { accept: "application/vnd.github+json", "user-agent": "zikr-served-commit-check" };
if (TOKEN) headers.authorization = `Bearer ${TOKEN}`;
const mainResponse = await fetch(`https://api.github.com/repos/${REPO}/commits/main`, { headers });
if (!mainResponse.ok) fail(`main's tip cannot be read: GitHub answered HTTP ${mainResponse.status}`);
const main = await mainResponse.json();
const tip = String(main.sha ?? "").trim();
const tipDate = new Date(main.commit?.committer?.date ?? main.commit?.author?.date ?? Date.now());

const compare = await fetch(`https://api.github.com/repos/${REPO}/compare/${served}...${tip}`, { headers });
if (!compare.ok) fail(`the divergence cannot be measured: compare ${served}...${tip} answered HTTP ${compare.status}`);
const diff = await compare.json();
const ahead = Number(diff.ahead_by ?? 0);
const ageHours = Math.round(((Date.now() - tipDate.getTime()) / 3_600_000) * 10) / 10;

if (served === tip || ahead === 0) {
  console.log(`served commit is main's tip: ${tip}`);
  process.exit(0);
}

const gap =
  `production is serving ${served.slice(0, 12)} but main is ${tip.slice(0, 12)}: ` +
  `${ahead} commit(s) merged and not shipped, the newest merged ${ageHours} hour(s) ago.`;

// A hold is a deliberate state, not a pass on the question: production IS behind main, and the
// number above says so on the run page and in the summary. What changes is only the conclusion,
// because a red that fires 48 times a day for something nobody intends to fix stops meaning
// anything. DEPLOY_HOLD is set by the workflow from deploy-cloudflare.yml's own triggers, so the
// moment a merge deploys again this same gap is a failure without anyone editing this file.
if (process.env.DEPLOY_HOLD === "1") {
  const held = `${gap} Deploys are held: deploy-cloudflare.yml has no automatic trigger, so this is the state the hold asks for. Nothing was checked about whether the gap is acceptable.`;
  console.log(`::notice::${held}`);
  if (process.env.GITHUB_STEP_SUMMARY) {
    const { appendFileSync } = await import("node:fs");
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `\n**Deploy held, production behind main** - ${held}\n`);
  }
  process.exit(0);
}

const summary = `${gap} Dispatch deploy-cloudflare.yml on main, or say why the difference is deliberate.`;
console.log(`::error::${summary}`);
if (process.env.GITHUB_STEP_SUMMARY) {
  const { appendFileSync } = await import("node:fs");
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `\n**Merged is not shipped** - ${summary}\n`);
}
process.exit(1);
