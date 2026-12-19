#!/usr/bin/env node
/**
 * Fetch the store's release asset and extract it, for a job that renders films from it.
 *
 * The light family is 137 clips that cannot be committed (60.9 MB in every checkout) and cannot be
 * rebuilt (their generator was never committed). They live as one asset on a GitHub release, and the
 * render job is already authenticated to the repository it is running in - so the job fetches the asset
 * once per run and extracts it, and every scene that names the asset resolves from the directory this
 * script fills.
 *
 * Usage (in a workflow, with GITHUB_TOKEN set):
 *   node scripts/background-store/fetch-release-asset.mjs --tag bgstore-v1 --asset-id 908041975 --dir "$RUNNER_TEMP/bgstore-release"
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const arg = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const tag = arg("--tag", "bgstore-v1");
const assetId = arg("--asset-id", "908041975");
const dir = arg("--dir", path.join(process.env.RUNNER_TEMP ?? "/tmp", "bgstore-release"));
const repo = process.env.GITHUB_REPOSITORY ?? "zikrmediaofficial-Main/Zikr";
const token = process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN ?? "";

if (!token) {
  console.error("fetch-release-asset: GITHUB_TOKEN is required (the job's own token is enough)");
  process.exit(1);
}

mkdirSync(dir, { recursive: true });
const zip = path.join(dir, `bgstore-${tag}.zip`);
if (!existsSync(zip)) {
  execFileSync("curl", [
    "-sSL", "-H", `Authorization: Bearer ${token}`, "-H", "Accept: application/octet-stream",
    `https://api.github.com/repos/${repo}/releases/assets/${assetId}`, "-o", zip,
  ], { stdio: "inherit" });
}
execFileSync("unzip", ["-o", "-q", zip, "-d", dir], { stdio: "inherit" });
const clips = readdirSync(dir).filter((name) => name.toLowerCase().endsWith(".mp4"));
if (clips.length === 0) {
  console.error(`fetch-release-asset: no clips in ${dir}`);
  process.exit(1);
}
console.log(`fetch-release-asset: ${clips.length} clips in ${dir}`);
