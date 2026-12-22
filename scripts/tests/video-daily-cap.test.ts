/**
 * The panel's ceiling must be the worker's ceiling.
 *
 * The studio printed `video_automation_daily_target` and nothing else, so on 2026-12-22 it said 20
 * while the factory could express 4 publish moments and produced 3. The cap is now shown beside the
 * target, and this file holds it to the worker: the programme moments live in the worker script,
 * which a server component cannot import, so the shared module keeps a copy and this test reads the
 * worker's own source and fails the moment the two disagree.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  FRIDAY_PROGRAMME_PUBLISH_MOMENTS,
  PROGRAMME_PUBLISH_MOMENTS,
  publisherPublishMoments,
  resolveVideoDailyCap,
  targetExceedsCap,
} from "../../src/features/videos/services/video-daily-cap";

const worker = readFileSync("scripts/jobs/template-video-automation.ts", "utf8");

/** The literal a named const in the worker is assigned, as [hour, minute] pairs. */
function momentsFromWorker(name: string): [number, number][] {
  const start = worker.indexOf(`const ${name} = `);
  assert.ok(start >= 0, `${name} is not declared in the worker`);
  const end = worker.indexOf("as const", start);
  const literal = worker.slice(start, end);
  return [...literal.matchAll(/\[(\d{1,2}),\s*(\d{1,2})\]/g)].map(
    (m) => [Number(m[1]), Number(m[2])] as [number, number],
  );
}

test("the programme moments are the worker's programme moments", () => {
  assert.deepEqual(
    [...PROGRAMME_PUBLISH_MOMENTS].map(([h, m]) => [h, m]),
    momentsFromWorker("PROGRAM_PUBLISH_SLOTS"),
  );
  assert.deepEqual(
    [...FRIDAY_PROGRAMME_PUBLISH_MOMENTS].map(([h, m]) => [h, m]),
    momentsFromWorker("FRIDAY_PROGRAM_PUBLISH_SLOTS"),
  );
});

test("the worker's cap is the smaller of the two schedules", () => {
  // The worker's own expression, asserted as text because the worker cannot be imported here.
  assert.ok(
    worker.includes("Math.min(PROGRAM_PUBLISH_SLOTS.length, VIDEO_PUBLISH_SLOTS.length)"),
    "the worker must keep deriving the cap from both schedules",
  );
  const cap = resolveVideoDailyCap({ publisherMoments: publisherPublishMoments(), target: 20 });
  assert.equal(cap.known, true);
  if (!cap.known) return;
  assert.equal(cap.cap, Math.min(PROGRAMME_PUBLISH_MOMENTS.length, publisherPublishMoments()));
});

test("a target of twenty against four moments is reported as unreachable", () => {
  const cap = resolveVideoDailyCap({ publisherMoments: 4, target: 20 });
  assert.equal(cap.known, true);
  if (!cap.known) return;
  assert.equal(cap.cap, 4);
  assert.equal(targetExceedsCap({ target: 20, cap }), true);
  assert.match(cap.sentenceAr, /الهدف ٢٠/);
  assert.match(cap.sentenceAr, /السقف الفعلي ٤/);
  assert.match(cap.sentenceAr, /فأقلّهما هو السقف/);
});

test("the sentence follows the schedule when it changes", () => {
  const three = resolveVideoDailyCap({ publisherMoments: 3, target: 5 });
  assert.equal(three.known, true);
  if (!three.known) return;
  assert.equal(three.cap, 3);
  assert.match(three.sentenceAr, /٣ مواعيد نشر و٤ مواعيد تشغيل/);
  // More publisher moments than programme moments moves the cap the other way.
  const six = resolveVideoDailyCap({ publisherMoments: 6, target: 5 });
  assert.equal(six.known, true);
  if (!six.known) return;
  assert.equal(six.cap, PROGRAMME_PUBLISH_MOMENTS.length);
});

test("a target under the cap is not called unreachable", () => {
  const cap = resolveVideoDailyCap({ publisherMoments: 4, target: 3 });
  assert.equal(targetExceedsCap({ target: 3, cap }), false);
});

test("an unreadable schedule is unknown, not a number", () => {
  const cap = resolveVideoDailyCap({ publisherMoments: null, target: 20 });
  assert.equal(cap.known, false);
  assert.match(cap.sentenceAr, /غير معروف/);
  assert.equal(targetExceedsCap({ target: 20, cap }), false);
});
