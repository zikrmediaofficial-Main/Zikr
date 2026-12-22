import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments, stripSqlComments } from "../lib/source-code.mjs";
import {
  describeRetiredRows,
  queueRetirementReason,
  retiredRowMetadata,
} from "../../src/features/social/services/queue-retirement";
import { evaluateStall } from "../jobs/publish-stall-guard";

// On 2026-12-17 three rows lost their media and stayed status='queued' with a null video_url. Nothing in the
// queue could tell them from rows waiting their turn, so the stall guard counted them as due work and reported
// a publishing stall for nine hours. The rows were the stall. A row that cannot publish is retired: kept for
// the record, never selected again, and counted separately by the guard.

const videoRow = (overrides: Record<string, unknown> = {}) => ({
  content_type: "quran_video",
  video_url: "https://res.cloudinary.com/zikr/video/upload/film.mp4",
  metadata: {},
  ...overrides,
});

// What makes a row undeliverable, and nothing else.
assert.equal(
  queueRetirementReason(videoRow({ video_url: null })),
  "missing_video_url",
  "a video row with no file can never publish",
);
assert.equal(queueRetirementReason(videoRow({ video_url: "   " })), "missing_video_url", "a blank file is no file");
assert.equal(queueRetirementReason(videoRow()), null, "a video row with a file is left alone");
assert.equal(
  queueRetirementReason(videoRow({ metadata: { sourceMediaMissing: true } })),
  "source_media_missing",
  "a row that already declares its media missing is retired whatever its url still holds",
);
assert.equal(
  queueRetirementReason({ content_type: "written_post", video_url: null, metadata: {} }),
  null,
  "a written post has no file to miss",
);
// A late row, a blocked approval, a failed attempt: all of these can still publish, so the sweep must not
// touch them. Retiring them would hide real work instead of a dead row.
assert.equal(
  queueRetirementReason(videoRow({ metadata: { attempts: 5, videoCatalogApprovalBlocked: true } })),
  null,
  "a row blocked on approval is still work, not a retirement",
);

// The retired row keeps its own fields and gains the flag every existing gate already reads.
const retiredMetadata = retiredRowMetadata(
  { audioUrl: "bundled-quran://surah/106", deferredSlots: [{ kind: "audio_needs_refetch" }] },
  "missing_video_url",
  "2026-12-17T09:00:00.000Z",
);
assert.equal(retiredMetadata.sourceMediaMissing, true, "the older flag is set too, so every gate refuses it");
assert.deepEqual(retiredMetadata.retired, { reason: "missing_video_url", at: "2026-12-17T09:00:00.000Z" });
assert.equal(retiredMetadata.audioUrl, "bundled-quran://surah/106", "the row keeps what it knew");
assert.deepEqual(
  retiredRowMetadata(null, "source_media_missing", "2026-12-17T09:00:00.000Z").retired,
  { reason: "source_media_missing", at: "2026-12-17T09:00:00.000Z" },
  "a row with no metadata still gets the record",
);

// The guard's line, and the reason it exists: retired is not waiting.
assert.equal(describeRetiredRows(0), null, "nothing retired says nothing");
assert.match(String(describeRetiredRows(3)), /^3 row\(s\) retired/, "three retired rows are counted as three");

// A guard cycle with nothing queued and three retired rows is not a stall caused by those rows.
const quietCycle = evaluateStall({
  queued: [],
  now: Date.parse("2026-12-17T09:00:00.000Z"),
  graceMinutes: 90,
  silenceHours: 14,
  lastPublishedAt: Date.parse("2026-12-16T06:00:00.000Z"),
});
assert.equal(quietCycle.stalled, false, "retired rows are not in the queued set, so they cannot make a stall");

// The three code paths that have to agree, pinned as source contracts because the queue itself needs a database.
const publisher = stripComments(readFileSync("src/features/social/services/social-publishing.ts", "utf8"));
assert.match(
  publisher,
  /const statusPriority: SocialQueueStatus\[\] = \["partial", "queued", "failed"\];/,
  "the publisher never selects a retired row",
);
assert.match(
  publisher,
  /"queued" \| "processing" \| "published" \| "awaiting_creator" \| "partial" \| "failed" \| "retired";/,
  "the status union knows retired, and the inbox state a delivered draft leaves behind",
);
assert.match(publisher, /async function retireUndeliverableQueueRows\(\)/, "the sweep exists");
assert.match(publisher, /await retireUndeliverableQueueRows\(\);\s*\n\s*await recoverStaleSocialPublishItems\(\);/, "and runs before the candidate query, in the same claim");
assert.match(
  publisher,
  /social_publish_queue\?status=eq\.queued&or=\(scheduled_at\.is\.null,scheduled_at\.lte\.\$\{now\}\)&created_at=gte\.\$\{createdSince\}&select=id,content_type,video_url,metadata,updated_at/,
  "the sweep reads only due queued rows, with the fields the rule needs",
);
assert.match(
  publisher,
  /social_publish_queue\?id=eq\.\$\{encodeURIComponent\(row\.id\)\}&status=eq\.queued&updated_at=eq\.\$\{encodeURIComponent\(row\.updated_at\)\}/,
  "and retires a row only if it is still queued at the version it read",
);

const guard = stripComments(readFileSync("scripts/jobs/publish-stall-guard.ts", "utf8"));
assert.match(guard, /status=eq\.queued&select=id,title,scheduled_at/, "the guard still asks the queue only for waiting rows");
assert.match(guard, /status=eq\.retired&select=id/, "and counts retired rows separately");
assert.match(guard, /retiredRows: retiredRows\.length,/, "the count travels in the report");
assert.match(guard, /Retired rows: /, "and is printed in the alert, so a quiet channel names its retired rows");

const migration = stripSqlComments(readFileSync("supabase/migrations/20261217213000_social_publish_queue_retired_status.sql", "utf8"));
assert.match(migration, /DROP CONSTRAINT IF EXISTS social_publish_queue_status_check/, "the old check is dropped by name");
assert.match(
  migration,
  /CHECK \(status IN \('queued','processing','published','partial','failed','retired'\)\)/,
  "and the new one admits retired without losing a status that already exists",
);

console.log("queue retirement: a row that cannot publish is retired, kept, and counted apart from the rows that are waiting");
