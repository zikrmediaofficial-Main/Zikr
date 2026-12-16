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
  { workflow: "scheduler-watchdog.yml", everyMinutes: 15 },
  // Fallbacks: if the watchdog itself cannot run, the publishers still get started.
  { workflow: "publish-social.yml", everyMinutes: 15 },
  { workflow: "publish-site-content.yml", everyMinutes: 10 },
  // The stall guard. Its own hourly cron is dropped by GitHub often enough to matter
  // (2026-12-14: 12:23 and 13:23 never fired, 09:02 fired 39 minutes late), and it
  // cannot be triggered by the publisher finishing, because a stall is the publisher
  // not running at all. Hourly here, from the scheduler that does not go missing.
  { workflow: "publish-stall-guard.yml", everyMinutes: 60 },
];

async function dispatch(env, workflow) {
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
      body: JSON.stringify({ ref: REF }),
    },
  );
  if (response.status !== 204) {
    const detail = (await response.text()).slice(0, 200);
    throw new Error(`${workflow}: HTTP ${response.status} ${detail}`);
  }
  return workflow;
}

const worker = {
  async scheduled(event, env, ctx) {
    // event.scheduledTime is the boundary this fire belongs to, so a target with a ten-minute
    // cadence runs on every other boundary rather than on every fire.
    const minute = Math.floor((event.scheduledTime ?? Date.now()) / 60_000);
    const due = TARGETS.filter(
      (target) => target.everyMinutes <= 5 || minute % (target.everyMinutes / 5) === 0,
    );
    ctx.waitUntil(
      Promise.allSettled(due.map((target) => dispatch(env, target.workflow))).then((results) => {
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
