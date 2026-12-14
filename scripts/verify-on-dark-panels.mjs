#!/usr/bin/env node
/**
 * A dark panel inside the reading area must declare itself on-dark.
 *
 * #main-content flips every cream utility to ink so text stays readable on the
 * paper surface. A dark hero inside it inherits that ink unless the panel sets
 * `on-dark`, which restores the cream ink and the light gold. On 2026-12-09 the
 * /battles hero shipped with dark ink on a dark gradient: the description and
 * its second line measured 1.09:1 and 1.02:1, invisible to a reader, while the
 * gold title sat at 2.48:1.
 *
 * This guard fails the build when a dark gradient section in the app tree does
 * not carry `on-dark`, so the next dark panel cannot repeat it.
 */
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const DARK = /(?:bg-gradient-to-[a-z]+|bg-)\s+from-\[#(?:0[Aa]2[Aa]1[Ee]|1[aA]0[aA]0[aA])\]/;
const files = execFileSync("git", ["ls-files", "src"], { encoding: "utf8" })
  .split("\n")
  .filter((f) => f.endsWith(".tsx"));

const offenders = [];
for (const file of files) {
  const source = readFileSync(file, "utf8");
  for (const match of source.matchAll(/className="([^"]*)"/g)) {
    const cls = match[1];
    if (!DARK.test(cls)) continue;
    if (/(^|\s)on-dark(\s|$)/.test(cls)) continue;
    offenders.push(`${file}: ${cls.slice(0, 90)}`);
  }
}

if (offenders.length > 0) {
  console.error("on-dark guard: a dark panel inside #main-content is missing the on-dark class, so its text inherits ink meant for paper:");
  for (const line of offenders) console.error(`  - ${line}`);
  process.exit(1);
}
console.log(`on-dark guard passed: every dark panel in ${files.length} tsx files declares on-dark.`);
