#!/usr/bin/env node
/**
 * ZIKR — free-tier budget.
 *
 * Every free plan the project depends on has a limit, a reset window and a
 * fallback. This module turns "how much have we used" into one of four states
 * so a pipeline can decide before it spends the allowance, and so the admin
 * page and CI can show the same numbers.
 *
 * Nothing here invents usage. A service with no recorded number is reported as
 * "unknown", never as zero.
 *
 * Usage:
 *   node scripts/free-tier-budget.mjs                          # the registry
 *   node scripts/free-tier-budget.mjs --usage usage.json        # usage vs limits
 *   node scripts/free-tier-budget.mjs --usage usage.json --format md
 *   node scripts/free-tier-budget.mjs --usage usage.json --fail-on warn
 *
 * Usage file shape (write it from the dashboard or from a pipeline counter):
 *   {
 *     "recordedAt": "2026-11-28T07:00:00+02:00",
 *     "services": { "supabase-database": { "used": 210 }, "flow-credits": { "used": 40 } }
 *   }
 */

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
export const DEFAULT_REGISTRY_PATH = resolve(HERE, "..", "config", "free-tier-budget.json");

export const STATES = Object.freeze(["ok", "warn", "critical", "unknown"]);

export function loadRegistry(path = DEFAULT_REGISTRY_PATH) {
  const raw = readFileSync(path, "utf8");
  let registry;
  try {
    registry = JSON.parse(raw);
  } catch (error) {
    throw new Error(`free-tier-budget: ${path} is not valid JSON (${error.message}).`);
  }
  validateRegistry(registry);
  return registry;
}

export function validateRegistry(registry) {
  if (!registry || typeof registry !== "object") throw new Error("free-tier-budget: registry must be an object.");
  if (!Array.isArray(registry.services) || registry.services.length === 0) {
    throw new Error("free-tier-budget: registry.services must be a non-empty array.");
  }

  const seen = new Set();
  const allowedWindows = new Set(["second", "day", "week", "month", "instant"]);

  for (const service of registry.services) {
    for (const key of ["id", "name", "provider", "plan", "metric", "unit", "source"]) {
      if (typeof service[key] !== "string" || service[key].trim() === "") {
        throw new Error(`free-tier-budget: service is missing a non-empty "${key}".`);
      }
    }
    if (seen.has(service.id)) throw new Error(`free-tier-budget: duplicate service id "${service.id}".`);
    seen.add(service.id);

    if (typeof service.limit !== "number" || !Number.isFinite(service.limit) || service.limit < 0) {
      throw new Error(`free-tier-budget: "${service.id}" needs a numeric limit of 0 or more.`);
    }
    if (!allowedWindows.has(service.window)) {
      throw new Error(`free-tier-budget: "${service.id}" has an unsupported window "${service.window}".`);
    }
    if (service.warnAbove !== undefined && (typeof service.warnAbove !== "number" || !Number.isFinite(service.warnAbove) || service.warnAbove < 0)) {
      throw new Error(`free-tier-budget: "${service.id}" has a non-numeric warnAbove.`);
    }
    if (service.warnOnly !== undefined && typeof service.warnOnly !== "boolean") {
      throw new Error(`free-tier-budget: "${service.id}" has a non-boolean warnOnly.`);
    }
    if (service.selfCap !== undefined) {
      if (typeof service.selfCap !== "number" || !Number.isFinite(service.selfCap) || service.selfCap < 0) {
        throw new Error(`free-tier-budget: "${service.id}" has a non-numeric selfCap.`);
      }
      if (service.selfCap > service.limit) {
        throw new Error(`free-tier-budget: "${service.id}" selfCap ${service.selfCap} exceeds the vendor limit ${service.limit}.`);
      }
    }
  }

  const threshold = registry.alertThresholdPercent;
  if (typeof threshold !== "number" || threshold <= 0 || threshold > 100) {
    throw new Error("free-tier-budget: alertThresholdPercent must be a number above 0 and at most 100.");
  }

  return true;
}

/**
 * The number a pipeline should respect: our own cap when we set one, otherwise
 * the vendor limit.
 */
export function effectiveLimit(service) {
  return typeof service.selfCap === "number" ? service.selfCap : service.limit;
}

