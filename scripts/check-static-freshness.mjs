#!/usr/bin/env node
/**
 * Does every prerendered page still agree with the row it was built from?
 *
 * A page published as a static asset is frozen until the next deploy. That is a fine trade for
 * content that only changes when we change it, and a silent lie if the row moves and the page
 * does not. This compares each published route against its source row: the probe column's value
 * has to appear in the page the site actually serves. If a row was edited and no deploy
 * followed, the page still shows the old text and this fails.
 *
 * Usage: SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... STATIC_BASE_URL=https://... \
 *        node scripts/check-static-freshness.mjs
 */
import { readFileSync, existsSync } from "node:fs";
import "./ci-fetch-header.mjs"; // sends the CI header the canonical host skips on

const CONFIG = process.env.STATIC_PAGES_FILE ?? "scripts/static-pages.json";
const BASE = (process.env.STATIC_BASE_URL ?? "https://zikrmediaofficial.dpdns.org").replace(/\/$/, "");
const SUPABASE_URL = process.env.SUPABASE_URL ?? "";
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SERVICE_KEY ?? "";

if (!existsSync(CONFIG)) {
  console.error(`[freshness] no ${CONFIG}`);
  process.exit(2);
}
const config = JSON.parse(readFileSync(CONFIG, "utf8"));
const rules = config.freshness ?? [];
if (rules.length === 0) {
  console.log("[freshness] no freshness rules; nothing to check.");
  process.exit(0);
}
if (!SUPABASE_URL || !KEY) {
  console.error("[freshness] SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required to compare a page with its row");
  process.exit(2);
}

const rest = async (path) => {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    headers: { apikey: KEY, Authorization: `Bearer ${KEY}` },
  });
  if (!response.ok) throw new Error(`${path} -> ${response.status} ${await response.text()}`);
  return response.json();
};

let checked = 0;
const failures = [];
const CONCURRENCY = Number(process.env.FRESHNESS_CONCURRENCY ?? "8");

async function mapLimit(items, limit, worker) {
  let index = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (index < items.length) {
      const current = items[index++];
      await worker(current);
    }
  });
  await Promise.all(runners);
}

for (const rule of rules) {
  const keyColumn = rule.groupBy ?? rule.key;
  if (!keyColumn) {
    console.error(`[freshness] rule for ${rule.prefix} names no key column`);
    process.exit(2);
  }
  const select = [keyColumn, rule.probe].filter(Boolean).join(",");
  const rows = await rest(`${rule.table}?select=${select}&limit=5000`);
  await mapLimit(rows, CONCURRENCY, async (row) => {
    const key = row[keyColumn];
    if (key === null || key === undefined) return;
    const route = rule.route.replace(`{${keyColumn}}`, String(key));
    const url = `${BASE}${route}`;
    const response = await fetch(url, { headers: { "user-agent": "zikr-freshness-check" }, redirect: "follow" });
    if (!response.ok) {
      failures.push({ route, reason: `http ${response.status}` });
      return;
    }
    const html = await response.text();
    const probe = String(row[rule.probe] ?? "").trim();
    checked += 1;
    // Arabic text is compared without its diacritics: the row and the rendered page can differ
    // in harakat and tatweel while saying exactly the same thing, and a check that fails on a
    // kasra is a check nobody keeps.
    const normalize = (value) =>
      value
        .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, "")
        // Alef wasla and the hamza forms are the same letter to a reader and different bytes to
        // a string comparison.
        .replace(/[\u0671\u0622\u0623\u0625]/g, "\u0627")
        .replace(/\s+/g, " ")
        .trim();
    const haystack = normalize(html);
    // The basmala is rendered as its own element, not as part of the first ayah, so a row that
    // carries it would never match the page even when both are right.
    const needle = normalize(probe).replace(/^بسم الله الرحمن الرحيم /, "");
    if (needle && !haystack.includes(needle)) {
      failures.push({ route, reason: `row says "${probe.slice(0, 40)}" but the page does not contain it` });
    }
  });
}

console.log(`[freshness] checked ${checked} published pages against their rows, ${failures.length} disagree`);
for (const failure of failures.slice(0, 20)) console.error(`  ${failure.route}: ${failure.reason}`);
if (failures.length > 0) {
  console.error(`[freshness] FAILED: ${failures.length} page(s) no longer match their source row; a deploy is overdue`);
  process.exit(1);
}
console.log("[freshness] ok: every published page matches its source row");
