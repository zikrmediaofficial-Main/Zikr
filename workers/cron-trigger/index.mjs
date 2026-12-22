/**
 * External trigger for the ZIKR scheduled workflows.
 *
 * GitHub's scheduler delivered one burst of scheduled events on 2026-12-09 at 22:29-22:31Z and
 * then nothing for the next hour, including the five-minute scheduler watchdog whose whole job
 * is to cover dropped ticks. A safety net that runs on the failing scheduler is not a safety
 * net, so this Worker calls the same dispatch API from Cloudflare's cron instead.
 *
 * It starts runs that are already owed; it never changes what those runs do. The watchdog stays
 * the brain: it decides which workflow is stale and dispatches only that one.
 */

const REPOSITORY = "zikrmediaofficial-Main/Zikr";
const REF = "main";

/**
 * Workflows this trigger keeps alive, with the minute-offset each one is expected on.
 *
 * The two five-minute entries were measured on 2026-12-13 over the repo's first three days:
 * they started the watchdog 995 times and the publisher 958 times, 1,212 minutes of runner
 * time between them, because GitHub drops nearly every five-minute cron in this repository
 * and this Worker became the scheduler instead of the net. Fifteen minutes still covers a
 * dropped tick and lets a due publish row wait that long.
 */
const TARGETS = [
  { workflow: "scheduler-watchdog.yml", everyMinutes: 15, inputs: { dispatch_origin: "cron-worker" } },
  // Fallbacks: if the watchdog itself cannot run, the publishers still get started.
  { workflow: "publish-social.yml", everyMinutes: 15, inputs: { dispatch_origin: "cron-worker" } },
  { workflow: "publish-site-content.yml", everyMinutes: 10, inputs: { dispatch_origin: "cron-worker" } },
  // The stall guard. Its own hourly cron is dropped by GitHub often enough to matter
  // (2026-12-14: 12:23 and 13:23 never fired, 09:02 fired 39 minutes late), and it
  // cannot be triggered by the publisher finishing, because a stall is the publisher
  // not running at all. Hourly here, from the scheduler that does not go missing.
  { workflow: "publish-stall-guard.yml", everyMinutes: 60, inputs: { dispatch_origin: "cron-worker" } },
  /**
   * The video worker, which had no fallback at all.
   *
   * Its own cron is `17 3,9,15,21 * * *`, and GitHub drops those fires: on 2026-12-15 the
   * 15:17Z slot did not fire and 21:17Z never appeared, and the one that did arrive came
   * 97 minutes late. Nothing replaced it, because this Worker did not list it - so the
   * four-a-day cadence rested entirely on the scheduler that goes missing.
   *
   * Slots rather than an interval, because an interval counts from whenever the Worker
   * started and would drift across the day. `slotsUtc` plus a window just after the
   * scheduled minute is the same stateless idea the interval targets use - one boundary
   * per slot satisfies it, so a slot cannot dispatch twice: the window is one boundary
   * wide on purpose. A Worker fire that misses its boundary misses that slot, exactly as
   * the interval targets do, rather than firing the workflow a second time in the hour.
   */
  // `inputs` carries the one thing the runs list cannot say for itself: that this dispatch came from
  // the Worker rather than a person. GitHub labels both as workflow_dispatch, and on 21 December every
  // run of this workflow sat at :20:25, which a reader had to infer meant the Worker. The workflow
  // writes this value to its run summary.
  //
  // :20:25 is not lateness. The slot minute is :17 and this Worker ticks every five minutes, so the
  // first tick at or after :17 is :20 and the run appears at :20:25 (tick plus about 25 seconds).
  // Against the slot that is +3m25s; against the Worker's own boundary it is 25 seconds. An earlier
  // version of this comment called it "3m25s late", which sends the next reader looking for a
  // three-minute delay that does not exist.
  { workflow: "generate-ai-video.yml", slotsUtc: [3, 9, 15, 21], slotMinuteOfHour: 17, slotWindowMinutes: 5, inputs: { dispatch_origin: "cron-worker" } },
  /**
   * The publish slot scheduler and the site health check.
   *
   * Measured against what each intends on 2026-12-18: GitHub delivered 26 of the scheduler's 144
   * fires and 29 of the health check's 96, while this Worker's own targets ran at or above their
   * intended count (publish-social 123 runs against 96). The scheduler is what decides a slot has
   * come due, and the health check is what notices a dead site; a dropped fire in either is a
   * missed video or an unnoticed outage, so both move here.
   *
   * Ten minutes for the scheduler is two five-minute boundaries, and its own per-slot key
   * (`slotId@date`) plus the workflow's `concurrency` group mean a second fire inside the window
   * cannot publish anything twice. The workflow also stays gated by VIDEO_PUBLISH_SCHEDULER_ENABLED,
   * so this starts runs that are inert until that switch is set - it does not set it.
   */
  { workflow: "video-publish-scheduler.yml", everyMinutes: 10, inputs: { dispatch_origin: "cron-worker" } },
  { workflow: "site-health.yml", everyMinutes: 15, inputs: { dispatch_origin: "cron-worker" } },
];

