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
 * Runs through tsx from the repository's own install, the same toolchain the publisher and the stall
 * guard use. The decision functions are shared with the screen, so the two cannot disagree about the
 * arithmetic.
 *
 * Every read and write below goes through the same admin client the publisher and the stall guard use,
 * so QUEUE_BACKEND decides where it lands. Until 2026-12-23 this script called the REST gateway itself,
 * and that gateway answers 402 exceed_egress_quota for as long as the project is over its egress quota:
 * the tick failed at its first read (admin_settings) every ten minutes from 2026-12-22 and prepared
 * nothing for any slot. The database path is the one that still answers, and it is the one the
 * publisher has been draining the queue over since the restriction started.
 */
import { deriveLeadFromSettingRows } from "../../src/features/videos/services/publish-lead";
import { dueDispatches, reconcileDispatch, slotDispatchKey, type PublishSlotPlan } from "../../src/features/videos/services/publish-slot-schedule";
import { typedMinutesForWeekday } from "../../src/features/videos/services/studio-slot-schedule";
import { familyForMinute } from "../../src/features/videos/services/video-day-grid";
import { supabaseServerAdminRequest } from "../../src/lib/supabase/admin-rest";
import { queueStoreMode } from "../../src/lib/queue-d1/client";
import { installQueueBackend } from "../lib/install-queue-backend";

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

// The REST fallback needs both of these; the database path needs neither. This guard used to demand
// them unconditionally, and the workflow passed SUPABASE_URL from a repository secret that does not
// exist, so every tick died here - one line before its first query - with "SUPABASE_URL and a service
// key are required." That is what the red run actually said from 2026-12-22 onwards, and it is why no
// amount of fixing the 402 on the REST path would have brought this tick back.
if (queueStoreMode() !== "postgres" && (!SUPABASE_URL || !SERVICE_KEY)) {
  console.error(
    "[publish-slot-scheduler] SUPABASE_URL and a service key are required unless QUEUE_BACKEND=postgres, which reaches the queue over SUPABASE_DB_URL instead.",
  );
  process.exit(1);
}

/**
 * One queue call, in the PostgREST shape every caller here already speaks.
 *
 * This used to be a fetch straight at ${SUPABASE_URL}/rest/v1, which is the gateway that answers 402
 * while the project is over its egress quota. supabaseServerAdminRequest routes the same path on
 * QUEUE_BACKEND, so with QUEUE_BACKEND=postgres (which the workflow sets) the call lands on the
 * database the publisher and the stall guard already use. Nothing about the queries below changes:
 * the routing sits one layer under them, which is why they could keep their shape.
 */
