/**
 * Start a video generation run for each publish slot that has come due.
 *
 * This replaces the four fixed UTC crons on the video worker. Those ran at 03/09/15/21 regardless of
 * when anything was due to publish, which is why rows waited twenty hours on average: the queue was
 * filled on the worker's clock, not the publish clock.
 *
 * The tick is a clock, not a schedule: every ten minutes it asks which slots have reached
 * (slot time minus the derived lead) and dispatches the worker for those, carrying the slot id so the
 * queue row knows which publish time it is preparing.
 *
 * Runs through tsx, which the workflow pins to the version the repo already uses. The one import is the
 * shared decision function, so the scheduler and the screen cannot disagree about the arithmetic.
 */
import { deriveLeadFromSettingRows } from "../../src/features/videos/services/publish-lead";
import { dueDispatches, reconcileDispatch, slotDispatchKey, type PublishSlotPlan } from "../../src/features/videos/services/publish-slot-schedule";

const SUPABASE_URL = (process.env.SUPABASE_URL ?? "").replace(/\/$/, "");
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SERVICE_KEY ?? "";
const GH_TOKEN = process.env.GH_DISPATCH_TOKEN ?? process.env.GITHUB_TOKEN ?? "";
const REPOSITORY = process.env.GITHUB_REPOSITORY ?? "";
const TICK_MINUTES = Number(process.env.SCHEDULER_TICK_MINUTES ?? "10");
const DRY_RUN = process.env.DRY_RUN === "true" || process.argv.includes("--dry-run");
// Shadow mode is the default until a cutover: it lists what it would dispatch and writes nothing - no
// dispatch, no row. That is how the scheduler's coverage is compared against the crons for free, before
// anything it does can cost a video or a piece of a six-text pool.
const SHADOW = process.env.SCHEDULER_MODE !== "live" && !process.argv.includes("--live");

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error("[publish-slot-scheduler] SUPABASE_URL and a service key are required.");
  process.exit(1);
}