async function dispatch(env, target) {
  // A target carries the workflow name and the inputs it accepts. Every target carries
  // dispatch_origin, not just the video worker: the workflows write it into run-name, so a run is
  // traceable to this Worker rather than merely correlated with it. Without that marker a person's
  // dispatch, a recovery script or a workflow_run looks exactly like this Worker's, and a liveness
  // check reading any of them would call a dead Worker alive. The manual /dispatch
  // path passes a bare name, which is the same shape with no inputs.
  const workflow = typeof target === "string" ? target : target.workflow;
  const inputs = typeof target === "string" ? null : target.inputs;
  const response = await fetch(
    `https://api.github.com/repos/${REPOSITORY}/actions/workflows/${workflow}/dispatches`,
    {
      method: "POST",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${env.GH_TOKEN}`,
        "Content-Type": "application/json",
        "User-Agent": "zikr-cron-trigger",
        "X-GitHub-Api-Version": "2022-11-28",
      },
      // Inputs only where the target workflow declares them: dispatching an input a workflow does not
      // accept is a 422, so a target that wants none must send none.
      body: JSON.stringify({ ref: REF, ...(inputs ? { inputs } : {}) }),
    },
  );
  if (response.status !== 204) {
    const detail = (await response.text()).slice(0, 200);
    throw new Error(`${workflow}: HTTP ${response.status} ${detail}`);
  }
  return workflow;
}

/**
 * Which targets this boundary should dispatch.
 *
 * Two shapes, one rule: a target fires at most once per boundary and never needs stored state.
 * - everyMinutes: fire on every Nth five-minute boundary, counted from the epoch.
 * - slotsUtc: fire in the listed UTC hours, on the boundary that falls in the window just
 *   after the scheduled minute. Only one five-minute boundary fits a window that short, so
 *   the slot cannot dispatch twice however often the Worker fires.
 */
export function dueTargets(boundary) {
  const epochMinutes = Math.floor(boundary.getTime() / 60_000);
  return TARGETS.filter((target) => {
    if (Array.isArray(target.slotsUtc)) {
      const hour = boundary.getUTCHours();
      const minuteOfHour = boundary.getUTCMinutes();
      const window = target.slotWindowMinutes ?? 5;
      return (
        target.slotsUtc.includes(hour) &&
        minuteOfHour >= target.slotMinuteOfHour &&
        minuteOfHour < target.slotMinuteOfHour + window
      );
    }
    return target.everyMinutes <= 5 || epochMinutes % (target.everyMinutes / 5) === 0;
  });
}

export const CRON_TRIGGER_TARGETS = TARGETS;

const worker = {
  async scheduled(event, env, ctx) {
    // event.scheduledTime is the boundary this fire belongs to, so a target with a ten-minute
    // cadence runs on every other boundary rather than on every fire.
    const boundary = new Date(event.scheduledTime ?? Date.now());
    const due = dueTargets(boundary);
    ctx.waitUntil(
      Promise.allSettled(due.map((target) => dispatch(env, target))).then((results) => {
        for (const result of results) {
          if (result.status === "rejected") console.error("dispatch failed:", result.reason?.message ?? result.reason);
        }
      }),
    );
  },

  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/health") {
      return Response.json({ ok: true, service: "zikr-cron-trigger", targets: TARGETS.map((t) => t.workflow) });
    }
    // A manual proof-of-life path: /dispatch?workflow=... with the shared secret. It exists so the
    // trigger can be tested without waiting for a cron boundary, and it never runs unattended.
    if (url.pathname === "/dispatch" && request.method === "POST") {
      if (!env.CRON_TRIGGER_SECRET || request.headers.get("x-trigger-secret") !== env.CRON_TRIGGER_SECRET) {
        return new Response("forbidden", { status: 403 });
      }
      const workflow = url.searchParams.get("workflow") ?? "scheduler-watchdog.yml";
      if (!TARGETS.some((target) => target.workflow === workflow)) {
        return new Response("unknown workflow", { status: 400 });
      }
      try {
        await dispatch(env, workflow);
        return Response.json({ dispatched: workflow });
      } catch (error) {
        return Response.json({ error: String(error?.message ?? error) }, { status: 502 });
      }
    }
    return new Response("not found", { status: 404 });
  },
};

export default worker;
