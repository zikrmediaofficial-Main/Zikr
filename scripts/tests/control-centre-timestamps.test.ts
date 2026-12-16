import assert from "node:assert/strict";
import { cairoStampAr } from "../../src/features/admin/video-control/control-centre";

// «آخر تغيير» is the field that makes the panel attributable: it is what tells the owner when a switch moved
// and by whose hand. Printed as the raw column it was «2026-12-10T09:02:00.000Z», which he can only use by
// adding two hours in his head. The stamps are asserted here against Cairo times worked out independently.

// Cairo is UTC+2 in December: 09:02Z is 11:02 there.
assert.equal(
  cairoStampAr("2026-12-10T09:02:00.000Z"),
  "10 ديسمبر 2026، 11:02 ص بتوقيت القاهرة",
  "a December stamp is read on the Cairo clock",
);
assert.equal(
  cairoStampAr("2026-12-10T09:02:00.000Z").includes("09:02"),
  false,
  "the stored UTC hour must not be what he reads",
);
assert.equal(cairoStampAr("2026-12-10T09:02:00.000Z").includes("Z"), false, "no ISO suffix reaches the screen");

// The date turns over in Cairo while UTC is still on the previous day: 22:30Z on the 15th is 00:30 on the 16th.
assert.equal(
  cairoStampAr("2026-12-15T22:30:00.000Z"),
  "16 ديسمبر 2026، 12:30 ص بتوقيت القاهرة",
  "a stamp that crosses midnight carries the Cairo date, not the UTC one",
);

// And the summer offset is the other one: 20:30Z on 1 July is 23:30 in Cairo, not 22:30.
assert.equal(
  cairoStampAr("2026-07-01T20:30:00.000Z").startsWith("1 يوليو 2026، 11:30 م"),
  true,
  "the summer offset is the Cairo one too",
);

// No row and a broken value both say nothing rather than inventing a time.
assert.equal(cairoStampAr(null), "", "no version row means no stamp");
assert.equal(cairoStampAr("not a date"), "", "an unreadable value is not a time");

console.log("control centre: a switch's last change is read on the Cairo clock, not as a stored UTC column.");
