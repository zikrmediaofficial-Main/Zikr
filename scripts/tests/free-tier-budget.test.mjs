import assert from "node:assert/strict";
import test from "node:test";

import {
  assertWithinBudget,
  buildReport,
  computeStatus,
  effectiveLimit,
  explainFailure,
  loadRegistry,
  renderMarkdown,
  renderTable,
  validateRegistry,
  worstState,
} from "../free-tier-budget.mjs";

test("the committed registry is valid and every service names its source", () => {
  const registry = loadRegistry();
  assert.ok(registry.services.length >= 20, "the registry should cover every free plan the project uses");
  for (const service of registry.services) {
    assert.match(service.source, /^https?:\/\//, `${service.id} must cite a source URL`);
  }
});

test("a duplicate service id is rejected", () => {
  const registry = loadRegistry();
  const duplicated = { ...registry, services: [registry.services[0], registry.services[0]] };
  assert.throws(() => validateRegistry(duplicated), /duplicate service id/);
});

test("a self cap above the vendor limit is rejected", () => {
  const registry = loadRegistry();
  const broken = {
    ...registry,
    services: [{ ...registry.services[0], limit: 100, selfCap: 150 }],
  };
  assert.throws(() => validateRegistry(broken), /exceeds the vendor limit/);
});

test("status crosses 80 percent into warn and 100 percent into critical", () => {
  assert.equal(computeStatus({ limit: 100, used: 79 }).state, "ok");
  assert.equal(computeStatus({ limit: 100, used: 80 }).state, "warn");
  assert.equal(computeStatus({ limit: 100, used: 99.9 }).state, "warn");
  assert.equal(computeStatus({ limit: 100, used: 100 }).state, "critical");
  assert.equal(computeStatus({ limit: 100, used: 140 }).state, "critical");
});

test("missing usage is unknown, never zero", () => {
  const status = computeStatus({ limit: 500, used: null });
  assert.equal(status.state, "unknown");
  assert.equal(status.percent, null);
  assert.equal(status.remaining, null);
});

test("a zero limit is a guard: any usage is critical", () => {
  assert.equal(computeStatus({ limit: 0, used: 0 }).state, "ok");
  assert.equal(computeStatus({ limit: 0, used: 1 }).state, "critical");
});

test("our own cap is the limit a pipeline respects", () => {
  const registry = loadRegistry();
  const flow = registry.services.find((service) => service.id === "flow-credits");
  assert.equal(flow.limit, 50);
  assert.equal(flow.selfCap, 40);
  assert.equal(effectiveLimit(flow), 40);
});

test("a report over the cap is critical and names the fallback", () => {
  const registry = loadRegistry();
  const report = buildReport(registry, {
    recordedAt: "2026-11-28T07:00:00+02:00",
    services: { "flow-credits": { used: 40 } },
  });
  const row = report.rows.find((item) => item.id === "flow-credits");
  assert.equal(row.state, "critical");
  assert.match(row.fallback, /upscale/i);
  assert.equal(worstState(report), "critical");
});

test("assertWithinBudget throws at the limit and warns above the threshold", () => {
  const registry = loadRegistry();
  const atLimit = buildReport(registry, { services: { "hf-zerogpu-runs": { used: 6 } } });
  assert.throws(() => assertWithinBudget(atLimit, "hf-zerogpu-runs"), /at its limit/);

  const nearLimit = buildReport(registry, { services: { "hf-zerogpu-runs": { used: 5 } } });
  const warning = assertWithinBudget(nearLimit, "hf-zerogpu-runs");
  assert.match(warning, /83%/);

  const comfortable = buildReport(registry, { services: { "hf-zerogpu-runs": { used: 1 } } });
  assert.equal(assertWithinBudget(comfortable, "hf-zerogpu-runs"), null);
});

test("assertWithinBudget refuses an unknown service instead of passing silently", () => {
  const report = buildReport(loadRegistry(), { services: {} });
  assert.throws(() => assertWithinBudget(report, "not-a-service"), /unknown service/);
});

test("markdown and table renders carry the state and the limit for every row", () => {
  const report = buildReport(loadRegistry(), { services: { "supabase-database": { used: 250 } } });
  const markdown = renderMarkdown(report);
  const table = renderTable(report);
  assert.match(markdown, /\| Service \| Plan \| Measured \| Used \| Limit \| Used % \| State \| Fallback \|/);
  assert.match(markdown, /Supabase database size/);
  assert.match(table, /supabase-database/);
  assert.match(table, /MEASURED/);
  assert.equal(markdown.split("\n").length >= report.rows.length, true);
});

// A reader must be able to tell a figure about yesterday from a figure about today
// without opening the usage JSON. Measured on 21 December: the release was red on
// 612 Worker terminations that belonged to 20 December, and the only date on screen
// was the guard's own timestamp, which read as the day it had judged.
test("the render names what each row measured, and the timestamp says it is when the guard ran", () => {
  const report = buildReport(loadRegistry(), {
    recordedAt: "2026-12-21T08:03:52.387Z",
    services: {
      "cloudflare-workers-exceeded-resources": {
        used: 612,
        note: "invocations terminated for exceeding their limits, UTC day 2026-12-20",
      },
      "supabase-database": { used: 250, note: "measured live" },
    },
  });
  const markdown = renderMarkdown(report);
  const table = renderTable(report);
  assert.match(markdown, /UTC day 2026-12-20/, "the markdown must print the day the collector measured");
  assert.match(markdown, /when this check ran, not the day it measured/, "the timestamp must not read as the measured day");
  assert.match(table, /UTC day 2026-12-20/, "the table must print the day the collector measured");
  assert.match(table, /measured live/);
});

test("the failure message names the day and says the window is the previous complete UTC day", () => {
  const report = buildReport(loadRegistry(), {
    recordedAt: "2026-12-21T08:03:52.387Z",
    services: {
      "cloudflare-workers-exceeded-resources": {
        used: 612,
        note: "invocations terminated for exceeding their limits, UTC day 2026-12-20",
      },
    },
  });
  assert.equal(worstState(report), "critical");
  const message = explainFailure(report);
  assert.match(message, /FAILED on 1 critical row/);
  assert.match(message, /cloudflare-workers-exceeded-resources/);
  assert.match(message, /UTC day 2026-12-20/);
  assert.match(message, /previous complete UTC day/);
  assert.match(message, /not on the day it ran/);
});

// The CPU guard measures the thing that breaks a request, not the median.
// A rendered page on this stack costs 8-10 ms before it does anything, so a
// p50 row around the 10 ms free-plan ceiling can never fail honestly. What
// actually fails is an invocation that exceeds its resource limits, which
// Cloudflare reports as exceededResources.
test("the CPU guard is the exceededResources count, not a p50 CPU row", () => {
  const registry = loadRegistry();
  const ids = registry.services.map((service) => service.id);
  assert.ok(!ids.includes("cloudflare-workers-cpu"), "the p50 CPU row sits on the stack floor and must be gone");

  const exceeded = registry.services.find((service) => service.id === "cloudflare-workers-exceeded-resources");
  assert.ok(exceeded, "the registry must carry an exceededResources row");
  assert.equal(exceeded.window, "day");
  assert.equal(exceeded.limit, 50);
  assert.equal(exceeded.warnAbove, 0);
  assert.match(exceeded.source, /cloudflare\.com/);

  const p99 = registry.services.find((service) => service.id === "cloudflare-workers-cpu-p99");
  assert.ok(p99, "the registry must keep a p99 CPU trend row");
  assert.equal(p99.warnOnly, true, "a trend row warns and never fails a release on its own");
});

test("an exceededResources day passes at zero, warns above zero, fails above fifty", () => {
  const registry = loadRegistry();
  const state = (used) =>
    buildReport(registry, { services: { "cloudflare-workers-exceeded-resources": { used } } }).rows.find(
      (row) => row.id === "cloudflare-workers-exceeded-resources",
    ).state;
  assert.equal(state(0), "ok");
  assert.equal(state(1), "warn");
  assert.equal(state(50), "warn");
  assert.equal(state(51), "critical");
  assert.equal(state(5509), "critical");
});

test("the p99 CPU trend warns at the line and never turns a release red", () => {
  const registry = loadRegistry();
  const report = buildReport(registry, {
    services: { "cloudflare-workers-cpu-p99": { used: 537 }, "cloudflare-workers-exceeded-resources": { used: 0 } },
  });
  assert.equal(report.rows.find((row) => row.id === "cloudflare-workers-cpu-p99").state, "warn");
  assert.equal(worstState(report), "warn");
});

test("the requests row stays strict while the CPU rows change", () => {
  const registry = loadRegistry();
  const requests = registry.services.find((service) => service.id === "cloudflare-workers-requests");
  assert.equal(requests.limit, 100000);
  assert.equal(requests.selfCap, 90000);
  const report = buildReport(registry, { services: { "cloudflare-workers-requests": { used: 130979 } } });
  assert.equal(report.rows.find((row) => row.id === "cloudflare-workers-requests").state, "critical");
});
