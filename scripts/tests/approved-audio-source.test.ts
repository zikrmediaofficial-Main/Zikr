/**
 * The publish-side rights check: an unregistered recitation is refused at dispatch, not warned about.
 *
 * The build-side gate has refused these since December; the publish side had nothing, and publish is where
 * an existing row becomes a dispatched video. Each refusal below is a film that could otherwise reach the
 * channel without a licence anyone can point at.
 */
import assert from "node:assert/strict";

import { assertApprovedAudioSource } from "../../src/features/media/services/video-audio-source";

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
assert.match(!unregistered.ok ? unregistered.reason : "", /not in the rights register \(aqib-azeez-cc0\)/);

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
