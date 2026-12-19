import { supabaseServerAdminRequest } from "@/lib/supabase/admin-rest";
import type { VideoPublishSlot } from "./video-publishing-schedule";

/**
 * The publish schedule, read from the table that the control centre edits.
 *
 * The four times used to live in a constant that the publisher acted on and the screen never showed.
 * They are rows now: video_publish_slots holds minute_of_day in Africa/Cairo, and both the publisher
 * and the screen read them. This loader is the only way a caller gets a schedule, and it throws
 * rather than returning an empty list or a default - a publishing run that cannot read its schedule
 * must fail loudly, because the alternative is publishing on times nobody can see or change.
 */

type SlotRow = { id?: unknown; minute_of_day?: unknown; enabled?: unknown; days_of_week?: unknown };

/** Pure, so the mapping can be asserted without a database. */
export function videoPublishSlotsFromRows(rows: readonly SlotRow[] | null | undefined): VideoPublishSlot[] {
  const slots: VideoPublishSlot[] = [];
  for (const row of rows ?? []) {
    const minutes = Number(row?.minute_of_day);
    if (!Number.isInteger(minutes) || minutes < 0 || minutes > 1439) continue;
    // The days travel with the time. The Friday programme's hours are rows like any other, and a slot that
    // lost its day list on the way here would be offered on every day of the week.
    const days = Array.isArray(row?.days_of_week)
      ? row.days_of_week.map((day) => Number(day)).filter((day) => Number.isInteger(day) && day >= 0 && day <= 6)
      : [];
    const id = typeof row?.id === "string" && row.id.trim() ? row.id.trim() : "";
    slots.push({
      hour: Math.floor(minutes / 60),
      minute: minutes % 60,
      ...(id ? { id } : {}),
      ...(days.length > 0 && days.length < 7 ? { daysOfWeek: [...new Set(days)].sort((left, right) => left - right) } : {}),
    });
  }
  return slots.sort((a, b) => a.hour * 60 + a.minute - (b.hour * 60 + b.minute));
}

export class VideoPublishScheduleUnavailableError extends Error {
  constructor(detail: string) {
    super(
      "The publish schedule could not be read, so nothing was scheduled: " +
        detail +
        ". The schedule lives in video_publish_slots; seed it (supabase/migrations/20261216193000_seed_video_publish_slots.sql) " +
        "or add a slot in the control centre. No default times were used.",
    );
    this.name = "VideoPublishScheduleUnavailableError";
  }
}

export async function loadVideoPublishSlots(
  read: (path: string) => Promise<unknown> = (path) => supabaseServerAdminRequest<unknown>(path, { method: "GET" }),
): Promise<VideoPublishSlot[]> {
  let rows: unknown;
  try {
    rows = await read("/rest/v1/video_publish_slots?enabled=eq.true&select=id,minute_of_day,days_of_week&order=minute_of_day.asc");
  } catch (error) {
    throw new VideoPublishScheduleUnavailableError(
      "the table could not be read (" + (error instanceof Error ? error.message : String(error)) + ")",
    );
  }
  if (!Array.isArray(rows)) throw new VideoPublishScheduleUnavailableError("the table returned an invalid row set");
  const slots = videoPublishSlotsFromRows(rows as SlotRow[]);
  if (!slots.length) throw new VideoPublishScheduleUnavailableError("video_publish_slots has no enabled slots");
  return slots;
}
