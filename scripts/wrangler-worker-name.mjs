#!/usr/bin/env node
/**
 * Print the worker name a wrangler config deploys to, or fail saying why it could not read it.
 *
 * The deploy workflow's "Provision the cache purge secret" step used to read this with
 * `jq -r '.name' wrangler.jsonc`. wrangler.jsonc is JSONC: it carries `//` comment blocks, which is
 * how the file explains why workers_dev is false and where the cache version token comes from. jq
 * cannot parse that, so on 2026-12-22 the step died with
 *
 *   jq: parse error: Invalid numeric literal at line 7, column 5
 *
 * before it sent a single request. Under `set -e` the step's own `::error::The worker did not accept
 * the cache purge secret.` never printed, the run reported exit code 5, and the admin Worker deploy
 * and everything after it were skipped - a public Worker shipped and the admin Worker did not.
 *
 * Hardcoding the name in the workflow was the alternative and it is worse: the comment this replaces
 * says a hardcoded name is how a deploy provisions a script nobody serves.
 *
 * Usage: node scripts/wrangler-worker-name.mjs [wrangler.jsonc]
 */
import { readFileSync } from "node:fs";

/**
 * Strip `//` and `/* *\/` comments from a JSONC document without touching string contents.
 *
 * A regex that deletes `//.*` would also delete the `//` in `https://...` inside a value, which is
 * the kind of quiet corruption that shows up as a Worker name that does not exist. So this walks the
 * text and only treats a slash pair as a comment when it is outside a string.
 */
export function stripJsonComments(source) {
  let out = "";
  let inString = false;
  let escaped = false;
  for (let i = 0; i < source.length; i += 1) {
    const c = source[i];
    const next = source[i + 1];
    if (inString) {
      out += c;
      if (escaped) escaped = false;
      else if (c === "\\") escaped = true;
      else if (c === '"') inString = false;
      continue;
    }
    if (c === '"') {
      inString = true;
      out += c;
      continue;
    }
    if (c === "/" && next === "/") {
      while (i < source.length && source[i] !== "\n") i += 1;
      out += "\n";
      continue;
    }
    if (c === "/" && next === "*") {
      i += 2;
      while (i < source.length && !(source[i] === "*" && source[i + 1] === "/")) i += 1;
      i += 1; // land on the closing slash
      continue;
    }
    out += c;
  }
  return out;
}

/** The worker name in a wrangler config's text. Throws when the config has none. */
export function workerNameFrom(source) {
  let parsed;
  try {
    parsed = JSON.parse(stripJsonComments(source));
  } catch (error) {
    throw new Error(`the wrangler config is not readable even with its comments stripped: ${error.message}`);
  }
  const name = parsed?.name;
  if (typeof name !== "string" || name.trim() === "") {
    throw new Error("the wrangler config names no worker, so there is no script to act on");
  }
  return name.trim();
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const path = process.argv[2] ?? "wrangler.jsonc";
  try {
    process.stdout.write(`${workerNameFrom(readFileSync(path, "utf8"))}\n`);
  } catch (error) {
    console.error(`::error::${path}: ${error.message}`);
    process.exit(1);
  }
}
