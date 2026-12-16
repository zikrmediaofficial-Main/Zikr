import assert from "node:assert/strict";

import { groupByProgramme, programmeOf, toEpisode, PROGRAMMES } from "../../src/features/admin/video-library/group";

// The programme a row belongs to is the only thing that puts an episode on a shelf, and it has been
// sitting unread in a json column while the queue showed every programme in one list.

assert.equal(programmeOf({ workflow: "layl-program" }), "layl-program");
assert.equal(programmeOf({ workflow: "kids-series" }), "kids-series");
assert.equal(programmeOf({ workflow: "ai-video-studio" }), null, "a studio request is not an episode");
assert.equal(programmeOf({}), null);
assert.equal(programmeOf(null), null);
assert.equal(programmeOf("layl-program"), null, "a string is not a content object");

const request = (id: string, workflow: string, createdAt: string, extra: Record<string, unknown> = {}) => ({
  id,
  title: "حلقة " + id,
  status: "completed",
  created_at: createdAt,
  content: { workflow, ...extra },
});

const episode = toEpisode(request("a", "layl-program", "2026-12-01T00:00:00Z", { episodeNumber: 4, seriesTitle: "دقيقتين مع ليل" }));
assert.equal(episode?.episodeNumber, 4);
assert.equal(episode?.seriesTitle, "دقيقتين مع ليل");
assert.equal(toEpisode(request("b", "ai-video-studio", "2026-12-01T00:00:00Z")), null);

const grouped = groupByProgramme([
  request("old", "layl-program", "2026-12-01T00:00:00Z"),
  request("new", "layl-program", "2026-12-10T00:00:00Z"),
  request("kid", "kids-series", "2026-12-05T00:00:00Z"),
  request("other", "ai-video-studio", "2026-12-06T00:00:00Z"),
]);

assert.deepEqual(grouped.byProgramme["layl-program"].map((row) => row.id), ["new", "old"], "newest first");
assert.equal(grouped.byProgramme["kids-series"].length, 1);
assert.equal(grouped.byProgramme["hady-program"].length, 0, "a programme with no rows is an empty shelf, not a missing one");
assert.equal(grouped.ungrouped, 1, "what the shelf leaves out is counted rather than dropped");

// Every programme in the list gets a shelf, so the page never has to invent one.
assert.deepEqual(
  Object.keys(grouped.byProgramme).sort(),
  PROGRAMMES.map((programme) => programme.key).sort(),
);

console.log("video-library-programs: rows group by their own workflow, newest first, and the rest is counted");
