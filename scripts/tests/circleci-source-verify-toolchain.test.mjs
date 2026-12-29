import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const config = readFileSync(".circleci/config.yml", "utf8");
const sourceStart = config.indexOf("  source-verify:");
assert.notEqual(sourceStart, -1, "CircleCI source-verify job must exist");
const nextJob = config.indexOf("\n  application-build-docs:", sourceStart);
assert.notEqual(nextJob, -1, "CircleCI source-verify block must have a clear boundary");
const sourceVerify = config.slice(sourceStart, nextJob);
const install = sourceVerify.indexOf("Install ffmpeg for the caption render probe");
const verify = sourceVerify.indexOf("pnpm verify:pr");
assert.ok(install !== -1, "source-verify must install ffmpeg");
assert.ok(verify !== -1, "source-verify must run the canonical verification suite");
assert.ok(install < verify, "ffmpeg must be installed before pnpm verify:pr");
assert.match(sourceVerify, /sudo apt-get install -y -qq ffmpeg/);
assert.match(sourceVerify, /ffmpeg -version/);
console.log("CircleCI source-verify installs ffmpeg before the caption render probe");
