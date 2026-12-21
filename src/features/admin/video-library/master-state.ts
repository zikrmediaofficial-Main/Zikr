/**
 * Whether the film behind a row still exists, as a measurement with a date rather than a fact.
 *
 * The audit lane probed every Cloudinary pointer in the database - 432 distinct URLs - and found 85
 * percent of the published video masters gone while every image still serves. It wrote the answer
 * into the rows: `masterState` ("gone" or "alive") and `masterCheckedAt`, on 234
 * social_publish_queue rows and 119 video_generation_requests rows, 270 gone and 83 alive.
 *
 * Three things this module refuses to do, each of them a way the label could lie:
 *
 *   - It does not treat a missing `masterState` as alive. Absent means nobody has looked, which is a
 *     third state and reads as such. Defaulting to the optimistic answer is how a dead link gets
 *     clicked by someone who was told the row was fine.
 *   - It does not present the state without the date. A master that was alive on the day it was
 *     checked could be gone today; the label says when it was measured so the reader can weigh it.
 *   - It does not invent a date or a state it cannot parse. An unreadable `masterCheckedAt` is
 *     reported as no date rather than as today, and an unrecognised `masterState` is reported as
 *     unchecked rather than as whichever of the two it is nearest to.
 */

export type MasterState = "alive" | "gone" | "unchecked";

export type MasterMeasurement = {
  state: MasterState;
  /** ISO date the state was measured, or null when the row carries no readable one. */
  checkedAt: string | null;
};

/** The two keys as they arrive out of a jsonb column, read without trusting their shape. */
export function readMasterMeasurement(source: unknown): MasterMeasurement {
  if (!source || typeof source !== "object" || Array.isArray(source)) {
    return { state: "unchecked", checkedAt: null };
  }
  const record = source as Record<string, unknown>;
  const rawState = typeof record.masterState === "string" ? record.masterState.trim().toLowerCase() : "";
  const state: MasterState = rawState === "alive" || rawState === "gone" ? rawState : "unchecked";
  const rawChecked = typeof record.masterCheckedAt === "string" ? record.masterCheckedAt.trim() : "";
  // Only a date that parses is a date. An unparseable one is reported as absent, because a label
  // carrying a nonsense timestamp is worse than one carrying none.
  const checkedAt = rawChecked && !Number.isNaN(Date.parse(rawChecked)) ? rawChecked : null;
  return { state, checkedAt };
}

/**
 * Whether a row's own actions may be offered.
 *
 * Only "gone" closes them. "unchecked" leaves them open, because nobody has shown the master is
 * missing - and a library that hides its actions for every unmeasured row would be a library nobody
 * can use the day the sweep has not run.
 */
export function masterAllowsActions(state: MasterState): boolean {
  return state !== "gone";
}

/** The label and the date as one short line, or null when there is nothing measured to say. */
export function masterLabelAr(measurement: MasterMeasurement): string | null {
  if (measurement.state === "unchecked") return "لم يُفحص الأصل";
  const day = measurement.checkedAt ? measurement.checkedAt.slice(0, 10) : null;
  if (measurement.state === "gone") {
    return day ? `الأصل مفقود · فُحص ${day}` : "الأصل مفقود";
  }
  return day ? `الأصل موجود · فُحص ${day}` : "الأصل موجود";
}
