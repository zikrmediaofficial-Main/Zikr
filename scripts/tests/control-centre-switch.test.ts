import assert from "node:assert/strict";
import { switchLabelAr } from "../../src/features/admin/video-control/control-centre";

// A control centre that renders a switch backwards is worse than one that renders nothing: the owner presses
// "turn publishing on" and turns it off. So the mapping from the stored value to the word on screen is a
// tested function, not a ternary in a page.

assert.equal(switchLabelAr(true), "مفتوح", "a stored true reads as open");
assert.equal(switchLabelAr(false), "مقفول", "a stored false reads as closed");
assert.equal(switchLabelAr(20), "20", "a number setting prints as its value");
assert.equal(switchLabelAr(null), "غير مضبوط", "a setting that was never written is not the same as one that is off");
// The dangerous inversion, stated as its own assertion so a future edit cannot introduce it quietly.
assert.notEqual(switchLabelAr(true), switchLabelAr(false));
assert.equal(switchLabelAr(true) === "مقفول", false, "true must never render as closed");

console.log("control centre: switch values render as themselves, and true is never closed.");
