#!/usr/bin/env node
/**
 * Count the branches nobody is going to merge, and say which ones owe a verdict.
 *
 * Run by `.github/workflows/branch-census.yml` on a schedule and by hand when a night's work is
 * being closed out. The decision - which branches are lanes, which are stores, which are strays -
 * lives in `scripts/lib/branch-census.mjs` so it can be tested without a network.
 *
 * Exits non-zero when a branch without a PR is not on the by-design list: a red run is the
 * mechanism that stops the list growing quietly, and the run summary names the branch.
 */
import { census, report } from "./lib/branch-census.mjs";

const REPO = process.env.GITHUB_REPOSITORY ?? "zikrmediaofficial-Main/Zikr";
const TOKEN = process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN ?? "";
const API = `https://api.github.com/repos/${REPO}`;

async function get(path) {
  const response = await fetch(`${API}${path}`, {
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
    },
  });
  if (!response.ok) throw new Error(`${path} answered ${response.status}: ${await response.text()}`);
  return response.json();
}

async function allPages(path) {
  const items = [];
  for (let page = 1; page <= 10; page += 1) {
    const batch = await get(`${path}${path.includes("?") ? "&" : "?"}per_page=100&page=${page}`);
    if (!Array.isArray(batch)) break;
    items.push(...batch);
    if (batch.length < 100) break;
  }
  return items;
}

if (!TOKEN) {
  console.error("[census] GITHUB_TOKEN is required: without it the census cannot read the branches it counts.");
  process.exit(1);
}

try {
  const [branches, pulls] = await Promise.all([
    allPages("/branches"),
    allPages("/pulls?state=open"),
  ]);
  const result = census({
    branches: branches.map((branch) => branch.name),
    openPrHeads: pulls.map((pull) => pull.head.ref),
  });
  const lines = report(result);
  console.log(lines.join("\n"));
  if (process.env.GITHUB_STEP_SUMMARY) {
    const { appendFileSync } = await import("node:fs");
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Branch census\n\n${lines.map((line) => `- ${line}`).join("\n")}\n`);
  }
  if (result.unlisted.length > 0) {
    console.error(`[census] ${result.unlisted.length} branch(es) without a PR and not on the by-design list.`);
    process.exit(1);
  }
} catch (error) {
  console.error(`[census] ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
