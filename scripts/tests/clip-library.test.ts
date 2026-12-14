import assert from "node:assert/strict";
import { ClipLibraryVideoProvider } from "../../src/features/videos/providers/clip-library-provider";
import { CLIP_SEQUENCE_MAX_SHOTS, isClipLibraryRightsSnapshotValid, pickClip, pickClipSequence, validateClipRow, type ClipLibraryRow, type ClipLibraryStore } from "../../src/features/videos/providers/clip-library";
import { createVideoProviderRouter } from "../../src/features/videos/providers/provider-router";
import { getVideoEngineConfig, type VideoGenerationInput } from "../../src/features/videos/providers/types";

const previousCloudName = process.env.CLOUDINARY_CLOUD_NAME;
process.env.CLOUDINARY_CLOUD_NAME = "clip-library-test";

const base: ClipLibraryRow = {
  id: "a", title: "Moon", category: "dua", audience: "general", video_url: "https://res.cloudinary.com/clip-library-test/video/upload/v123456/approved/moon.mp4",
  cloudinary_public_id: "approved/moon",
  width: 720, height: 1280, duration_seconds: 8, audio_muted: true, source_kind: "flow_manual",
  rights_license: "Flow terms", rights_evidence: "flow-export-1", rights_reviewer: "owner", rights_reviewed_at: "2026-11-28T00:00:00Z",
  status: "approved", times_used: 0, created_at: "2026-11-28T00:00:00Z",
};
const input: VideoGenerationInput = { requestId: "r1", title: "t", description: "d", category: "dua", text: "x", format: "vertical", language: "ar" };

assert.equal(validateClipRow(base).ok, true);
assert.equal(validateClipRow({ ...base, status: "pending" }).ok, false);
assert.equal(validateClipRow({ ...base, audio_muted: false }).ok, false, "unmuted clips are rejected");
assert.equal(validateClipRow({ ...base, width: 640, height: 360 }).ok, false, "below 720p is rejected");
assert.equal(validateClipRow({ ...base, video_url: "http://x.test/a.mp4" }).ok, false);
assert.equal(validateClipRow({ ...base, video_url: "https://evil.example/video/upload/a.mp4" }).ok, false, "arbitrary https hosts are rejected");
assert.equal(validateClipRow({ ...base, cloudinary_public_id: "different/id" }).ok, false, "Cloudinary public ID must match");
assert.equal(validateClipRow({ ...base, video_url: base.video_url.replace("clip-library-test", "other-cloud") }).ok, false, "foreign Cloudinary tenants are rejected");
assert.equal(validateClipRow({ ...base, category: "kids" }).ok, false, "Kids category must use the Kids audience");
assert.equal(validateClipRow({ ...base, rights_evidence: " " }).ok, false, "undocumented clips are rejected");

assert.equal(pickClip([], input), null);
assert.equal(pickClip([{ ...base, audience: "kids" }], input), null, "audience must match");
assert.equal(pickClip([{ ...base, category: "story" }], input), null, "category must match");
assert.equal(pickClip([{ ...base, width: 1280, height: 720 }], input), null, "orientation must match");
assert.equal(pickClip([{ ...base, id: "b", times_used: 3 }, { ...base, id: "c", times_used: 1 }], input)?.id, "c", "least used wins");
assert.equal(pickClip([{ ...base, id: "g", category: "general" }, { ...base, id: "d", times_used: 5 }], input)?.id, "d", "exact category beats general");
assert.equal(pickClip([{ ...base, id: "g", category: "general" }], input)?.id, "g");
assert.equal(pickClip([{ ...base, id: "k", category: "kids", audience: "kids" }], { ...input, audience: "kids", category: "story" })?.id, "k");

assert.equal(pickClip([{ ...base, id: "p", times_used: 9 }, { ...base, id: "q", times_used: 0 }], { ...input, preferredClipId: "p" })?.id, "p", "chosen scene wins over balance");
assert.equal(pickClip([{ ...base, id: "q" }], { ...input, preferredClipId: "missing" }), null, "chosen scene is never silently swapped");
assert.equal(pickClip([{ ...base, id: "p", audience: "kids" }], { ...input, preferredClipId: "p" }), null, "chosen scene still obeys audience");
// Shot variation: one eight-second clip looped for two minutes reads as a still image, so a
// normal pick takes several distinct approved clips and the render cuts between them.
const library: ClipLibraryRow[] = [
  { ...base, id: "one", times_used: 0, created_at: "2026-11-28T00:00:00Z" },
  { ...base, id: "two", times_used: 0, created_at: "2026-11-28T00:00:01Z" },
  { ...base, id: "three", times_used: 0, created_at: "2026-11-28T00:00:02Z" },
  { ...base, id: "general-one", category: "general", times_used: 0, created_at: "2026-11-28T00:00:03Z" },
  { ...base, id: "wrong-orientation", width: 1280, height: 720 },
  { ...base, id: "not-approved", status: "pending" },
];
const sequence = pickClipSequence(library, input);
assert.ok(sequence.length > 1, "a normal pick returns several clips");
assert.ok(sequence.length <= CLIP_SEQUENCE_MAX_SHOTS, "the sequence stays inside the shot budget");
assert.equal(new Set(sequence.map((row) => row.id)).size, sequence.length, "no clip repeats inside one sequence");
assert.equal(sequence[0].id, "one", "requested category and least used comes first");
assert.ok(sequence.every((row) => row.id !== "wrong-orientation"), "orientation still gates the sequence");
assert.ok(sequence.every((row) => row.id !== "not-approved"), "unapproved clips never enter a sequence");
assert.deepEqual(
  pickClipSequence(library, input).map((row) => row.id),
  sequence.map((row) => row.id),
  "sequence order is deterministic",
);
assert.equal(pickClipSequence(library, input, undefined, 2).length, 2, "the caller can ask for fewer shots");
assert.equal(pickClip(library, input)?.id, sequence[0].id, "pickClip stays the first shot of the sequence");
assert.deepEqual(
  pickClipSequence(library, { ...input, preferredClipId: "two" }).map((row) => row.id),
  ["two"],
  "an explicitly chosen scene is never turned into a sequence",
);
assert.deepEqual(pickClipSequence(library, { ...input, preferredClipId: "missing" }), [], "a missing chosen scene returns nothing");

