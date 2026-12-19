/**
 * The motion rule, tested on the films it must pass and the films it must refuse.
 *
 * The rule used to demand a change in every second, and that refused the form: a verse card holds its
 * page while the recitation plays. Measured on the published films, the seconds between two page turns
 * read 0-9% and the page turn reads 43-99%, so the old rule passed only the films whose background was
 * detailed enough to show the camera move. These cases pin the new question - how long does it hold -
 * and keep the defect the rule exists for: a film that freezes.
 */
import assert from "node:assert/strict";

import {
  MOTION_FRAME_CHANGE_FLOOR,
  MOTION_LONG_FORM_STILL_RUN_LIMIT_SECONDS,
  MOTION_STILL_RUN_LIMIT_SECONDS,
  motionVerdict,
  stillRuns,
} from "../../src/features/videos/services/film-motion";

/** A film of `seconds` one-second pairs, still except at the given page turns. */
function cardFilm(seconds: number, pageTurnEvery: number): number[] {
  return Array.from({ length: seconds }, (_, index) =>
    (index + 1) % pageTurnEvery === 0 ? 0.8 : 0.02
  );
}

// The shape the factory makes: a page held for six seconds, then a turn.
const card = cardFilm(40, 7);
const cardRuns = stillRuns(card);
assert.equal(cardRuns.longestStillSeconds, 6);
assert.ok(cardRuns.movingSeconds >= 5);
assert.equal(
  motionVerdict(card).ok,
  true,
  "a card that turns its page every seven seconds ships"
);

// Two ayahs in twenty-five seconds holds each page for about twelve: still the form.
const twoAyahs = cardFilm(25, 13);
assert.equal(stillRuns(twoAyahs).longestStillSeconds, 12);
assert.equal(
  motionVerdict(twoAyahs).ok,
  true,
  "a two-ayah film holds its page for twelve seconds and ships"
);

// The film that was refused: nine of its ten samples landed on a turn, one in a hold. The old rule
// failed it on that one sample; the new one asks how long the hold was, and it was ordinary.
const refused772dee31 = cardFilm(25, 11);
const verdict772 = motionVerdict(refused772dee31);
assert.equal(
  verdict772.ok,
  true,
  "a hold that lasts ten seconds is not a freeze"
);
assert.ok(
  verdict772.runs.longestStillSeconds <= MOTION_STILL_RUN_LIMIT_SECONDS
);

// The defect the rule was written for: the look saturates and the film sits still for the rest of it.
const frozenTail = [...cardFilm(21, 7), ...Array.from({ length: 30 }, () => 0)];
const frozen = motionVerdict(frozenTail);
assert.equal(frozen.ok, false);
assert.equal(!frozen.ok && frozen.runs.longestStillSeconds, 30);
assert.match(
  !frozen.ok ? frozen.reason : "",
  /holds still for 30 seconds from 22s/
);

// A card drawn once and held: no page turns at all, nothing moves.
const still = motionVerdict(Array.from({ length: 40 }, () => 0));
assert.equal(still.ok, false);
assert.match(!still.ok ? still.reason : "", /never changes/);

// The bound is a limit, not a target: a hold of exactly the limit passes, one second more does not.
const atLimit = [
  ...Array.from({ length: MOTION_STILL_RUN_LIMIT_SECONDS }, () => 0.01),
  0.9,
  0.9,
];
assert.equal(
  motionVerdict(atLimit).ok,
  true,
  "a hold of exactly the limit passes"
);
const pastLimit = [
  ...Array.from({ length: MOTION_STILL_RUN_LIMIT_SECONDS + 1 }, () => 0.01),
  0.9,
  0.9,
];
assert.equal(
  motionVerdict(pastLimit).ok,
  false,
  "one second past the limit does not"
);

// A long-form film holds one page across a long ayah, and its bound is the wider one.
const longHold = [...Array.from({ length: 25 }, () => 0.01), 0.9, 0.9];
assert.equal(
  motionVerdict(longHold).ok,
  false,
  "twenty-five seconds is too long for a card"
);
assert.equal(
  motionVerdict(longHold, {
    limitSeconds: MOTION_LONG_FORM_STILL_RUN_LIMIT_SECONDS,
  }).ok,
  true,
  "and it is inside the long-form bound"
);

// A second changes when more than the floor of its pixels move, and the page turns are far above it.
assert.ok(card.filter(value => value >= MOTION_FRAME_CHANGE_FLOOR).length > 0);
assert.ok(0.02 < MOTION_FRAME_CHANGE_FLOOR && 0.8 > MOTION_FRAME_CHANGE_FLOOR);

console.log(
  "film-motion: a held page ships, a frozen tail is refused by name, a card drawn once is refused, and the bound is a limit"
);
