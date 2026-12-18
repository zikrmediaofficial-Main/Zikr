// The gold-on-dark census knows two declarations now: `.on-dark` (this surface paints itself dark
// and the gold is the light one) and `.surface-light` (this element looks dark - the admin's
// bg-black/15 card wash - but the paper remap paints it white, so the gold is the deep one).
//
// Teaching it the second one must not cost it the first bug it was written for. On 2026-12-14 the
// /sections hero put deep gold on a self-painted dark surface at 2.33:1 on a public page. If a
// surface-light exemption ever grows into "any gold is fine", that comes back and nothing notices.
// So this holds both directions on real files, in a throwaway tree: the undeclared dark surface
// still fails, and each declaration still excuses exactly itself.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const census = resolve("scripts/contrast-gold-on-dark-census.mjs");

/** Run the census against a throwaway tree holding one fixture file and an empty baseline. */
function run(fixture) {
  const dir = mkdtempSync(join(tmpdir(), "gold-census-"));
  mkdirSync(join(dir, "src", "app", "(ar)"), { recursive: true });
  mkdirSync(join(dir, "scripts"), { recursive: true });
  writeFileSync(join(dir, "src", "app", "(ar)", "page.tsx"), fixture);
  writeFileSync(join(dir, "scripts", "contrast-gold-on-dark-baseline.json"), "[]\n");
  const result = spawnSync(process.execPath, [census, "--check"], { cwd: dir, encoding: "utf8" });
  return { status: result.status, out: `${result.stdout}${result.stderr}` };
}

// 1. The original bug, unchanged: gold inside a self-painted dark surface that declares nothing.
const undeclared = run(`
export function Page() {
  return (
    <section className="bg-brand-emeraldDeep p-6">
      <h1 className="text-brand-gold">التيار</h1>
    </section>
  );
}
`);
assert.equal(undeclared.status, 1, "gold on an undeclared dark surface must still fail the census");
assert.match(undeclared.out, /new element\(s\) put gold text on a dark surface without \.on-dark/);
assert.match(undeclared.out, /page\.tsx\|h1\|text-brand-gold/);

// 2. The same shape inside .on-dark: the surface declared itself dark, the gold is the light one.
const onDark = run(`
export function Page() {
  return (
    <section className="on-dark bg-brand-emeraldDeep p-6">
      <h1 className="text-brand-gold">التيار</h1>
    </section>
  );
}
`);
assert.equal(onDark.status, 0, "gold inside .on-dark must not be an offender");
assert.match(onDark.out, /passed: no new offenders/);

// 3. The case that made this change: a card whose bg-black/15 wash is remapped to white paper.
const surfaceLight = run(`
export function Page() {
  return (
    <article className="surface-light rounded-2xl border border-brand-gold/10 bg-black/15 p-4">
      <h3 className="font-bold text-brand-gold">عالم الأطفال</h3>
    </article>
  );
}
`);
assert.equal(surfaceLight.status, 0, "gold inside .surface-light must not be an offender");

// 4. And the declaration excuses only its own subtree. A card that is surface-light, with a dark
//    block inside it that declares nothing, still fails: the exemption is per surface, not per file.
const nested = run(`
export function Page() {
  return (
    <article className="surface-light rounded-2xl bg-black/15 p-4">
      <div className="bg-black/40 p-2">
        <span className="text-brand-gold">مفتوح</span>
      </div>
    </article>
  );
}
`);
assert.equal(nested.status, 1, "a dark block inside a surface-light card is still an undeclared dark surface");
assert.match(nested.out, /page\.tsx\|span\|text-brand-gold/);

console.log("gold-on-dark census: undeclared dark still fails, on-dark and surface-light both excuse their own subtree");