assert.equal(getVideoEngineConfig({} as NodeJS.ProcessEnv).clipLibraryEnabled, false, "clip library is off by default");
assert.equal(getVideoEngineConfig({ CLIP_LIBRARY_ENABLED: "true" } as unknown as NodeJS.ProcessEnv).clipLibraryEnabled, true);
const rights = {
  clipId: "a", category: "dua", audience: "general", sourceKind: "flow_manual",
  cloudinaryPublicId: "approved/moon", license: "Flow terms", evidence: "flow-export-1",
  reviewedBy: "owner", reviewedAt: "2026-11-28T00:00:00Z", audioMuted: true,
  width: 720, height: 1280, durationSeconds: 8,
};
assert.equal(isClipLibraryRightsSnapshotValid(rights, { clipId: "a", category: "dua", audience: "general" }), true);
assert.equal(isClipLibraryRightsSnapshotValid({ ...rights, evidence: "" }, { clipId: "a", category: "dua", audience: "general" }), false);
assert.equal(isClipLibraryRightsSnapshotValid({ ...rights, audience: "kids" }, { clipId: "a", category: "dua", audience: "general" }), false);
assert.equal(isClipLibraryRightsSnapshotValid({ ...rights, cloudinaryPublicId: "../secret" }, { clipId: "a", category: "dua", audience: "general" }), false);
const kidsRights = {
  ...rights, category: "kids", audience: "kids", cloudinaryPublicId: "approved/kids-moon",
};
assert.equal(isClipLibraryRightsSnapshotValid(kidsRights, { clipId: "kid-clip", category: "kids", audience: "kids" }), false, "clip ID must match the selected request");
assert.equal(isClipLibraryRightsSnapshotValid({ ...kidsRights, clipId: "kid-clip" }, { clipId: "kid-clip", category: "kids", audience: "kids" }), true, "Kids requests accept an isolated Kids clip rights snapshot");
assert.equal(isClipLibraryRightsSnapshotValid({ ...kidsRights, audience: "general", clipId: "kid-clip" }, { clipId: "kid-clip", category: "kids", audience: "kids" }), false, "Kids snapshot audience cannot be downgraded");

(async () => {
  const used: string[] = [];
  const store: ClipLibraryStore = { listApproved: async () => [base], markUsed: async (id) => { used.push(id); } };
  assert.equal(await new ClipLibraryVideoProvider(store, false).isAvailable(), false);
  assert.equal(await new ClipLibraryVideoProvider(null, true).isAvailable(), false);
  const provider = new ClipLibraryVideoProvider(store, true);
  assert.equal(await provider.isAvailable(), true);
  const ok = await provider.generate(input);
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.videoUrls, [ok.videoUrl], "a single approved clip yields a one-shot sequence");
  assert.equal(ok.audioPresent, false);
  assert.equal(ok.provider, "clip_library");
  assert.equal(ok.clipLibraryRights?.cloudinaryPublicId, "approved/moon");
  assert.equal(ok.clipLibraryRights?.audioMuted, true);
  assert.deepEqual(used, ["a"]);

  // Router: disabled by default, so the template renderer wins; enabled and ordered, the clip wins.
  const template = async () => ({ ok: true, provider: "template" as const, localPath: "/tmp/t.mp4" });
  const off = await createVideoProviderRouter(template, { VIDEO_PROVIDER_ORDER: "clip_library" } as unknown as NodeJS.ProcessEnv, { clipStore: store }).generate(input);
  assert.equal(off.provider, "template", "default off");
  const on = await createVideoProviderRouter(template, { VIDEO_FREE_ONLY: "true", VIDEO_AI_ENABLED: "false", VIDEO_PROVIDER_ORDER: "template", CLIP_LIBRARY_ENABLED: "true" } as unknown as NodeJS.ProcessEnv, { clipStore: store }).generate(input);
  assert.equal(on.provider, "clip_library");
  const noMatch = await createVideoProviderRouter(template, { VIDEO_PROVIDER_ORDER: "clip_library", CLIP_LIBRARY_ENABLED: "true" } as unknown as NodeJS.ProcessEnv, { clipStore: { listApproved: async () => [], markUsed: async () => {} } }).generate(input);
  assert.equal(noMatch.provider, "template", "falls back to the template renderer when no clip matches");
  if (previousCloudName === undefined) delete process.env.CLOUDINARY_CLOUD_NAME;
  else process.env.CLOUDINARY_CLOUD_NAME = previousCloudName;
  console.log("Clip library contract passed: Cloudinary tenant/public ID, rights, muted, 720p, balanced multi-shot pick, AI-off routing, and fallback.");
})();
