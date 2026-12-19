/**
 * The publish-side rights check: an unregistered recitation is refused at dispatch, not warned about.
 *
 * The build-side gate has refused these since December; the publish side had nothing, and publish is where
 * an existing row becomes a dispatched video. Each refusal below is a film that could otherwise reach the
 * channel without a licence anyone can point at.
 */
import assert from "node:assert/strict";

import { assertApprovedAudioSource, missingRightsFields } from "../../src/features/media/services/video-audio-source";
import { readFileSync } from "node:fs";
import { hasApprovedAudioSource } from "../../src/features/social/services/social-publishing";

assert.deepEqual(
  assertApprovedAudioSource({ sourceId: "aqib-azeez-cc0", urls: ["bundled-quran://surah/105"] }),
  { ok: true, sourceId: "aqib-azeez-cc0" },
);
assert.equal(
  assertApprovedAudioSource({ sourceId: "aqib-azeez-cc0", urls: ["https://commons.wikimedia.org/wiki/File:105.mp3"] }).ok,
  true,
);

const unnamed = assertApprovedAudioSource({ sourceId: null, urls: ["bundled-quran://surah/105"] });
assert.equal(unnamed.ok, false);
assert.match(!unnamed.ok ? unnamed.reason : "", /names no recitation source/);

const unregistered = assertApprovedAudioSource({ sourceId: "alafasy", urls: ["bundled-quran://surah/105"] });
assert.equal(unregistered.ok, false);
// The refusal must name the sources the register actually holds, not a list frozen when the register
// had one entry: adding a source is a change to the register, not a change to this assertion. It still
// has to name every one of them, so a message that names none, or names a source that is not there,
// fails here.
assert.match(!unregistered.ok ? unregistered.reason : "", /not in the rights register \(/);
const REGISTER = JSON.parse(readFileSync("scripts/clay-series/recitation/approved-sources.json", "utf8"));
for (const source of REGISTER.sources) {
  assert.ok(
    (!unregistered.ok ? unregistered.reason : "").includes(source.id),
    "the refusal must name " + source.id + ", which the register holds",
  );
}

// A row may name a source by an older spelling. wikimedia-commons-bundled and aqib-azeez-cc0 are the
// same CC0 source, and a literal comparison called a clean film a defect on 2026-12-18. The alias must
// resolve, and an id that is neither a source nor an alias must still be refused.
const aliased = assertApprovedAudioSource({
  sourceId: "wikimedia-commons-bundled",
  urls: ["https://commons.wikimedia.org/wiki/File:105.mp3"],
});
assert.equal(aliased.ok, true, "an alias the register declares must resolve to its source");
assert.equal(assertApprovedAudioSource({ sourceId: "wikimedia-commons-bundled", urls: [] }).ok, false);

const mirror = assertApprovedAudioSource({ sourceId: "aqib-azeez-cc0", urls: ["https://mirror.example.test/105.mp3"] });
assert.equal(mirror.ok, false);
assert.match(!mirror.ok ? mirror.reason : "", /mirror\.example\.test.*not the host of the approved source/);

assert.equal(assertApprovedAudioSource({ sourceId: "aqib-azeez-cc0", urls: ["http://commons.wikimedia.org/105.mp3"] }).ok, false);

const silent = assertApprovedAudioSource({ sourceId: "aqib-azeez-cc0", urls: [] });
assert.equal(silent.ok, false);
assert.match(!silent.ok ? silent.reason : "", /plays no audio/);

assert.equal(assertApprovedAudioSource({ sourceId: "aqib-azeez-cc0", urls: ["105.mp3"] }).ok, false);

assert.equal(
  assertApprovedAudioSource({
    sourceId: "aqib-azeez-cc0",
    urls: ["bundled-quran://surah/105", "https://evil.example.test/bed.mp3"],
  }).ok,
  false,
);

console.log("approved-audio-source: an unregistered, unnamed, claimed or plain-http recitation is refused at dispatch");

// The two positions the register has to be read from, asserted on the sources rather than assumed,
// because a call site that is deleted in a refactor fails no behaviour test until a film ships.
const worker = readFileSync("scripts/jobs/template-video-automation.ts", "utf8");
assert.match(
  worker,
  /const rights = assertApprovedAudioSource\(\{ sourceId: recitationSourceId, urls: playedAudio \}\)/u,
  "the render path reads the same register before it spends a render",
);
assert.match(
  worker,
  /const playsRecitation = Boolean\(recitationSourceId\) \|\|[\s\S]{0,120}?bundled-quran:\/\//u,
  "and it only does so for a film that plays a recitation - a TTS narration has no register entry",
);
assert.match(
  worker,
  /const playedAudio = \[content\.audioUrl, source\.audioUrl\]/u,
  "and it checks every URL the film will play, not only the one on the row",
);
assert.match(
  worker,
  /video rejected at render: \$\{rights\.reason\}/u,
  "a refused film says why at render, in the same words the publish side uses",
);
const publisher = readFileSync("src/features/social/services/social-publishing.ts", "utf8");
assert.match(
  publisher,
  /assertApprovedAudioSource\(\{ sourceId: recitationSourceId, urls: \[audioUrl, \.\.\.declaredAudioUrls\] \}\)/u,
  "the publish path still refuses an unregistered recitation at dispatch, and checks every file the row declares",
);

console.log("approved audio source: refused at both ends - render and dispatch");

// The row path, not the function and not the call site: a queue row whose audio source is not in the
// register must be STOPPED by the publish path's own entry point. A behaviour test proves the function
// refuses, and a source assertion proves the call still exists; neither proves a row in the queue is
// actually held. Presence is not execution, and this is the third fact.
const row = (content: Record<string, unknown>) => ({ id: "queue-row-1" }) as never;
const request = (content: Record<string, unknown> | null) => ({ content }) as never;

assert.equal(
  hasApprovedAudioSource(row({ recitationSourceId: "aqib-azeez-cc0", audioUrl: "bundled-quran://surah/107" }), request({ recitationSourceId: "aqib-azeez-cc0", audioUrl: "bundled-quran://surah/107" })),
  true,
  "a registered recitation on the bundled copy passes the row path",
);
assert.equal(
  hasApprovedAudioSource(row({ recitationSourceId: "alafasy", audioUrl: "bundled-quran://surah/107" }), request({ recitationSourceId: "alafasy", audioUrl: "bundled-quran://surah/107" })),
  false,
  "a row naming a source that is not in the register is refused, not warned about",
);
assert.equal(
  hasApprovedAudioSource(row({ audioUrl: "bundled-quran://surah/107" }), request({ audioUrl: "bundled-quran://surah/107" })),
  false,
  "and a row that names no source at all is refused - this is the shape that held ten rows on 2026-12-18",
);
assert.equal(
  hasApprovedAudioSource(row({ recitationSourceId: "aqib-azeez-cc0", audioUrl: "https://mirror.example.test/107.mp3" }), request({ recitationSourceId: "aqib-azeez-cc0", audioUrl: "https://mirror.example.test/107.mp3" })),
  false,
  "a registered id playing a copy from someone else's host is refused at the row",
);
assert.equal(
  hasApprovedAudioSource(row({ audioUrl: "https://cdn.example.test/tts.mp3" }), request({ audioUrl: "https://cdn.example.test/tts.mp3" })),
  true,
  "a TTS narration has no register entry to check and is not blocked by this gate",
);
assert.equal(
  hasApprovedAudioSource(row({}), request(null)),
  true,
  "a row with no request snapshot cannot be judged here and is left to the other gates",
);

// A film that plays four ayahs plays four files. Naming one of them in `audioUrl` and leaving the rest
// unrecorded is a half-truth in the field whose job is to prove where the audio came from, so the set is
// declared in `recitationAudioUrls` and every entry is checked. One unapproved host in the set refuses the
// whole row - otherwise a film could list its approved file and play three others.
assert.equal(
  hasApprovedAudioSource(
    row({ recitationSourceId: "aqib-azeez-cc0", audioUrl: "https://commons.wikimedia.org/wiki/File:105.mp3", recitationAudioUrls: ["https://commons.wikimedia.org/wiki/File:106.mp3"] }),
    request({ recitationSourceId: "aqib-azeez-cc0", audioUrl: "https://commons.wikimedia.org/wiki/File:105.mp3", recitationAudioUrls: ["https://commons.wikimedia.org/wiki/File:106.mp3"] }),
  ),
  true,
  "a declared set of approved-host files passes",
);
assert.equal(
  hasApprovedAudioSource(
    row({ recitationSourceId: "aqib-azeez-cc0", audioUrl: "https://commons.wikimedia.org/wiki/File:105.mp3", recitationAudioUrls: ["https://commons.wikimedia.org/wiki/File:106.mp3", "https://mirror.example.test/107.mp3"] }),
    request({ recitationSourceId: "aqib-azeez-cc0", audioUrl: "https://commons.wikimedia.org/wiki/File:105.mp3", recitationAudioUrls: ["https://commons.wikimedia.org/wiki/File:106.mp3", "https://mirror.example.test/107.mp3"] }),
  ),
  false,
  "one file in the declared set from another host refuses the row, so the set cannot hide an unapproved copy",
);
assert.equal(
  hasApprovedAudioSource(
    row({ recitationSourceId: "aqib-azeez-cc0", recitationAudioUrls: ["https://commons.wikimedia.org/wiki/File:106.mp3"] }),
    request({ recitationSourceId: "aqib-azeez-cc0", recitationAudioUrls: ["https://commons.wikimedia.org/wiki/File:106.mp3"] }),
  ),
  true,
  "a per-ayah film may declare its files without a single audioUrl",
);

console.log("approved audio source: a queue row on an unregistered source is stopped by the publish path");

// The register itself. A source that loads and cannot say what licenses it is worse than one that
// refuses to load: the film would dispatch on a name with nothing to point at. licence and
// licence_url are what the runtime can see; evidence is what a reader checks the claim against, and
// it lives in the register even though the generated module drops it.
for (const source of REGISTER.sources) {
  const entry = source as Record<string, unknown>;
  for (const field of ["licence", "licence_url"]) {
    const value = entry[field];
    assert.equal(
      typeof value === "string" && value.trim().length > 0,
      true,
      `${source.id} records no ${field}: every source in the rights register must say what licenses it`,
    );
  }
  // The evidence is the register's own citations, so it is a map rather than one string: each entry
  // has to say what it is evidence of and where to read it.
  const evidence = entry.evidence;
  assert.equal(
    typeof evidence === "object" && evidence !== null && !Array.isArray(evidence),
    true,
    `${source.id} records no evidence: a licence nobody can check is a claim, not a licence`,
  );
  const citations = Object.entries(evidence as Record<string, unknown>);
  assert.ok(citations.length > 0, `${source.id} records an empty evidence map`);
  for (const [what, where] of citations) {
    assert.equal(
      typeof where === "string" && where.trim().length > 0,
      true,
      `${source.id} records evidence "${what}" with nothing to read`,
    );
  }
}

// And the refusal, exercised rather than assumed: the runtime branch that refuses a source with no
// rights fields can only be reached by a register that lost one, so the helper is called directly.
assert.deepEqual(missingRightsFields({ licence: "CC0 1.0", licenceUrl: "https://example.test/cc0" }), []);
assert.deepEqual(missingRightsFields({ licence: "", licenceUrl: "https://example.test/cc0" }), ["licence"]);
assert.deepEqual(missingRightsFields({ licenceUrl: "https://example.test/cc0" }), ["licence"]);
assert.deepEqual(missingRightsFields({}), ["licence", "licenceUrl"]);