const headers = { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` };

async function rest<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: { ...headers, "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  if (!response.ok) throw new Error(`${path} failed with HTTP ${response.status}: ${(await response.text()).slice(0, 300)}`);
  return (await response.json()) as T;
}

function localNow(): { date: string; weekday: number; minuteOfDay: number } {
  const timeZone = process.env.SCHEDULER_TIMEZONE ?? "Africa/Cairo";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    weekday: "short",
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  const weekdayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    weekday: Math.max(0, weekdayNames.indexOf(get("weekday"))),
    minuteOfDay: Number(get("hour")) * 60 + Number(get("minute")),
  };
}

async function main() {
  const settings = await rest<Array<{ key: string; value: unknown }>>(
    "admin_settings?key=in.(video_automation_enabled,video_automation_render_p90_seconds,video_automation_repair_delay_minutes,video_automation_lead_margin_minutes,video_automation_batch_size)&select=key,value",
  );
  const setting = (key: string, fallback: number) => {
    const raw = settings.find((row) => row.key === key)?.value;
    const value = typeof raw === "number" ? raw : Number(raw);
    return Number.isFinite(value) ? value : fallback;
  };

  if (setting("video_automation_enabled", 1) === 0) {
    console.log("[publish-slot-scheduler] generation is switched off; no dispatch.");
    return;
  }

  // Disabled slots are excluded here, in the query, and again in dueDispatches. The query is the guard that
  // survives a refactor of the loop: a row that never arrives cannot be dispatched by code that later
  // forgets to ask whether it is enabled. Both have to be wrong for a disabled row to reach a dispatch.
  const slots = await rest<Array<{ id: string; minute_of_day: number; days_of_week: number[]; enabled: boolean }>>(
    "video_publish_slots?select=id,minute_of_day,days_of_week,enabled&enabled=eq.true&order=minute_of_day.asc",
  );
  if (!slots.length) {
    // An empty table is a broken state, not a quiet day. It means the control centre shows no
    // schedule and nothing can be prepared for any publish time, which is exactly how the schedule
    // sat empty for two days while the publisher acted on four constants. Reporting success here is
    // how that stayed invisible, so this exits non-zero and names the fix.
    console.error(
      "[publish-slot-scheduler] video_publish_slots is empty. No schedule exists, so nothing can be prepared for any publish time. " +
        "Seed the table (supabase/migrations/20261216193000_seed_video_publish_slots.sql) or add a slot in the control centre.",
    );
    process.exit(1);
  }

  const renders = await rest<Array<{ render_duration_ms: number | null }>>(
    "video_generation_requests?status=eq.completed&render_duration_ms=not.is.null&select=render_duration_ms&order=created_at.desc&limit=200",
  );
  // The same derivation the control centre prints, from the same rows, so the screen cannot announce a
  // start time this tick did not use.
  const lead = deriveLeadFromSettingRows({
    settings,
    renderDurationsMs: renders.map((row) => row.render_duration_ms),
  });
  const measuredP90 = lead.measuredP90Seconds;

  const now = localNow();
  const todays = await rest<Array<{ slot_id: string; slot_date: string }>>(
    `video_publish_slot_dispatches?select=slot_id,slot_date&slot_date=gte.${now.date}`,
  );
  const dispatched = new Set(todays.map((row) => slotDispatchKey(row.slot_id, row.slot_date)));

  const plans: PublishSlotPlan[] = slots.map((slot) => ({
    slotId: slot.id,
    minuteOfDay: slot.minute_of_day,
    daysOfWeek: slot.days_of_week,
    enabled: slot.enabled,
  }));

  const due = dueDispatches({ slots: plans, leadMinutes: lead.minutes, localNow: now, windowMinutes: TICK_MINUTES, dispatched });
  console.log(
    `[publish-slot-scheduler] ${now.date} ${String(Math.floor(now.minuteOfDay / 60)).padStart(2, "0")}:${String(now.minuteOfDay % 60).padStart(2, "0")} · lead ${lead.minutes}m (p90 ${Math.round(measuredP90 || 0)}s measured, ${lead.terms.map((term) => `${term.key}=${term.minutes.toFixed(1)}`).join(", ")}) · ${due.length} due`,
  );

  for (const item of due) {
    // Reconcile before anything: a previous dispatch may have succeeded with its bookkeeping lost, and a
    // second generator for one slot eats material as well as quota.
    const rowsForSlot = await rest<Array<{ id: string }>>(
      `video_generation_requests?select=id&publish_slot_id=eq.${item.slotId}&created_at=gte.${item.slotDate}T00:00:00Z&limit=5`,
    );
    const decision = reconcileDispatch({ hasDispatchRow: false, existingRows: rowsForSlot.length });
    if (!decision.dispatch) {
      console.log(`[publish-slot-scheduler] slot ${item.slotId} ${item.slotDate}: ${decision.reason}`);
      if (!SHADOW && !DRY_RUN) {
        await rest("video_publish_slot_dispatches", {
          method: "POST",
          headers: { Prefer: "resolution=ignore-duplicates,return=minimal" },
          body: JSON.stringify({ slot_id: item.slotId, slot_date: item.slotDate, lead_minutes: lead.minutes, reconciled_at: new Date().toISOString(), note: decision.reason }),
        });
      }
      continue;
    }
    if (SHADOW || DRY_RUN) {
      console.log(
        `[publish-slot-scheduler] ${SHADOW ? "shadow" : "dry run"}: would dispatch for slot ${item.slotId} on ${item.slotDate} (start ${String(Math.floor(item.startMinuteOfDay / 60)).padStart(2, "0")}:${String(item.startMinuteOfDay % 60).padStart(2, "0")}, lead ${lead.minutes}m, ${decision.reason})`,
      );
      continue;
    }
    const dispatch = await fetch(`https://api.github.com/repos/${REPOSITORY}/actions/workflows/generate-ai-video.yml/dispatches`, {
      method: "POST",
      headers: { Authorization: `Bearer ${GH_TOKEN}`, Accept: "application/vnd.github+json", "Content-Type": "application/json" },
      body: JSON.stringify({
        ref: process.env.SCHEDULER_REF ?? "main",
        inputs: {
          batch_size: String(Math.max(1, setting("video_automation_batch_size", 3))),
          publish_slot_id: item.slotId,
          urgent: "false",
        },
      }),
    });
    if (!dispatch.ok && dispatch.status !== 204) {
      throw new Error(`dispatch for slot ${item.slotId} failed with HTTP ${dispatch.status}: ${(await dispatch.text()).slice(0, 300)}`);
    }
    // The row is written after the dispatch so a failed dispatch is retried on the next tick instead of
    // being marked done. A duplicate dispatch inside the same ten minutes is prevented by the unique key.
    await rest("video_publish_slot_dispatches", {
      method: "POST",
      headers: { Prefer: "resolution=ignore-duplicates,return=minimal" },
      body: JSON.stringify({ slot_id: item.slotId, slot_date: item.slotDate, lead_minutes: lead.minutes }),
    });
    console.log(`[publish-slot-scheduler] dispatched generation for slot ${item.slotId} on ${item.slotDate}`);
  }
}

main().catch((error) => {
  console.error("[publish-slot-scheduler] failed:", error instanceof Error ? error.message : error);
  process.exit(1);
});
