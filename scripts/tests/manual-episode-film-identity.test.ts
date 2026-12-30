import assert from "node:assert/strict";
import {
  ManualEpisodePlacementError,
  buildManualEpisodeQueueRow,
  type ManualEpisodePlacement,
} from "../../src/features/social/services/manual-episode-placement";

// A handmade film is identified by its bytes.
//
// The queue row's key used to be `requestId ?? fileSha256`, so the same file placed under two
// request ids produced two keys, two rows and two uploads - which is how the Ibrahim episode went
// out on 26 and 29 December. These assertions pin the key to the film.

const SHA = "a".repeat(64);
const OTHER_SHA = "b".repeat(64);

function placement(overrides: Partial<ManualEpisodePlacement> = {}): ManualEpisodePlacement {
  return {
    requestId: null,
    videoUrl: "https://github.com/zikrmediaofficial-Main/Zikr/releases/download/media-archive-2026-12-20/ibrahim.mp4",
    title: "أنبياء الله — الحلقة ٦: إبراهيم عليه السلام",
    description: "الأصنام والنار",
    durationSeconds: 230,
    approver: "owner",
    approvedAt: "2026-12-26T10:00:00.000Z",
    fileSha256: SHA,
    manifestPath: "scripts/clay-series/manifests/ibrahim.json",
    audience: "general",
    ...overrides,
  };
}

const first = buildManualEpisodeQueueRow(placement({ requestId: "request-one" }));
const second = buildManualEpisodeQueueRow(placement({ requestId: "request-two" }));

assert.equal(
  first.automation_key,
  second.automation_key,
  "the same bytes under two request ids are one film, so they must produce one key",
);
assert.ok(first.automation_key.includes(SHA), "the key carries the film's sha256");
assert.ok(!first.automation_key.includes("request-one"), "and never the request id");
assert.equal(first.metadata.fileSha256, SHA, "the row carries the hash the placement guard reads");

const otherFilm = buildManualEpisodeQueueRow(placement({ fileSha256: OTHER_SHA }));
assert.notEqual(otherFilm.automation_key, first.automation_key, "different bytes are a different film");

// The override exists, and it cannot be silent.
assert.throws(
  () => buildManualEpisodeQueueRow(placement({ allowReupload: true })),
  (error: unknown) =>
    error instanceof ManualEpisodePlacementError && error.reason === "reupload_reason_missing",
  "placing the same film again without a reason must be refused",
);

const overridden = buildManualEpisodeQueueRow(placement({ allowReupload: true, reuploadReason: "the first row was deleted by mistake" }));
const override = (overridden.metadata as Record<string, unknown>).reuploadOverride as Record<string, unknown> | undefined;
assert.ok(override, "an override is recorded on the row");
assert.equal(override?.reason, "the first row was deleted by mistake", "with the reason that allowed it");

console.log("manual episode identity: the film is its bytes, and an override has to say why.");
