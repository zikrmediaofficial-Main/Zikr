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
 * The programme moments are read from the day grid, which is the same table the worker seeds from
 * and the migrations describe. They used to be a hand copy of two arrays inside the worker, kept
 * honest by a test that parsed the worker's source; on 2026-12-30 the arrays became the grid, so the
 * copy now has one place to come from and the test compares it to the grid rather than to a script.
 * A hand copy of four moments would have understated every ordinary day by one the moment the grid
 * gained its fifth, which is the same class of wrong number this module was written to stop.
 */

import { toArabicIndic } from "./arabic-numerals";
import { VIDEO_PUBLISH_SLOTS } from "@/features/social/services/video-publishing-schedule";
import { gridMinutesForWeekday } from "./video-day-grid";

/** A grid minute as the [hour, minute] pair the rest of this file and its panel speak. */
const asMoment = (minuteOfDay: number): [number, number] => [Math.floor(minuteOfDay / 60), minuteOfDay % 60];

/**
 * The moments the worker can name a programme film's publish time at.
 *
 * Monday stands for every day that is not Friday: the grid gives all six of them the same five times,
 * so reading one of them is reading the schedule rather than picking a day. Friday's seven are here
 * too, and the cap below counts the weekday five - a Friday can hold two more than the panel says,
 * which errs towards telling the reader the target is unreachable when it is not, never the reverse.
 */
export const PROGRAMME_PUBLISH_MOMENTS = gridMinutesForWeekday(1).map(asMoment);
export const FRIDAY_PROGRAMME_PUBLISH_MOMENTS = gridMinutesForWeekday(5).map(asMoment);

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
