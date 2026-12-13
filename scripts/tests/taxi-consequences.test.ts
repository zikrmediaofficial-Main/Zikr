import assert from "node:assert/strict";
import test from "node:test";

import {
  POINTS_LIMIT,
  POINTS_WARN,
  SETTLE_QUEUE_HOURS,
  SETTLE_WINDOW_HOURS,
  SUSPENSION_SHIFTS,
  faresUnlocked,
  issueTicket,
  licenceAfter,
  payFare,
  pointsAfterCleanShift,
  reputationAfter,
  settleTicket,
  type Licence,
} from "../../src/lib/games/taxi-consequences";

const clean: Licence = { points: 0, warned: false, suspendedShifts: 0 };

test("a kerb clip costs money and no points, a red light costs both", () => {
  const kerb = issueTicket("kerb", 0);
  const red = issueTicket("red-light", 0);
  assert.equal(kerb.points, 0);
  assert.ok(red.fine > kerb.fine);
  assert.equal(red.points, 3);
});

test("settling at the window is half price inside forty-eight hours", () => {
  const ticket = issueTicket("wrong-lane", 10);
  const settled = settleTicket(ticket, 10 + SETTLE_WINDOW_HOURS);
  assert.equal(settled.refused, null);
  assert.equal(settled.amount, Math.round(ticket.fine / 2));
  assert.equal(settled.queueHours, SETTLE_QUEUE_HOURS);
});

test("settling is refused after the window, for a serious ticket, and twice", () => {
  const late = issueTicket("wrong-lane", 0);
  assert.equal(settleTicket(late, SETTLE_WINDOW_HOURS + 1).refused, "expired");
  const serious = issueTicket("collision", 0);
  assert.equal(settleTicket(serious, 1).refused, "serious");
  const once = issueTicket("kerb", 0);
  assert.equal(settleTicket({ ...once, settled: true }, 1).refused, "already-settled");
});

test("points warn at nine and take the licence at twelve", () => {
  let licence = clean;
  for (let i = 0; i < 3; i += 1) licence = licenceAfter(licence, issueTicket("red-light", 0));
  assert.equal(licence.points, POINTS_WARN);
  assert.equal(licence.warned, true);
  assert.equal(licence.suspendedShifts, 0);
  licence = licenceAfter(licence, issueTicket("red-light", 0));
  assert.equal(licence.suspendedShifts, SUSPENSION_SHIFTS);
  assert.equal(licence.points, 0);
  assert.ok(POINTS_LIMIT > POINTS_WARN);
});

test("a suspension counts down in shifts, then points clear one a shift", () => {
  let licence: Licence = { points: 4, warned: false, suspendedShifts: SUSPENSION_SHIFTS };
  licence = pointsAfterCleanShift(licence);
  assert.equal(licence.suspendedShifts, SUSPENSION_SHIFTS - 1);
  assert.equal(licence.points, 4);
  licence = pointsAfterCleanShift(licence);
  assert.equal(licence.suspendedShifts, 0);
  licence = pointsAfterCleanShift(licence);
  assert.equal(licence.points, 3);
});

test("tickets come off the fare, and a fare that cannot cover them leaves a debt", () => {
  assert.deepEqual(payFare(500, [120, 180]), { fare: 500, tickets: 300, net: 200 });
  assert.equal(payFare(100, [450]).net, -350);
});

test("reputation moves on time, tickets and mood, and stays inside zero to five", () => {
  assert.ok(reputationAfter({ stars: 3, onTime: true, tickets: 0, mood: 1 }) > 3);
  assert.ok(reputationAfter({ stars: 3, onTime: false, tickets: 2, mood: -1 }) < 3);
  assert.equal(reputationAfter({ stars: 0, onTime: false, tickets: 3, mood: -1 }), 0);
  assert.equal(reputationAfter({ stars: 5, onTime: true, tickets: 0, mood: 1 }), 5);
  assert.equal(faresUnlocked(5), "long");
  assert.equal(faresUnlocked(2), "short");
});
