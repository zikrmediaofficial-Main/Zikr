import assert from "node:assert/strict";
import {
  DEFAULT_MASTER_RETENTION_DAYS,
  decideMasterRetention,
  missingRebuildFields,
  summarizeMasterRetention,
} from "../lib/video-master-retention.mjs";

const now = new Date("2026-12-13T00:00:00Z");
const old = "2026-11-01T00:00:00Z";
const complete = {
  sourceId: "quran:93:5",
  category: "quran",
  voice: "محمود خليل الحصري",
  template: "dawn",
  palette: "gold",
  durationSeconds: 32,
  text: "فَإِنَّ مَعَ الْعُسْرِ يُسْرًا",
  timingSource: "alignment",
};

// The only case that deletes: confirmed elsewhere, master present, record complete, old enough.
assert.equal(
  decideMasterRetention({ record: complete, youtubeId: "abc123", hasMaster: true, createdAt: old, now, retentionDays: 30 }).reason,
  "purged",
);

// A film that is not confirmed elsewhere is never deleted, whatever else is true.
assert.equal(
  decideMasterRetention({ record: complete, youtubeId: "", hasMaster: true, createdAt: old, now, retentionDays: 30 }).reason,
  "not-confirmed-on-youtube",
);
assert.equal(
  decideMasterRetention({ record: complete, youtubeId: null, hasMaster: true, createdAt: old, now, retentionDays: 30 }).action,
  "skip",
);

// A record missing any rebuild field keeps its film, and names the field.
const partial = { ...complete, palette: "" };
const incomplete = decideMasterRetention({ record: partial, youtubeId: "abc", hasMaster: true, createdAt: old, now, retentionDays: 30 });
assert.equal(incomplete.reason, "record-incomplete");
assert.deepEqual(incomplete.missing, ["palette"]);

// Timing that was never recorded cannot be rebuilt exactly, so it counts as missing.
assert.deepEqual(missingRebuildFields({ ...complete, timingSource: "none" }), ["timingSource"]);
assert.deepEqual(missingRebuildFields({}), [
  "sourceId", "category", "voice", "template", "palette", "durationSeconds", "text", "timingSource",
]);

// Age gates work, and an unknown age is a skip rather than an assumption.
assert.equal(
  decideMasterRetention({ record: complete, youtubeId: "abc", hasMaster: true, createdAt: "2026-12-01T00:00:00Z", now, retentionDays: 30 }).reason,
  "younger-than-retention",
);
assert.equal(
  decideMasterRetention({ record: complete, youtubeId: "abc", hasMaster: true, createdAt: null, now, retentionDays: 30 }).reason,
  "unknown-age",
);
assert.equal(
  decideMasterRetention({ record: complete, youtubeId: "abc", hasMaster: true, createdAt: "not a date", now, retentionDays: 30 }).reason,
  "unknown-age",
);
// A missing or nonsensical retention window falls back to the default, never to zero days.
assert.equal(
  decideMasterRetention({ record: complete, youtubeId: "abc", hasMaster: true, createdAt: "2026-12-01T00:00:00Z", now, retentionDays: Number.NaN }).reason,
  "younger-than-retention",
);
assert.equal(DEFAULT_MASTER_RETENTION_DAYS, 30);

// No master means nothing to delete, which is not a purge and not a defect.
assert.equal(
  decideMasterRetention({ record: complete, youtubeId: "abc", hasMaster: false, createdAt: old, now, retentionDays: 30 }).reason,
  "no-master",
);

// The run summary separates "kept on purpose" from "kept because the record is broken".
const summary = summarizeMasterRetention([
  decideMasterRetention({ record: complete, youtubeId: "a", hasMaster: true, createdAt: old, now, retentionDays: 30 }),
  decideMasterRetention({ record: complete, youtubeId: "", hasMaster: true, createdAt: old, now, retentionDays: 30 }),
  decideMasterRetention({ record: partial, youtubeId: "b", hasMaster: true, createdAt: old, now, retentionDays: 30 }),
  decideMasterRetention({ record: { ...complete, voice: "" }, youtubeId: "c", hasMaster: true, createdAt: old, now, retentionDays: 30 }),
]);
assert.equal(summary.purge, 1);
assert.equal(summary.skipped["not-confirmed-on-youtube"], 1);
assert.equal(summary.skipped["record-incomplete"], 2);
assert.equal(summary.incompleteFields.palette, 1);
assert.equal(summary.incompleteFields.voice, 1);

console.log("Video master retention contract passed: purge only when confirmed elsewhere and rebuildable, and every skip is named.");

// The licence window: a recitation film's master past one week goes whether or not
// the film is confirmed, because a retained recording is the accumulating breach.
const twelveDaysAgo = "2026-12-01T00:00:00Z";
const licence = decideMasterRetention({
  record: complete, youtubeId: "", hasMaster: true, createdAt: twelveDaysAgo, now, retentionDays: 30, licenceBound: true,
});
assert.equal(licence.action, "purge");
assert.equal(licence.reason, "licence-window");
assert.equal(licence.rebuildable, true, "a complete record means the film can be re-rendered on confirmation");

// Inside the week it is still held, because the licence only bites at seven days.
assert.equal(
  decideMasterRetention({ record: complete, youtubeId: "", hasMaster: true, createdAt: "2026-12-11T00:00:00Z", now, retentionDays: 30, licenceBound: true }).reason,
  "not-confirmed-on-youtube",
);

// An incomplete record does not buy the master more time, but the decision says so.
const licenceIncomplete = decideMasterRetention({
  record: { ...complete, timingSource: "none" }, youtubeId: "", hasMaster: true, createdAt: twelveDaysAgo, now, retentionDays: 30, licenceBound: true,
});
assert.equal(licenceIncomplete.action, "purge");
assert.equal(licenceIncomplete.rebuildable, false);
assert.deepEqual(licenceIncomplete.missing, ["timingSource"]);

// A non-recitation film keeps the old behaviour: unconfirmed is never purged.
assert.equal(
  decideMasterRetention({ record: { ...complete, category: "hadith" }, youtubeId: "", hasMaster: true, createdAt: twelveDaysAgo, now, retentionDays: 30, licenceBound: false }).reason,
  "not-confirmed-on-youtube",
);