async function rest<T>(
  path: string,
  init?: { method?: string; headers?: Record<string, string>; body?: string },
): Promise<T> {
  return supabaseServerAdminRequest<T>(`/rest/v1/${path}`, init);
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
  // Before the first read, not after it: the Postgres branch of the queue client needs a driver
  // registered by whoever runs it, and a script that registers nothing takes the Supabase path - the
  // one that answers 402. The publisher and the stall guard call the same shared install.
  await installQueueBackend("[publish-slot-scheduler]");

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

  // What the owner set: a type's own publish times, and how long before them that type wants generation to
  // start. Both reads fail to nothing, which is the state that leaves every slot on its table minute and the
  // derived lead - exactly what ran before these tables existed.
  const [studioSlotRows, typeSettingRows] = await Promise.all([
    rest<Array<{ type_slug: string | null; weekday: number | null; time_local: string | null; active: boolean | null }>>(
      "studio_publish_slots?select=type_slug,weekday,time_local,active&active=eq.true",
    ).catch((error) => {
      console.warn("[publish-slot-scheduler] could not read studio_publish_slots; every slot keeps its table time:", error instanceof Error ? error.message : error);
      return [] as Array<{ type_slug: string | null; weekday: number | null; time_local: string | null; active: boolean | null }>;
    }),
    rest<Array<{ type_slug: string; generation_lead_minutes: number | null; active: boolean | null }>>(
      "studio_type_settings?select=type_slug,generation_lead_minutes,active",
    ).catch((error) => {
      console.warn("[publish-slot-scheduler] could not read studio_type_settings; every slot keeps the derived lead:", error instanceof Error ? error.message : error);
      return [] as Array<{ type_slug: string; generation_lead_minutes: number | null; active: boolean | null }>;
    }),
  ]);
  const typedMinutes = typedMinutesForWeekday(
    studioSlotRows.map((row) => ({
      type_slug: row.type_slug ?? "",
      weekday: row.weekday,
      time_local: row.time_local,
      active: row.active,
    })),
    now.weekday,
  );
  const leadByType = new Map<string, number>();
  for (const row of typeSettingRows) {
    if (row.active === false) continue;
    if (typeof row.generation_lead_minutes === "number") leadByType.set(row.type_slug, row.generation_lead_minutes);
  }
  // The family each slot publishes, kept beside the plans so the dispatch can name it. The worker used to
  // make the programme's first position - Quran - for every dispatched slot, because a dispatch carried an
  // id and a minute and no type; an adhkar slot that had to be dispatched could only come back as a Quran
  // film. The family is not read from this list's order any more: it comes from the grid, by the slot's own
  // minute and today's weekday, and the worker reads the same function for the same minute.
  const slotTypes = new Map<string, string>();
  const plans: PublishSlotPlan[] = slots.map((slot, index) => {
    const base: PublishSlotPlan = {
      slotId: slot.id,
      minuteOfDay: slot.minute_of_day,
      daysOfWeek: slot.days_of_week,
      enabled: slot.enabled,
    };
    const family = familyForMinute(slot.minute_of_day, now.weekday);
    if (family) slotTypes.set(slot.id, family);
    else {
      // A slot the grid does not name still publishes - the owner can add a time - but nothing here can say
      // what family it is, and a guessed family publishes the wrong content silently. The dispatch carries an
      // empty type and the worker says the same thing in its own log.
      console.log(
        `[publish-slot-scheduler] slot ${index} at ${slot.minute_of_day}m on weekday ${now.weekday} is not on the grid; ` +
          `it is dispatched with no content type rather than a guessed one.`,
      );
    }
    const typeSlug = family;
    const minutes = typeSlug ? typedMinutes.get(typeSlug) : undefined;
    if (!typeSlug || minutes === undefined) return base;
    const typedMinute = minutes[0];
    if (typedMinute === undefined) {
      console.log(
        `[publish-slot-scheduler] type ${typeSlug} has publish times and none on weekday ${now.weekday}; ` +
          `slot ${index} keeps ${slot.minute_of_day}m and the derived lead of ${lead.minutes}m.`,
      );
      return base;
    }
    // The larger of the two, never the smaller: a type's own lead may start generation earlier, but it can
    // never start it later than the queue says a render needs, which is the constraint that keeps a film
    // ready before its publish time.
    const effectiveLead = Math.max(lead.minutes, Math.round(leadByType.get(typeSlug) ?? 0));
    console.log(
      `[publish-slot-scheduler] slot ${index} makes ${typeSlug}, which publishes at ${String(Math.floor(typedMinute / 60)).padStart(2, "0")}:${String(typedMinute % 60).padStart(2, "0")}; ` +
        `generation starts ${effectiveLead}m before (its own lead ${leadByType.get(typeSlug) ?? "unset"}, derived ${lead.minutes}).`,
    );
    return { ...base, minuteOfDay: typedMinute, leadMinutes: effectiveLead };
  });

  const due = dueDispatches({ slots: plans, leadMinutes: lead.minutes, localNow: now, windowMinutes: TICK_MINUTES, dispatched });
  console.log(
    `[publish-slot-scheduler] ${now.date} ${String(Math.floor(now.minuteOfDay / 60)).padStart(2, "0")}:${String(now.minuteOfDay % 60).padStart(2, "0")} · lead ${lead.minutes}m (p90 ${Math.round(measuredP90 || 0)}s measured, ${lead.terms.map((term) => `${term.key}=${term.minutes.toFixed(1)}`).join(", ")}) · ${due.length} due`,
  );

  for (const item of due) {
    // Reconcile before anything: a previous dispatch may have succeeded with its bookkeeping lost, and a
    // second generator for one slot eats material as well as quota.
    const rowsForSlot = await rest<Array<{ id: string; status: string | null }>>(
      `video_generation_requests?select=id,status&publish_slot_id=eq.${item.slotId}&created_at=gte.${item.slotDate}T00:00:00Z&limit=5`,
    );
    const decision = reconcileDispatch({
      hasDispatchRow: false,
      existingRows: rowsForSlot.length,
      existingStatuses: rowsForSlot.map((row) => row.status),
    });
    if (!decision.dispatch) {
      console.log(`[publish-slot-scheduler] slot ${item.slotId} ${item.slotDate}: ${decision.reason}`);
      if (!SHADOW && !DRY_RUN) {
        await rest("video_publish_slot_dispatches", {
          method: "POST",
          headers: { Prefer: "resolution=ignore-duplicates,return=minimal" },
          body: JSON.stringify({ slot_id: item.slotId, slot_date: item.slotDate, lead_minutes: item.leadMinutes, reconciled_at: new Date().toISOString(), note: decision.reason }),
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
          content_type: slotTypes.get(item.slotId) ?? "",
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
      body: JSON.stringify({ slot_id: item.slotId, slot_date: item.slotDate, lead_minutes: item.leadMinutes }),
    });
    console.log(`[publish-slot-scheduler] dispatched generation for slot ${item.slotId} on ${item.slotDate} as ${slotTypes.get(item.slotId) ?? "the programme's first type"}`);
  }
}

main().catch((error) => {
  console.error("[publish-slot-scheduler] failed:", error instanceof Error ? error.message : error);
  process.exit(1);
});
