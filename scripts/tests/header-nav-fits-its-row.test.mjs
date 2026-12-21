import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

// The header nav sits between the logo and the action cluster inside a max-w-7xl container, and
// on 21 December three of its nine links were painted underneath the logo on production: the box
// ended at x=1243, the links ran to x=1464, the logo covered 1255-1406, and elementFromPoint at
// التيار, اقرأ and اذكر returned the logo instead of the link. The sections were not collapsed and
// not behind a menu - they were drawn where they could not be clicked.
//
// Two things caused it, and this test pins both so neither comes back:
//
// 1. justify-end in an RTL flex row. The flex end is the LEFT edge, so the content is laid out
//    from the left backwards and overflows the RIGHT edge - the start side, which a scroll
//    container cannot scroll to - so the links painted outside their own box. Overflow must fall
//    on the scrollable side: justify-start.
// 2. The items grew at 2xl while the container stopped growing at max-w-7xl. At 1536+ the nine
//    links needed 679px inside a 458px row. The link sizes now stop where the container does.
//
// Verified on production with the candidate classes applied to the live DOM: nine links, nine
// self-hits, no overflow, at 1280 and at 1590.

const root = process.cwd();
const file = readFileSync(path.join(root, "src/components/layout/language-aware-nav.tsx"), "utf8");

const navClass = file.match(/<nav\s+[\s\S]*?className="([^"]+)"/);
assert.ok(navClass, "the nav element has a className");
const nav = navClass[1];

assert.ok(
  nav.includes("justify-start"),
  "the nav packs from the flex start: in RTL, justify-end overflows the unscrollable start side and paints the links outside their own box",
);
assert.ok(
  !nav.includes("justify-end"),
  "the nav does not use justify-end",
);
assert.ok(nav.includes("overflow-x-auto"), "the nav can still scroll when the row is narrow");
assert.ok(nav.includes("min-w-0"), "the nav may shrink below its content width");

const linkClass = file.match(/'inline-flex min-h-10 shrink-0 items-center[^']*'/);
assert.ok(linkClass, "the link className is a single literal");
const link = linkClass[0];

assert.ok(
  !/\b2xl:(text-|px-|gap-|block)/.test(file),
  "nothing in this component grows at 2xl: the header container is capped at max-w-7xl, so a 2xl step makes the row wider than the box it sits in",
);

assert.ok(
  /\bxl:(gap-|px-|text-)/.test(link),
  "the row still tightens at xl, where the container is at its widest",
);

console.log("header-nav-fits-its-row: ok — RTL overflow on the scrollable side, no 2xl growth");