export function computeStatus({ limit, used, alertThresholdPercent = 80, warnAbove = null, warnOnly = false }) {
  if (limit === null || limit === undefined || !Number.isFinite(limit)) {
    return { state: "unknown", percent: null, remaining: null };
  }
  if (used === null || used === undefined || !Number.isFinite(used) || used < 0) {
    return { state: "unknown", percent: null, remaining: null };
  }

  // A zero limit is a guard: any usage at all is a breach.
  if (limit === 0) {
    return used > 0
      ? { state: "critical", percent: 100, remaining: 0 }
      : { state: "ok", percent: 0, remaining: 0 };
  }

  const percent = (used / limit) * 100;
  const remaining = Math.max(limit - used, 0);

  // A count that must be zero (a broken invocation, an overspend) warns on the
  // first unit instead of waiting for a percentage of a tolerance nobody wants.
  if (typeof warnAbove === "number" && used > warnAbove) {
    const breached = used > limit;
    return { state: breached && !warnOnly ? "critical" : "warn", percent, remaining };
  }

  if (percent >= 100) return { state: warnOnly ? "warn" : "critical", percent, remaining };
  if (percent >= alertThresholdPercent) return { state: "warn", percent, remaining };
  return { state: "ok", percent, remaining };
}

export function buildReport(registry, usage = null) {
  const threshold = registry.alertThresholdPercent ?? 80;
  const recorded = usage?.services ?? {};

  const rows = registry.services.map((service) => {
    const entry = recorded[service.id];
    const used = typeof entry === "number" ? entry : entry?.used;
    const limit = effectiveLimit(service);
    const status = computeStatus({
      limit,
      used,
      alertThresholdPercent: threshold,
      warnAbove: typeof service.warnAbove === "number" ? service.warnAbove : null,
      warnOnly: service.warnOnly === true,
    });
    return {
      id: service.id,
      name: service.name,
      labelAr: service.labelAr ?? service.name,
      provider: service.provider,
      plan: service.plan,
      unit: service.unit,
      window: service.window,
      limit,
      vendorLimit: service.limit,
      selfCap: service.selfCap ?? null,
      used: typeof used === "number" ? used : null,
      percent: status.percent,
      remaining: status.remaining,
      state: status.state,
      fallback: service.fallback ?? "",
      source: service.source,
      status: service.status ?? "active",
      // What this number measured, in the collector's own words: "UTC day 2026-12-20",
      // "measured live", "summed across buckets". Without it a reader cannot tell a
      // figure about yesterday from a figure about today.
      note: typeof entry === "object" && entry !== null ? entry.note ?? null : null,
      // Why a row has no number. An unknown row in a budget guard is a row nobody is measuring,
      // and 23 unknowns out of 28 is most of the instrument. The reason travels with the row so
      // the summary can say it instead of leaving it to whoever counts the tally.
      unknownReason: used === null || used === undefined
        ? (service.status === "planned"
          ? "planned, not in use yet"
          : entry === undefined
            ? "no collector reports this metric"
            : "the collector reported no value")
        : null,
    };
  });

  return {
    recordedAt: usage?.recordedAt ?? null,
    alertThresholdPercent: threshold,
    rows,
    counts: rows.reduce((acc, row) => {
      acc[row.state] = (acc[row.state] ?? 0) + 1;
      return acc;
    }, {}),
  };
}

export function worstState(report) {
  if (report.rows.some((row) => row.state === "critical")) return "critical";
  if (report.rows.some((row) => row.state === "warn")) return "warn";
  if (report.rows.every((row) => row.state === "unknown")) return "unknown";
  return "ok";
}

/**
 * The unknown rows, grouped by why they are unknown.
 *
 * A guard that judges 5 of 28 rows and prints "worst: ok" is telling a reader that the other 23
 * are fine. They are not fine, they are unmeasured, and the difference has to be on the line a
 * person reads rather than in a tally they would have to count.
 */
