/**
 * How many films a Cairo day can actually hold, and why.
 *
 * `video_automation_daily_target` is a number a person sets. It is not the number the factory can
 * produce: the worker seeds at most one request per publish moment it can name, so the real ceiling
 * is the smaller of the two schedules' lengths - the programme times the worker's publish-time
 * picker can express, and the publisher's own times. On 2026-12-22 the setting read 20 while the
 * schedules could express 4, and the panel showed only the 20. A target that cannot be reached is
 * not a promise, and a screen that prints it alone tells the reader the factory is failing when the
 * number was never reachable.
 *
 * The programme moments below mirror PROGRAM_PUBLISH_SLOTS and FRIDAY_PROGRAM_PUBLISH_SLOTS in
 * scripts/jobs/template-video-automation.ts, which is a worker script a server component cannot
 * import. scripts/tests/video-daily-cap.test.ts parses that file and fails if the two ever
 * disagree, so the copy cannot drift quietly; the publisher's moments are read from their own
 * module, which both sides already share.
 */

import { toArabicIndic } from "./arabic-numerals";
import { VIDEO_PUBLISH_SLOTS } from "@/features/social/services/video-publishing-schedule";

/** The four moments the worker can name a programme film's publish time at. */
export const PROGRAMME_PUBLISH_MOMENTS = [[8, 0], [6, 30], [20, 0], [18, 0]] as const;
/** Friday's four, which replace the above on that day. Same length, different times. */
export const FRIDAY_PROGRAMME_PUBLISH_MOMENTS = [[8, 0], [11, 30], [13, 30], [16, 0]] as const;

export type VideoDailyCap =
  | { known: true; cap: number; programmeMoments: number; publisherMoments: number; sentenceAr: string }
  | { known: false; sentenceAr: string };

/**
 * The effective ceiling. `publisherMoments` is the number of enabled publish times the control
 * centre's schedule currently holds - passed in rather than imported, because the schedule is a
 * table a person edits and a failed read must stay a failed read instead of becoming a constant.
 */
export function resolveVideoDailyCap(input: {
  publisherMoments: number | null;
  target?: number | null;
}): VideoDailyCap {
  if (input.publisherMoments === null || !Number.isFinite(input.publisherMoments)) {
    return {
      known: false,
      sentenceAr: "تعذر قراءة مواعيد النشر، فالسقف الفعلي غير معروف الآن، والهدف وحده لا يقول كم فيلمًا يمكن أن يُنتج.",
    };
  }
  const programmeMoments = PROGRAMME_PUBLISH_MOMENTS.length;
  const publisherMoments = Math.max(0, Math.trunc(input.publisherMoments));
  const cap = Math.min(programmeMoments, publisherMoments);
  const target = input.target ?? null;
  const lead = target === null ? "" : `الهدف ${toArabicIndic(target)}، و`;
  return {
    known: true,
    cap,
    programmeMoments,
    publisherMoments,
    sentenceAr:
      `${lead}السقف الفعلي ${toArabicIndic(cap)}: ` +
      `${toArabicIndic(publisherMoments)} مواعيد نشر و${toArabicIndic(programmeMoments)} مواعيد تشغيل، فأقلّهما هو السقف.`,
  };
}

/** True when the configured target promises more films than a day can hold. */
export function targetExceedsCap(input: { target: number | null; cap: VideoDailyCap }): boolean {
  return input.target !== null && input.cap.known && input.target > input.cap.cap;
}

/** The publisher's own moments, from the module both the publisher and this panel read. */
export function publisherPublishMoments(): number {
  return VIDEO_PUBLISH_SLOTS.length;
}
