import assert from "node:assert/strict";

import { describePublicationEvidence } from "../../src/features/social/services/publication-evidence";

// An empty answer from a broken join is not evidence. A film's publication was read through
// videos.metadata->>videoGenerationRequestId, and when that link is absent the read comes back empty for
// a reason that has nothing to do with the film. So the sentence has to say what it found AND whether the
// link it could have used even exists.

const catalog = (over: Partial<Parameters<typeof describePublicationEvidence>[0]["catalog"] & object> = {}) => ({
  id: "19786c65-e895-4ffc-8daf-6cbf60efa7f5",
  published: false,
  youtube_id: null as string | null,
  metadata: {} as Record<string, unknown> | null,
  ...over,
});

assert.match(
  describePublicationEvidence({ catalog: null, social: [] }),
  /no catalog row exists/,
  "a missing row is said out loud, not read as 'no publication'",
);

const noLinkNoRows = describePublicationEvidence({ catalog: catalog(), social: [] });
assert.match(noLinkNoRows, /publication: none recorded/);
assert.match(noLinkNoRows, /no metadata link to a request/, "the sentence says the join could not have worked");

const linkedNoRows = describePublicationEvidence({
  catalog: catalog({ metadata: { videoGenerationRequestId: "7d877d47-c03f-47f3-9d84-6d6f075c3ef8" } }),
  social: [],
});
assert.match(linkedNoRows, /linked to request 7d877d47/);
assert.match(linkedNoRows, /publication: none recorded/, "with the link present, 'none' is evidence");

const published = describePublicationEvidence({
  catalog: catalog({ published: true, youtube_id: "abc123", metadata: { videoGenerationRequestId: "r" } }),
  social: [
    { id: "s1", status: "published", target_platforms: ["youtube", "facebook"], published_at: "2026-12-30T10:00:00.000Z", video_url: null },
    { id: "s2", status: "failed", target_platforms: ["youtube"], published_at: null, video_url: null },
  ],
});
assert.match(published, /catalog published=true/);
assert.match(published, /youtube_id abc123/);
assert.match(published, /publication: youtube\+facebook at 2026-12-30T10:00:00.000Z/, "the published row is the evidence, the failed one is not");
assert.doesNotMatch(published, /s2/);

console.log("publication-evidence: ok (the read says what it found and whether the link existed at all)");
