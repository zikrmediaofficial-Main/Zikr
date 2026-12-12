#!/usr/bin/env node
/**
 * Run the caption-size check over every episode caption file in the repo.
 *
 * The size rule itself lives in scripts/check-caption-size.mjs: a narration line is 27-28 px of
 * glyph height on a 1920-tall frame, which is style size 54 at PlayResY 1920 in Noto Naskh Arabic.
 * This finds the files so the rule is enforced without anyone remembering to pass a path.
 *
 * No caption files yet means nothing to check, and that is reported rather than passed silently.
 */
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";

function walk(dir, out = []) {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (entry === "node_modules" || entry.startsWith(".")) continue;
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) walk(path, out);
    else if (entry.endsWith(".ass")) out.push(path);
  }
  return out;
}

const files = [...walk("docs/episodes"), ...walk("public/offline-content")];
if (files.length === 0) {
  console.log("captions: no .ass files in docs/episodes or public/offline-content yet, so the size rule has nothing to check");
  process.exit(0);
}
for (const file of files) {
  execFileSync(process.execPath, ["scripts/check-caption-size.mjs", file], { stdio: "inherit" });
}
console.log(`captions: ${files.length} file(s) hold the series caption size`);
