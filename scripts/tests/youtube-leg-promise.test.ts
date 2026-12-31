import assert from "node:assert/strict";
import {
  countsTowardSlotsAhead,
  isYoutubeLeg,
  partitionYoutubeDeferralCandidates,
} from "../../src/features/social/services/youtube-leg-promise";

// Who waits when the YouTube quota is spent.
//
// The case: 31 December 2026, five slots a day against a five-upload cap, so the backlog budget is
// max(0, remaining - slotsStillAhead) = 0 every day. The 16:00 slot's YouTube leg was moved to a leg
// row scheduled at the next quota-day boundary - and a row sitting exactly on that boundary was
// backlog by construction, so it was deferred again the next day, and the next. The film that had
// already waited a day lost every race to a film that had waited none.

const DAY_START = new Date("2026-12-31T08:00:00Z"); // Pacific midnight
const WINDOW_END = new Date("2027-01-01T08:00:00Z"); // the next quota-day boundary
const NOW = new Date("2026-12-31T14:00:00Z"); // 16:00 Cairo, the slot that deferred

const slot = (id: string, at: string) => ({ id, scheduled_at: at, metadata: {} as Record<string, unknown> });
const leg = (id: string, at: string, of: string) => ({ id, scheduled_at: at, metadata: { youtubeLegOf: of } });

// A day of five slots, plus the leg a deferral created yesterday.
const day = [
  slot("slot-0630", "2026-12-31T04:30:00Z"),
  slot("slot-0800", "2026-12-31T06:00:00Z"),
  slot("slot-1600", "2026-12-31T14:00:00Z"),
  slot("slot-2000", "2026-12-31T18:00:00Z"),
  slot("slot-2130", "2026-12-31T19:30:00Z"),
  leg("leg-7cbd7864", WINDOW_END.toISOString(), "row-ddd20373"),
];

// The leg is recognised by its own marker and nothing else.
assert.equal(isYoutubeLeg(day[5]), true);
assert.equal(isYoutubeLeg(day[2]), false);
assert.equal(isYoutubeLeg({ metadata: { youtubeLegOf: "   " } }), false);
assert.equal(isYoutubeLeg({ metadata: null }), false);

// RED before the fix: the boundary leg was backlog, so it was deferred. Asserted as the old rule, so
// a future change that quietly restores it fails here.
const oldRule = (row: { scheduled_at: string | null }) => {
  const due = row.scheduled_at ? Date.parse(row.scheduled_at) : Number.NaN;
  return Number.isFinite(due) && due > NOW.getTime() && due < WINDOW_END.getTime();
};
assert.equal(oldRule(day[5]), false, "under the old rule the leg was backlog, which is the starvation");

// GREEN with the fix: the leg is a slot and never a deferral candidate.
const partition = partitionYoutubeDeferralCandidates(day, NOW, WINDOW_END);
assert.equal(partition.slots.includes(day[5]), true, "the leg must be a promise, not backlog");
assert.equal(partition.backlog.includes(day[5]), false);
// The slots still ahead are the two after now, and the leg with them: three uploads reserved.
assert.equal(partition.slots.length, 3);

// The reservation counts the leg, which is what makes the budget honest.
assert.equal(countsTowardSlotsAhead(day[5], NOW, WINDOW_END), true);
assert.equal(countsTowardSlotsAhead(day[3], NOW, WINDOW_END), true);
assert.equal(countsTowardSlotsAhead(day[0], NOW, WINDOW_END), false, "a slot already past is not ahead");
assert.equal(countsTowardSlotsAhead(day[4], NOW, WINDOW_END), true);
// A non-leg exactly on the boundary keeps the ordinary rule: it is not inside the window.
assert.equal(countsTowardSlotsAhead(slot("boundary", WINDOW_END.toISOString()), NOW, WINDOW_END), false);

// And the row that created the leg - a plain row with no marker - is still deferrable when it is
// backlog, so the fix does not stop the quota from being enforced at all.
const plainBacklog = { id: "plain", scheduled_at: null, metadata: {} as Record<string, unknown> };
assert.equal(partitionYoutubeDeferralCandidates([plainBacklog], NOW, WINDOW_END).backlog.length, 1);

console.log("youtube-leg-promise: a deferred leg is a promise, so the oldest promise wins and a slot slips instead");
