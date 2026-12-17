// One unread page on a small sweep is a flake, and the sweep must say so once.
//
// The tolerance was a bare fraction: floor(asked.length * 0.1). The admin surface asks for 8
// pages, so the limit was 0, and a single page the host refused failed the run while the console
// line beside it printed "unmeasured, recorded and not fatal on its own". Those two statements
// cannot both be true about the same page. The limit now has a floor of one page, and the console
// line reads the verdict instead of describing it.

import assert from "node:assert/strict";

import { sweepVerdict } from "../contrast-pixels.mjs";

const asked = ["/a", "/b", "/c", "/d", "/e", "/f", "/g", "/h"];

// The case that shipped: 8 pages asked for, 1 unread. This used to fail.
const one = sweepVerdict({ askedPages: asked, unmeasured: [{ path: "/a" }], baselinePages: {} });
assert.equal(one.limit, 1, "an 8-page sweep tolerates one page");
assert.equal(one.fail, false, "one unread page of eight does not fail the run");
assert.deepEqual(one.reasons, [], "and it gives no reason to fail");

// The floor does not make silence free: two unread pages of eight still fail.
const two = sweepVerdict({ askedPages: asked, unmeasured: [{ path: "/a" }, { path: "/b" }], baselinePages: {} });
assert.equal(two.fail, true, "two unread pages of eight fail the run");
assert.match(two.reasons[0], /above the 1-page tolerance/, "and the reason names the limit that was exceeded");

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
