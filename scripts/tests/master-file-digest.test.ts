import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import {
  filenameDigestTag,
  filenameDigestTags,
  recordedMasterDigest,
  releaseAssetDigest,
  releaseAssetOf,
  verifyApprovedMasterBytes,
} from "@/features/videos/services/master-file-digest";

/**
 * The negative test for the thing that stopped publishing on 2026-12-21.
 *
 * The approval fingerprint hashed the master URL, so moving a film to the media release changed the
 * fingerprint while the approval still described the same bytes. The publisher refused row 14c2c009
 * at 06:00Z for a URL disagreement, the repair moved the rows to the release URL, and the row was
 * then refused for a fingerprint disagreement. These assertions pin the replacement: the published
 * file is identified by its sha256, the approval by the digest it records, and a row that records
 * none is refused by name rather than by URL.
 */

const BYTES = Buffer.from("a film about a film about bytes");
const SHA = createHash("sha256").update(BYTES).digest("hex");
const TAG = SHA.slice(0, 16);

const RELEASE_URL =
  "https://github.com/zikrmediaofficial-Main/Zikr/releases/download/media-archive-2026-12-20/auto-" + TAG + ".mp4";
const UNTAGGED_URL = "https://cdn.example/film.mp4";

function bytesFetch(bytes: Buffer): typeof fetch {
  return (async () => new Response(new Uint8Array(bytes))) as unknown as typeof fetch;
}

function recordingFetch(bytes: Buffer): { fetchImpl: typeof fetch; calls: () => number } {
  let calls = 0;
  const fetchImpl = (async () => {
    calls += 1;
    return new Response(new Uint8Array(bytes));
  }) as unknown as typeof fetch;
  return { fetchImpl, calls: () => calls };
}

test("the archive tag is read from the file name, not from the host", () => {
  assert.equal(filenameDigestTag(RELEASE_URL), TAG);
  assert.equal(
    filenameDigestTag("https://res.cloudinary.com/dcuveyab9/video/upload/v1797753904/auto-" + TAG + ".mp4"),
    TAG,
  );
  // A render whose name carried no digest keeps its name and gets the archive's own 8-hex tag on top.
  assert.equal(
    filenameDigestTag(
      "https://github.com/zikrmediaofficial-Main/Zikr/releases/download/media-archive-2026-12-20/auto-adhkar-evening-16-" + TAG + "-427498ee.mp4",
    ),
    TAG,
  );
  // A handmade film's name carries a word and an 8-hex tag, which is not a digest prefix.
  assert.equal(filenameDigestTag("https://github.com/o/r/releases/download/t/saleh-ep5-0b9514b0.mp4"), null);
  assert.equal(filenameDigestTag("https://github.com/o/r/releases/download/t/lut-ep1-b4b22a4c.mp4"), null);
  assert.equal(filenameDigestTag(UNTAGGED_URL), null);
  assert.equal(filenameDigestTag(null), null);
});

test("only a release download URL is a release asset", () => {
  assert.deepEqual(releaseAssetOf(RELEASE_URL), {
    owner: "zikrmediaofficial-Main",
    repo: "Zikr",
    tag: "media-archive-2026-12-20",
    asset: "auto-" + TAG + ".mp4",
  });
  assert.equal(releaseAssetOf("https://github.com/zikrmediaofficial-Main/Zikr/releases/tag/media-archive-2026-12-20"), null);
  assert.equal(releaseAssetOf("https://res.cloudinary.com/dcuveyab9/video/upload/v1/x.mp4"), null);
});

test("a recorded digest is the approval's statement about the bytes", () => {
  assert.equal(recordedMasterDigest({ manualEpisodeApproval: { fileSha256: SHA } }), SHA);
  assert.equal(recordedMasterDigest({ approvedFileSha256: SHA.toUpperCase() }), SHA);
  assert.equal(recordedMasterDigest({ automatedVideoQa: { fileSha256: SHA } }), SHA);
  assert.equal(recordedMasterDigest({ approvalSnapshotHash: SHA }), null, "a URL-derived fingerprint is not a file digest");
});

test("the release's own digest is preferred over reading the bytes", async () => {
  const calls: string[] = [];
  const fetchImpl = (async (input: RequestInfo | URL) => {
    calls.push(String(input));
    return new Response(JSON.stringify({
      assets: [{ name: "auto-" + TAG + ".mp4", digest: "sha256:" + SHA }],
    }), { status: 200 });
  }) as unknown as typeof fetch;
  assert.equal(await releaseAssetDigest(RELEASE_URL, fetchImpl), SHA);
  assert.equal(calls.length, 1);
  // Second call for the same release is served from the process cache.
  assert.equal(await releaseAssetDigest(RELEASE_URL, fetchImpl), SHA);
  assert.equal(calls.length, 1);
});

