import assert from "node:assert/strict";
import {
  cairoDay,
  cairoDeliverySlot,
  resolveDueOccasionReminders,
  type OccasionDeliverySource,
} from "../../src/features/occasions/services/occasion-reminder-delivery";

const ramadan: OccasionDeliverySource = {
  slug: "ramadan",
  title_ar: "بداية شهر رمضان",
  hijri_month: 9,
  hijri_day: 1,
  gregorian_date: null,
  occasion_reminders: [
    { days_before: 1, title_ar: "غدًا أول رمضان", body_ar: "جهّز وردك", is_enabled: true },
    { days_before: 7, title_ar: "استعد لرمضان", body_ar: null, is_enabled: true },
    { days_before: 0, title_ar: "أول رمضان", body_ar: null, is_enabled: false },
  ],
};

// The Cairo day is the day the reminder fires on, so a UTC evening that is already
// tomorrow in Cairo must not be treated as the same day.
assert.equal(cairoDay(new Date("2027-02-07T22:30:00Z")), "2027-02-08");

// 09:00 Cairo in February is UTC+2, and in August it is UTC+3 because Egypt observes DST.
assert.equal(cairoDeliverySlot("2027-02-07"), "2027-02-07T07:00:00.000Z");
assert.equal(cairoDeliverySlot("2027-08-01"), "2027-08-01T06:00:00.000Z");

// A disabled reminder never becomes a delivery, and a reminder whose own day is not
// today is not planned.
const onTheDay = resolveDueOccasionReminders([ramadan], new Date("2027-02-07T10:00:00+02:00"));
assert.deepEqual(onTheDay.map((item) => [item.occasionSlug, item.daysBefore]), [["ramadan", 1]]);
assert.equal(onTheDay[0]?.scheduledAt, "2027-02-07T07:00:00.000Z");
assert.equal(onTheDay[0]?.titleAr, "غدًا أول رمضان");

const quietDay = resolveDueOccasionReminders([ramadan], new Date("2027-02-03T10:00:00+02:00"));
assert.deepEqual(quietDay, []);

// Seven days before Ramadan 1448 (2027-02-08) is 2027-02-01, which is planned exactly once.
const weekBefore = resolveDueOccasionReminders([ramadan], new Date("2027-02-01T10:00:00+02:00"));
assert.deepEqual(weekBefore.map((item) => item.daysBefore), [7]);

console.log("Occasion reminder delivery planning contract passed.");
