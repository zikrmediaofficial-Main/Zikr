import assert from "node:assert/strict";
import {
  assertNarrationFitsAutoCeiling,
  AUTO_FILM_MAX_SECONDS_DEFAULT,
  estimatedNarrationSeconds,
  narrationCharacterBudget,
} from "../../src/features/videos/services/render-duration";

// Rule: a script that cannot render is refused where it is written, with the message the render
// would have given, instead of becoming a failed row hours later.
//
// The ceiling does not move. 30 seconds is a measurement (2026-12-17: films of 25s or less earned a
// median 28.5 views, longer ones 3.0), so the defect this closes is the enforcement point, not the
// number. On 2026-12-20 six requests died at render this way, five of them written by hand.

const ceiling = AUTO_FILM_MAX_SECONDS_DEFAULT;
assert.equal(ceiling, 30, "the auto ceiling is a measurement and must not move to fit content");

// The boundary is exact: the budget in characters is what the renderer's own arithmetic allows.
const budget = narrationCharacterBudget(ceiling);
assert.equal(budget, 321, `expected a 321-character budget at a 30s ceiling, got ${budget}`);
assert.ok(estimatedNarrationSeconds("ا".repeat(budget)) + 0.8 <= ceiling, "the last permitted length must fit");
assert.ok(estimatedNarrationSeconds("ا".repeat(budget + 1)) + 0.8 > ceiling, "one character more must not fit");

// The maximum permitted script is accepted.
assert.doesNotThrow(
  () => assertNarrationFitsAutoCeiling("ا".repeat(budget)),
  "a script of exactly the permitted length must be accepted at enqueue",
);

// One character over is refused at enqueue, and the message names both numbers the way the
// renderer's does, so a person reading the form learns the same thing a failed row would tell them.
let message = "";
assert.throws(
  () => assertNarrationFitsAutoCeiling("ا".repeat(budget + 1)),
  (error: unknown) => {
    message = error instanceof Error ? error.message : String(error);
    return true;
  },
);
assert.match(message, /التعليق أطول من حد الفيديو الآلي/, "the refusal must be the renderer's own message");
assert.match(message, /30\.0/, "the refusal must name the ceiling");
assert.match(message, /اختصار التعليق|اختصر التعليق/, "the refusal must tell the writer what to do");

// The six rows that failed on 2026-12-20 needed 42.2 to 46.4 seconds of audio. Each one is refused
// here now, and the shortest of them is refused by more than ten seconds of narration.
for (const seconds of [42.2, 44.0, 46.4]) {
  const characters = Math.ceil((seconds - 0.8) * 11);
  assert.throws(
    () => assertNarrationFitsAutoCeiling("ا".repeat(characters)),
    /التعليق أطول من حد الفيديو الآلي/,
    `a ${seconds}s narration must be refused at enqueue`,
  );
}

// An empty or missing script is not a length problem: the renderer's own "no text" refusal owns that
// case, and this guard must not become a second, differently worded refusal for it.
assert.doesNotThrow(() => assertNarrationFitsAutoCeiling(""));

console.log(`narration-ceiling-at-enqueue: ok (budget ${budget} characters at ${ceiling}s)`);
