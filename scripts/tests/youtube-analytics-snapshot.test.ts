import assert from "node:assert/strict";
import {
  buildAnalyticsReportPath,
  buildAnalyticsWindow,
  summarizeAnalyticsReport,
} from "../../src/features/videos/services/youtube-analytics-snapshot";

const now = new Date("2026-12-02T09:00:00.000Z");
const window = buildAnalyticsWindow(now);
assert.equal(window.endDate, "2026-12-02");
assert.equal(window.startDate, "2025-12-03", "the window covers 365 days inclusive");

const path = buildAnalyticsReportPath(window);
assert.ok(path.startsWith("https://youtubeanalytics.googleapis.com/v2/reports?"));
assert.ok(path.includes("ids=channel%3D%3DMINE"), "the channel is addressed as channel==MINE");
assert.ok(path.includes("metrics=estimatedMinutesWatched%2Cviews%2CaverageViewDuration"));

const payload = {
  columnHeaders: [{ name: "averageViewDuration" }, { name: "estimatedMinutesWatched" }, { name: "views" }],
  rows: [[96, 120, 75]],
};
const snapshot = summarizeAnalyticsReport(payload, window, now.toISOString());
assert.ok(snapshot);
assert.equal(snapshot.watchHours, 2, "120 minutes is two watch hours");
assert.equal(snapshot.views, 75);
assert.equal(snapshot.averageViewMinutes, 1.6, "96 seconds is 1.6 minutes");
assert.equal(snapshot.periodStart, window.startDate);

assert.equal(summarizeAnalyticsReport({ columnHeaders: [], rows: [] }, window, now.toISOString()), null, "an empty report yields no snapshot");
assert.equal(summarizeAnalyticsReport(null, window, now.toISOString()), null, "a malformed report yields no snapshot");

const missingMetric = summarizeAnalyticsReport({ columnHeaders: [{ name: "views" }], rows: [[12]] }, window, now.toISOString());
assert.ok(missingMetric);
assert.equal(missingMetric.watchHours, 0, "a missing column reads as zero rather than NaN");
assert.equal(missingMetric.views, 12);

console.log("YouTube analytics snapshot contracts passed.");
