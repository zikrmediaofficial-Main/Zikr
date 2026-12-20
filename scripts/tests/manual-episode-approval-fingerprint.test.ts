/**
 * The rule under test: a handmade film carries the approval fingerprint the publish gate needs.
 *
 * On 2026-12-20 Badr's film was refused by the publisher for having no complete approval fingerprint:
 * the placement path writes a generation request with its video_url, its duration and the sha256 of
 * the file, and with no source_hash, content_hash or template_version, because it deliberately claims
 * no derived measurement. The gate is right to refuse a film whose approval cannot be tied to a file,
 * and the placement is right to claim nothing it did not measure. What it DID measure is the sha256 of
 * the film a person approved, so the two hashes are derived from the file's own identity.
 *
 * The failing case is the one in front of us, so it is the first test.
 */
import assert from "node:assert/strict";
import test from "node:test";

import { createVideoGenerationRequest } from "../../src/features/videos/services/video-automation";
import { buildVideoApprovalSnapshotHashForRequest } from "../../src/features/videos/services/video-publish-approval";

const FILM_SHA = "59e485c3c19436825edceecea3d9af5be0c1cb7bfa452f034e3d2d89c531b2bc";
const VIDEO_URL = "https://res.cloudinary.com/dcuveyab9/video/upload/v1797704137/zikr/episodes/badr-episode-v3-peak.mp4";

function writer() {
  const bodies: Record<string, unknown>[] = [];
  const request = async <T>(path: string, init?: RequestInit): Promise<T> => {
    if (init?.method === "POST") {
      const body = JSON.parse(String(init.body)) as Record<string, unknown>;
      bodies.push(body);
      return [{ id: "request-1", ...body }] as unknown as T;
    }
    return [] as unknown as T;
  };
  return { request, bodies };
}

test("a placed film's request carries the hashes the publish gate needs", async () => {
  const { request, bodies } = writer();
  await createVideoGenerationRequest({
    title: "الغزوات — الحلقة الأولى: بدر الكبرى",
    description: "فيلم مصنوع يدويًا",
    category: "other",
    content: {
      placement: "manual",
      filmSha256: FILM_SHA,
      templateVersion: "manual-episode-v1",
      audience: "general",
      durationSeconds: 176,
    },
    options: {
      status: "completed",
      videoUrl: VIDEO_URL,
      provider: "clay-series-manual",
      deriveMeasurements: false,
      request,
    },
  });

  assert.equal(bodies.length, 1);
  const body = bodies[0];
  assert.equal(typeof body.source_hash, "string", "source_hash is written for a film-hash identity");
  assert.equal(typeof body.content_hash, "string", "content_hash is written for a film-hash identity");
  assert.equal(body.template_version, "manual-episode-v1");
  assert.equal((body.content as Record<string, unknown>).sourceHash, body.source_hash, "content and column agree");
  assert.equal((body.content as Record<string, unknown>).contentHash, body.content_hash, "content and column agree");

  const fingerprint = buildVideoApprovalSnapshotHashForRequest({
    status: String(body.status),
    category: String(body.category),
    video_url: String(body.video_url),
    source_hash: body.source_hash as string,
    content_hash: body.content_hash as string,
    template_version: body.template_version as string,
    content: body.content,
  });
  assert.match(String(fingerprint), /^[0-9a-f]{64}$/, "the publish gate accepts the fingerprint");
});

test("the hash moves with the file, not with the words around it", async () => {
  const first = writer();
  const second = writer();
  const base = {
    title: "t",
    description: "d",
    category: "other",
    options: { status: "completed" as const, videoUrl: VIDEO_URL, provider: "clay-series-manual", deriveMeasurements: false },
  };
  await createVideoGenerationRequest({
    ...base,
    content: { filmSha256: FILM_SHA, templateVersion: "manual-episode-v1", audience: "general" },
    options: { ...base.options, request: first.request },
  });
  await createVideoGenerationRequest({
    ...base,
    content: {
      filmSha256: "0".repeat(64),
      templateVersion: "manual-episode-v1",
      audience: "general",
    },
    options: { ...base.options, request: second.request },
  });
  assert.notEqual(first.bodies[0].source_hash, second.bodies[0].source_hash, "a different film is a different identity");
  assert.notEqual(first.bodies[0].content_hash, second.bodies[0].content_hash);
});

test("a film whose bytes were never recorded still gets no fingerprint", async () => {
  const { request, bodies } = writer();
  await createVideoGenerationRequest({
    title: "عالم الأطفال",
    description: "d",
    category: "other",
    content: { placement: "manual", durationSeconds: 90 },
    options: {
      status: "completed",
      videoUrl: VIDEO_URL,
      provider: "clay-series-manual",
      deriveMeasurements: false,
      request,
    },
  });
  const body = bodies[0];
  assert.equal(body.source_hash, undefined, "no hash is invented for a film with no recorded identity");
  assert.equal(body.content_hash, undefined);
  const fingerprint = buildVideoApprovalSnapshotHashForRequest({
    status: String(body.status),
    category: String(body.category),
    video_url: String(body.video_url),
    source_hash: null,
    content_hash: null,
    template_version: null,
    content: body.content,
  });
  assert.equal(fingerprint, null, "and the gate refuses it, which is the correct answer for that film");
});