test("the published file matches the recorded digest", async () => {
  const verdict = await verifyApprovedMasterBytes({
    videoUrl: UNTAGGED_URL,
    requestContent: { manualEpisodeApproval: { fileSha256: SHA } },
    allowFilenameTag: false,
    preferBytes: true,
    fetchImpl: bytesFetch(BYTES),
  });
  assert.equal(verdict.ok, true);
  assert.equal(verdict.ok && verdict.approvedBy, "recorded");
});

test("a swapped file fails against the recorded digest and names both", async () => {
  const verdict = await verifyApprovedMasterBytes({
    videoUrl: UNTAGGED_URL,
    requestContent: { manualEpisodeApproval: { fileSha256: "0".repeat(64) } },
    allowFilenameTag: false,
    preferBytes: true,
    fetchImpl: bytesFetch(BYTES),
  });
  assert.equal(verdict.ok, false);
  assert.match(verdict.ok === false ? verdict.reason : "", /the published file's sha256 is [a-f0-9]{64} and the approval records 0{64}/);
});

test("a row with no recorded digest is refused by name, and nothing is fetched", async () => {
  const { fetchImpl, calls } = recordingFetch(BYTES);
  const verdict = await verifyApprovedMasterBytes({
    videoUrl: RELEASE_URL,
    requestContent: { approvalSnapshotHash: "2ab0ff7590fc643507ac29a55ef394a8c8155f646b51b94be0fef7c4654049a1" },
    allowFilenameTag: false,
    fetchImpl,
  });
  assert.equal(verdict.ok, false);
  assert.match(verdict.ok === false ? verdict.reason : "", /records no file digest/);
  assert.equal(calls(), 0, "an unverifiable row must not cost a download");
});

test("the archive tag is accepted only against the bytes it names", async () => {
  const tagged = await verifyApprovedMasterBytes({
    videoUrl: RELEASE_URL,
    requestContent: {},
    allowFilenameTag: true,
    preferBytes: true,
    fetchImpl: bytesFetch(BYTES),
  });
  assert.equal(tagged.ok, true);
  assert.equal(tagged.ok && tagged.approvedBy, "filename-tag");

  const swapped = await verifyApprovedMasterBytes({
    videoUrl: RELEASE_URL,
    requestContent: {},
    allowFilenameTag: true,
    preferBytes: true,
    fetchImpl: bytesFetch(Buffer.from("different bytes under the same name")),
  });
  assert.equal(swapped.ok, false);
});

test("a name that carries the film hash and the digest is read by the digest", async () => {
  // 2026-12-26: both fresh Quran films were named <filmHash>-<digest16> and refused, because the
  // parser read the film hash. The digest sits second and is the tag the bytes agree with.
  const filmHash = "64e93968a663e3eb";
  const url =
    "https://github.com/zikrmediaofficial-Main/Zikr/releases/download/media-archive-2026-12-20/auto-quran-khatmah-film-" +
    filmHash + "-" + TAG + ".mp4";
  assert.deepEqual(filenameDigestTags(url), [filmHash, TAG]);

  const accepted = await verifyApprovedMasterBytes({
    videoUrl: url,
    requestContent: {},
    allowFilenameTag: true,
    preferBytes: true,
    fetchImpl: bytesFetch(BYTES),
  });
  assert.equal(accepted.ok, true, "the digest tag after the film hash is the one that counts");
  assert.equal(accepted.ok && accepted.approvedBy, "filename-tag");

  const swapped = await verifyApprovedMasterBytes({
    videoUrl: url,
    requestContent: {},
    allowFilenameTag: true,
    preferBytes: true,
    fetchImpl: bytesFetch(Buffer.from("a different film under the same two tags")),
  });
  assert.equal(swapped.ok, false, "a file that matches neither tag is still refused");
  assert.match(swapped.ok === false ? swapped.reason : "", /carries [a-f0-9]{16} or [a-f0-9]{16}/);
});

test("a handmade film's name proves nothing and is refused by name", async () => {
  const { fetchImpl, calls } = recordingFetch(BYTES);
  const verdict = await verifyApprovedMasterBytes({
    videoUrl: "https://github.com/o/r/releases/download/t/saleh-ep5-0b9514b0.mp4",
    requestContent: {},
    allowFilenameTag: true,
    fetchImpl,
  });
  assert.equal(verdict.ok, false);
  assert.match(verdict.ok === false ? verdict.reason : "", /records no file digest/);
  assert.equal(calls(), 0);
});

test("an unreadable file is refused rather than assumed", async () => {
  const verdict = await verifyApprovedMasterBytes({
    videoUrl: UNTAGGED_URL,
    requestContent: { manualEpisodeApproval: { fileSha256: SHA } },
    allowFilenameTag: false,
    preferBytes: true,
    fetchImpl: (async () => new Response("gone", { status: 404 })) as unknown as typeof fetch,
  });
  assert.equal(verdict.ok, false);
  assert.match(verdict.ok === false ? verdict.reason : "", /could not be read/);
});
