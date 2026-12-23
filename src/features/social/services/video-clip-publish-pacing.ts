/**
 * How many clips leave the channel in a day.
 *
 * A film produces a clip per verse. One film is eleven clips, and eleven Shorts in a morning reads as spam
 * to a person looking at the channel and to the platform recommending it. The owner's number is three a
 * day, and the number is enforced here rather than remembered by whoever runs the publisher: a habit is
 * not a property of the job.
 *
 * The count lives in the database, in `video_clip_publish_day`, and a slot is taken by one statement that
 * increments the day's counter only while it is under the cap. That is what makes the cap hold when the
 * publisher is run twice, when two runs overlap, and when a run dies halfway: the counter is not in the
 * process that failed. A claim that fails to take the queue row gives its slot back, so a lost race does
 * not eat the day.
 */
import { supabaseServerAdminRequest } from "@/lib/supabase/admin-rest";

/** The owner's number: three clips a day, counted on the Cairo day the channel publishes in. */
export const CLIP_PUBLISH_DAILY_CAP = 3;

/** Pure: may one more clip go out today? Used by the tests and by the pre-flight the admin screen reads. */
export function resolveClipPublishAllowance(input: { claimedToday: number; dailyCap?: number }): {
  allowed: boolean;
  remaining: number;
  dailyCap: number;
} {
  const dailyCap = Math.max(0, Math.floor(input.dailyCap ?? CLIP_PUBLISH_DAILY_CAP));
  const claimed = Math.max(0, Math.floor(input.claimedToday));
  const remaining = Math.max(0, dailyCap - claimed);
  return { allowed: remaining > 0, remaining, dailyCap };
}

/**
 * Takes one of today's slots, atomically.
 *
 * Returns the day's new count when the slot was taken, and null when the cap is already spent. Null is not
 * an error: it is the cap doing its job, and the caller leaves the clip queued for tomorrow.
 */
export async function claimVideoClipPublishSlot(dailyCap = CLIP_PUBLISH_DAILY_CAP): Promise<number | null> {
  try {
    const result = await supabaseServerAdminRequest<Array<{ claimed: number }>>("/rest/v1/rpc/claim_video_clip_publish_slot", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ p_daily_cap: dailyCap }),
    });
    const claimed = Array.isArray(result) ? Number(result[0]?.claimed) : Number.NaN;
    return Number.isFinite(claimed) ? claimed : null;
  } catch (error) {
    // A cap that cannot be read is not a cap. Nothing publishes on a guess.
    console.error("[social-publishing] Could not read today's clip allowance; holding every clip:", error);
    return null;
  }
}

/** Gives a slot back when the claim it was taken for did not happen. */
export async function releaseVideoClipPublishSlot(): Promise<void> {
  try {
    await supabaseServerAdminRequest("/rest/v1/rpc/release_video_clip_publish_slot", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
  } catch (error) {
    // Losing a slot is the safe direction: the day publishes one clip fewer, never one more.
    console.error("[social-publishing] Could not release today's clip slot:", error);
  }
}

/** How many of today's slots are already spent, for the admin screen and the report. */
export async function readVideoClipPublishDay(): Promise<{ day: string; claimed: number; dailyCap: number } | null> {
  try {
    const rows = await supabaseServerAdminRequest<Array<{ day: string; claimed: number }>>(
      "/rest/v1/video_clip_publish_day?select=day,claimed&order=day.desc&limit=1",
    );
    const row = Array.isArray(rows) ? rows[0] : null;
    if (!row) return null;
    return { day: row.day, claimed: Number(row.claimed), dailyCap: CLIP_PUBLISH_DAILY_CAP };
  } catch (error) {
    console.error("[social-publishing] Could not read the clip publish day:", error);
    return null;
  }
}