export function describeUnknowns(report) {
  const unknown = report.rows.filter((row) => row.state === "unknown");
  if (!unknown.length) return { count: 0, summary: "unknown 0 (every row was measured)", detail: null };
  const groups = new Map();
  for (const row of unknown) {
    const reason = row.unknownReason ?? "no reason recorded";
    if (!groups.has(reason)) groups.set(reason, []);
    groups.get(reason).push(row.id);
  }
  const parts = [...groups.entries()]
    .sort((left, right) => right[1].length - left[1].length)
    .map(([reason, ids]) => `${ids.length} ${reason}`);
  const detail = [...groups.entries()]
    .sort((left, right) => right[1].length - left[1].length)
    .map(([reason, ids]) => `${reason}: ${ids.join(", ")}`)
    .join(" | ");
  return {
    count: unknown.length,
    summary: `unknown ${unknown.length} of ${report.rows.length} (${parts.join("; ")})`,
    detail,
  };
}

/**
 * The line printed when the guard fails a run.
 *
 * A failed guard has to say which day it measured. The Cloudflare figures are
 * collected for the previous complete UTC day by construction (collect-free-tier-usage.mjs,
 * previousUtcDay), so a release is judged on the day before it deploys, not on the
 * day it deploys into. Without that sentence in the failure itself, a reader sees
 * "critical" and reads it as the site being broken now.
 */
export function explainFailure(report) {
  const blocking = report.rows.filter((row) => row.state === "critical");
  const rows = blocking.length ? blocking : report.rows.filter((row) => row.state === "warn");
  const measured = [...new Set(rows.map((row) => row.note).filter(Boolean))];
  const names = rows.map((row) => `${row.id} at ${formatPercent(row.percent)} of ${formatNumber(row.limit)} ${row.unit}/${row.window}`);
  return [
    `free-tier-budget: FAILED on ${rows.length} ${blocking.length ? "critical" : "warn"} row(s): ${names.join("; ")}.`,
    `Measured: ${measured.length ? measured.join("; ") : "the collector recorded no day"}.`,
    "The Cloudflare figures cover the previous complete UTC day by construction (collect-free-tier-usage.mjs, previousUtcDay), so this run is judged on the day before it ran, not on the day it ran.",
  ].join(" ");
}

/**
 * Pipeline guard. Call before spending an allowance:
 *   assertWithinBudget(report, "hf-zerogpu-runs");
 * Throws when the service is at or past its limit, and returns a warning string
 * when it is past the alert threshold.
 */
export function assertWithinBudget(report, serviceId) {
  const row = report.rows.find((item) => item.id === serviceId);
  if (!row) throw new Error(`free-tier-budget: unknown service "${serviceId}".`);
  if (row.state === "critical") {
    throw new Error(
      `free-tier-budget: ${row.name} is at its limit (${row.used}/${row.limit} ${row.unit} per ${row.window}). Use the fallback: ${row.fallback || "none recorded"}.`,
    );
  }
  if (row.state === "warn") {
    return `${row.name} is at ${Math.round(row.percent)}% of its limit (${row.used}/${row.limit} ${row.unit} per ${row.window}).`;
  }
  return null;
}

function formatPercent(percent) {
  if (percent === null) return "—";
  return `${percent.toFixed(percent < 10 ? 1 : 0)}%`;
}

function formatNumber(value) {
  if (value === null || value === undefined) return "—";
  return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(2)));
}

export function renderMarkdown(report) {
  const lines = [];
  // The timestamp says when the guard ran. It used to read as the day it judged,
  // which made a figure about the previous UTC day look like a figure about today.
  lines.push(
    `Guard ran: ${report.recordedAt ?? "no usage recorded"} (when this check ran, not the day it measured) | alert at ${report.alertThresholdPercent}%`,
  );
  lines.push("");
  lines.push("| Service | Plan | Measured | Used | Limit | Used % | State | Fallback |");
  lines.push("| --- | --- | --- | --- | --- | --- | --- | --- |");
  for (const row of report.rows) {
    lines.push(
      `| ${row.name} | ${row.plan} | ${row.note ?? "—"} | ${formatNumber(row.used)} ${row.unit} | ${formatNumber(row.limit)} ${row.unit} / ${row.window} | ${formatPercent(row.percent)} | ${row.state} | ${row.fallback} |`,
    );
  }
  // The unmeasured rows are named under the table, because a reader who sees "critical" and a
  // tally of unknowns cannot tell that most of the table was blank.
  const unknowns = describeUnknowns(report);
  if (unknowns.count) {
    lines.push("");
    lines.push(`**${unknowns.summary}**`);
    if (unknowns.detail) lines.push("");
    if (unknowns.detail) lines.push(`Unmeasured - ${unknowns.detail}`);
  }
  return lines.join("\n");
}

