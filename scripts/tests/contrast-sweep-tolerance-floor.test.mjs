// A page that cannot be measured fails the sweep, and the sweep says so once.
//
// The tolerance is a bare fraction: floor(asked.length * 0.1). The admin surface asks for 8 pages,
// so the limit is 0 and a single page the host refused fails the run - the right direction, and the
// reason a floor of one was removed again on 2026-12-17: a floor let a page through unlooked at
// while the run reported a pass.

import assert from "node:assert/strict";

import { sweepVerdict } from "../contrast-pixels.mjs";

const asked = ["/a", "/b", "/c", "/d", "/e", "/f", "/g", "/h"];

// The case that matters: 8 pages asked for, 1 unread. A page nobody looked at is not a pass.
const one = sweepVerdict({ askedPages: asked, unmeasured: [{ path: "/a" }], baselinePages: {} });
assert.equal(one.limit, 0, "an 8-page sweep tolerates no unread page");
assert.equal(one.fail, true, "one unread page of eight fails the run");
assert.match(one.reasons[0], /above the 0-page tolerance/, "and the reason names the limit that was exceeded");

// The fraction still binds on a sweep big enough to earn it: 20 pages tolerate one.
const twenty = Array.from({ length: 20 }, (_, i) => "/p" + i);
const big = sweepVerdict({ askedPages: twenty, unmeasured: [{ path: "/p0" }], baselinePages: {} });
assert.equal(big.limit, 2, "a 20-page sweep tolerates two");
assert.equal(big.fail, false, "one unread page of twenty is inside the tolerance");

// A page that measured clean in the baseline and cannot be read now is still its own reason,
// whatever the count.
const regression = sweepVerdict({
  askedPages: asked,
  unmeasured: [{ path: "/a" }],
  baselinePages: { floor: 4.5, "/a": [{ below: 0, ratio: 7.2 }] },
});
assert.equal(regression.fail, true, "a page that was clean and is now unreadable fails on its own");

// The tenth still binds on a sweep big enough to have ten.
const many = Array.from({ length: 40 }, (_, index) => `/p${index}`);
const eleven = many.slice(0, 11).map((path) => ({ path }));
assert.equal(sweepVerdict({ askedPages: many, unmeasured: eleven, baselinePages: {} }).limit, 4, "a 40-page sweep tolerates four");
assert.equal(sweepVerdict({ askedPages: many, unmeasured: eleven, baselinePages: {} }).fail, true, "eleven unread of forty fails");

console.log("contrast sweep tolerance floor: ok");
