#!/usr/bin/env node
/**
 * Turn the wrangler deploy log into a startup-CPU headroom line for the run
 * summary.
 *
 * Cloudflare rejects an upload outright when module evaluation takes too long
 * ("Script startup exceeded CPU time limit"), which is how the deploy failed on
 * 2026-12-05 while the same code passed on a retry. That makes startup a number
 * to watch on every deploy, not something to discover at the edge.
 *
 * Usage: node scripts/worker-startup-report.mjs /tmp/wrangler-deploy.log
 */
import { readFileSync } from "node:fs";

const path = process.argv[2] ?? "/tmp/wrangler-deploy.log";
let log = "";
try {
  log = readFileSync(path, "utf8");
} catch {
  log = "";
}

// Strip ANSI colours so the patterns match inside CI output.
const clean = log.replace(/\u001b\[[0-9;]*m/g, "");

const startup = clean.match(/Worker Startup Time:\s*([0-9.]+)\s*ms/i);
const upload = clean.match(/Total Upload:\s*([0-9.]+)\s*KiB\s*\/\s*gzip:\s*([0-9.]+)\s*KiB/i);
const rejected = /startup limits|startup exceeded CPU time limit/i.test(clean);

console.log("### Worker startup CPU");
console.log("");
if (rejected) {
  console.log("| result | detail |");
  console.log("| --- | --- |");
  console.log("| **rejected** | Cloudflare refused the upload: script startup exceeded the CPU limit |");
  process.exit(0);
}

if (!startup && !upload) {
  console.log("No deploy log to read (deploy step skipped or produced no output).");
  process.exit(0);
}

console.log("| metric | value |");
console.log("| --- | --- |");
if (upload) console.log(`| bundle | ${upload[1]} KiB (${upload[2]} KiB gzip) |`);
if (startup) console.log(`| startup CPU | ${startup[1]} ms |`);
console.log("");
console.log(
  startup
    ? "Startup CPU is measured by Cloudflare on upload; a deploy is rejected when it exceeds the plan's startup limit."
    : "Startup CPU was not reported by this deploy.",
);