export function renderTable(report) {
  const header = ["SERVICE", "USED", "LIMIT", "USED%", "STATE", "MEASURED"];
  const body = report.rows.map((row) => [
    row.id,
    `${formatNumber(row.used)}`,
    `${formatNumber(row.limit)}/${row.window}`,
    formatPercent(row.percent),
    row.state,
    row.note ?? "—",
  ]);
  const widths = header.map((cell, index) => Math.max(cell.length, ...body.map((line) => line[index].length)));
  const line = (cells) => cells.map((cell, index) => cell.padEnd(widths[index])).join("  ").trimEnd();
  return [line(header), widths.map((width) => "-".repeat(width)).join("  "), ...body.map(line)].join("\n");
}

export function parseArgs(argv) {
  const options = { usage: null, format: "table", failOn: "never", service: null, registry: DEFAULT_REGISTRY_PATH };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const next = () => {
      const value = argv[index + 1];
      if (value === undefined) throw new Error(`${arg} needs a value.`);
      index += 1;
      return value;
    };
    switch (arg) {
      case "--usage": options.usage = next(); break;
      case "--format": options.format = next(); break;
      case "--fail-on": options.failOn = next(); break;
      case "--service": options.service = next(); break;
      case "--registry": options.registry = next(); break;
      case "--help":
      case "-h": options.help = true; break;
      default: throw new Error(`Unknown argument: ${arg}`);
    }
  }
  if (!["table", "md", "json"].includes(options.format)) {
    throw new Error(`--format must be table, md or json (got ${options.format}).`);
  }
  if (!["never", "warn", "critical"].includes(options.failOn)) {
    throw new Error(`--fail-on must be never, warn or critical (got ${options.failOn}).`);
  }
  return options;
}

const HELP = `ZIKR free-tier budget

  node scripts/free-tier-budget.mjs [--usage usage.json] [--format table|md|json]
                                    [--service <id>] [--fail-on never|warn|critical]

Without --usage the registry itself is printed. With --usage every service is
compared to the limit it will actually respect (selfCap when set, otherwise the
vendor limit) and marked ok, warn (at or past the alert threshold), critical
(at or past the limit) or unknown (no usage recorded).

Exit codes: 0 ok, 2 when --fail-on trips, 1 on error.
`;

function main(argv) {
  let options;
  try {
    options = parseArgs(argv);
  } catch (error) {
    console.error(`free-tier-budget: ${error.message}`);
    return 1;
  }

  if (options.help) {
    process.stdout.write(HELP);
    return 0;
  }

  try {
    const registry = loadRegistry(options.registry);
    const usage = options.usage ? JSON.parse(readFileSync(options.usage, "utf8")) : null;
    const report = buildReport(registry, usage);

    if (options.service) {
      report.rows = report.rows.filter((row) => row.id === options.service);
      if (report.rows.length === 0) throw new Error(`unknown service "${options.service}".`);
    }

    if (options.format === "json") {
      process.stdout.write(`${JSON.stringify({ ...report, worst: worstState(report) }, null, 2)}\n`);
    } else if (options.format === "md") {
      process.stdout.write(`${renderMarkdown(report)}\n`);
    } else {
      process.stdout.write(`${renderTable(report)}\n`);
      const worst = worstState(report);
      const unknowns = describeUnknowns(report);
      process.stdout.write(`\nworst: ${worst} | ok ${report.counts.ok ?? 0} | warn ${report.counts.warn ?? 0} | critical ${report.counts.critical ?? 0} | ${unknowns.summary}\n`);
      if (unknowns.detail) process.stdout.write(`unmeasured: ${unknowns.detail}\n`);
    }

    const worst = worstState(report);
    const failsOnWarn = options.failOn === "warn" && (worst === "warn" || worst === "critical");
    const failsOnCritical = options.failOn === "critical" && worst === "critical";
    if (failsOnWarn || failsOnCritical) {
      console.error(explainFailure(report));
      return 2;
    }
    return 0;
  } catch (error) {
    console.error(`free-tier-budget: ${error.message}`);
    return 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  process.exit(main(process.argv.slice(2)));
}
