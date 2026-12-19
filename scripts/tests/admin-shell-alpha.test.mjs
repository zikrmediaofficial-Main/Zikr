// The pixel measurement already composites: it reads the rendered colour inside the element
// box, so a translucent text token or a blurred translucent surface is measured as it
// actually appears, not as it was declared. That is how the eight sidebar headings were
// caught at 2.5-2.9:1 on a surface nobody had computed (#A6A6A6: bg-black/35 over white).
//
// What was missing was coverage, and this is the cheap half of closing it: the admin shell
// is the surface with a translucent blurred background, so its text tokens are held to a
// floor here, statically, and the rendered check in scripts/contrast-admin-check.mjs holds
// the pixels. A new translucent token in the shell fails this test until someone raises it
// or measures it and records why.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const SHELL = ["src/features/admin/components/admin-sidebar.tsx", "src/app/(admin)/admin/layout.tsx"];
// Below this alpha the ink composites to under 4.5:1 on the sidebar's rendered surface.
const MIN_ALPHA = 60;

const violations = [];
for (const path of SHELL) {
  const source = readFileSync(path, "utf8");
  for (const match of source.matchAll(/text-[a-z-]+(?:-[a-z0-9]+)*\/(\d{1,3})/g)) {
    const alpha = Number(match[1]);
    if (alpha < MIN_ALPHA) violations.push(`${path}: ${match[0]} (${alpha}% < ${MIN_ALPHA}%)`);
  }
}

assert.deepEqual(
  violations,
  [],
  `the admin shell sits on a translucent blurred surface; these text tokens composite below the floor:\n  ${violations.join("\n  ")}`,
);

console.log(`admin-shell-alpha: no shell text token below ${MIN_ALPHA}% alpha`);
