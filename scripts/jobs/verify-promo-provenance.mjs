#!/usr/bin/env node
/**
 * Check the ten campaign promos against the provenance they actually carry.
 *
 * Reads the rows (from a JSON file, or from Supabase when credentials are present), the library
 * manifest in the repository, and the repository's own history for the renderer commit, then prints
 * one line per promo and a summary. It writes nothing: publishing is a separate, paced decision.
 *
 *   node scripts/jobs/verify-promo-provenance.mjs --rows /tmp/promo-rows.json
 *   node scripts/jobs/verify-promo-provenance.mjs            # fetches the promo rows itself
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { checkPromoProvenance } from "../lib/promo-provenance.mjs";

const root = process.cwd();
const arg = (name, fallback) => {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : fallback;
};

const manifestPath = arg("manifest", path.join(root, "src/features/promos/data/promo-library.json"));
const rowsPath = arg("rows", undefined);
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));

const commitExists = (sha) => {
  try {
    execFileSync("git", ["cat-file", "-e", `${sha}^{commit}`], { stdio: "pipe" });
    return true;
  } catch {
    return false;
  }
};

async function loadRows() {
  if (rowsPath) return JSON.parse(readFileSync(rowsPath, "utf8"));
  const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim();
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!url || !key) {
    throw new Error("Pass --rows <file>, or set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.");
  }
  const query =
    "/rest/v1/video_generation_requests?select=id,title,status,video_url,content" +
    "&content->>workflow=eq.promo-campaign&order=created_at.asc";
  const response = await fetch(`${url}${query}`, {
    headers: { apikey: key, Authorization: `Bearer ${key}`, Accept: "application/json" },
  });
  if (!response.ok) throw new Error(`Reading promo rows failed (${response.status}): ${(await response.text()).slice(0, 300)}`);
  return response.json();
}

const rows = await loadRows();
const results = rows.map((row) => ({
  id: row.id,
  title: row.title,
  slug: row.content?.campaignKey ?? "-",
  hasVideo: Boolean(row.video_url),
  ...checkPromoProvenance(row, manifest, { commitExists }),
}));

for (const result of results) {
  console.log(
    `[promo-provenance] ${result.status.padEnd(7)} ${String(result.id).slice(0, 8)} ${result.slug}` +
      (result.status === "passed" ? "" : ` :: ${result.reasons.join("; ")}`),
  );
}
const passed = results.filter((entry) => entry.status === "passed").length;
console.log(
  `[promo-provenance] complete checked=${results.length} passed=${passed} blocked=${results.length - passed} manifest=${manifest.version ?? "?"}`,
);
process.exitCode = 0;
