export const FAILURE_STATUSES = new Set([499, 500, 502, 503, 504, 429]);
const CACHE_SOURCES = new Set([
  "edgeWorkerCacheAPI",
  "earlyHintsCache",
  "edgeWorkerFetch",
]);

export function classifySource(dimensions = {}, isRunnerAddress = () => false) {
  const source = dimensions.requestSource;
  if (CACHE_SOURCES.has(source)) return "cache";
  if (isRunnerAddress(dimensions.clientIP ?? "")) return "runner";
  if (source === "eyeball") return "visitor";
  return "unknown";
}

export function summarizeRequestSources(
  groups,
  { isRunnerAddress = () => false, isExcludedProbe = () => false } = {}
) {
  const sources = Object.fromEntries(
    ["cache", "runner", "visitor", "unknown"].map(name => [
      name,
      { requests: 0, failed: 0 },
    ])
  );
  const routes = new Map();
  const visitorOnly = { requests: 0, failed: 0 };
  const visitorRoutes = new Map();
  const nonVisitorRoutes = new Map();
  const guardComparableRoutes = new Map();
  for (const group of groups) {
    const count = Number(group.count) || 0;
    const dimensions = group.dimensions ?? {};
    const failed = FAILURE_STATUSES.has(Number(dimensions.edgeResponseStatus))
      ? count
      : 0;
    const source = classifySource(dimensions, isRunnerAddress);
    const excludedProbe = isExcludedProbe(dimensions);
    sources[source].requests += count;
    sources[source].failed += failed;
    const path = dimensions.clientRequestPath ?? "?";
    const route = routes.get(path) ?? { path, requests: 0, failed: 0 };
    route.requests += count;
    route.failed += failed;
    routes.set(path, route);
    if (!excludedProbe) {
      const guardRoute = guardComparableRoutes.get(path) ?? {
        path,
        requests: 0,
        failed: 0,
      };
      guardRoute.requests += count;
      guardRoute.failed += failed;
      guardComparableRoutes.set(path, guardRoute);
      if (source === "visitor") {
        visitorOnly.requests += count;
        visitorOnly.failed += failed;
        const visitorRoute = visitorRoutes.get(path) ?? {
          path,
          requests: 0,
          failed: 0,
        };
        visitorRoute.requests += count;
        visitorRoute.failed += failed;
        visitorRoutes.set(path, visitorRoute);
      } else {
        const nonVisitorRoute = nonVisitorRoutes.get(path) ?? {
          path,
          requests: 0,
          failed: 0,
        };
        nonVisitorRoute.requests += count;
        nonVisitorRoute.failed += failed;
        nonVisitorRoutes.set(path, nonVisitorRoute);
      }
    }
  }
  const totals = Object.values(sources).reduce(
    (sum, item) => ({
      requests: sum.requests + item.requests,
      failed: sum.failed + item.failed,
    }),
    { requests: 0, failed: 0 }
  );
  return {
    sources,
    totals,
    visitor: visitorOnly,
    routes: [...routes.values()],
    visitorRoutes: [...visitorRoutes.values()],
    nonVisitorRoutes: [...nonVisitorRoutes.values()],
    guardComparableRoutes: [...guardComparableRoutes.values()],
  };
}

export function percent(value) {
  return `${(100 * value).toFixed(2)}%`;
}

export function buildErrorRateSummary({
  hours,
  threshold,
  minRequests,
  breakdown,
  guardRows = [],
  analyticsFailure = null,
  sourceFailure = null,
  sourceTruncated = false,
  sourceLimit = 10000,
  runnerCoverage = "available",
  resourceKills = [],
}) {
  const thresholdLabel =
    threshold > 0
      ? percent(threshold)
      : "disabled (ERROR_MAX_RATE is unset or 0)";
  const runnerAvailable = !String(runnerCoverage).startsWith("unknown");
  const lines = [
    "## Error Rate Guard measurement",
    `Window: last ${hours} hours. Route verdict threshold: ${thresholdLabel}; minimum route volume: ${minRequests} requests.`,
  ];
  if (analyticsFailure) {
    lines.push(
      `Guard measurement failed: ${analyticsFailure}. No route verdict was reached from incomplete Analytics data.`
    );
    lines.push(
      "Failed check: Analytics measurement, not the per-route rate or live 1102 check."
    );
    return lines.join("\n") + "\n";
  }
  if (sourceFailure || !breakdown) {
    lines.push(
      `Source breakdown unavailable: ${sourceFailure ?? "no source data"}. All-source request count and error rate are unknown; runner share is unknown. The existing guard verdict still uses its unchanged calculation.`
    );
  } else {
    const all = breakdown.totals;
    const visitors = breakdown.visitor;
    const visitorLabel = runnerAvailable
      ? "Visitor-only"
      : "Eyeball-source estimate (may include unclassified runners)";
    lines.push(
      `All-source: ${all.failed}/${all.requests} failed (${percent(all.failed / Math.max(1, all.requests))}). ${visitorLabel}: ${visitors.failed}/${visitors.requests} failed (${percent(visitors.failed / Math.max(1, visitors.requests))}).`
    );
    if (sourceTruncated)
      lines.push(
        `Source breakdown is partial: Analytics returned the full ${sourceLimit.toLocaleString("en-US")}-row limit, so its totals and route comparisons may omit requests. Guard verdict is unchanged.`
      );
    lines.push(
      `Runner attribution: ${runnerCoverage}. Visitor-source counts use requestSource=eyeball after removing configured own addresses and the warm user agent${runnerAvailable ? "; matched GitHub-hosted runner ranges are removed, but self-hosted or other-provider runners are not identifiable here" : "; unclassified runner traffic may remain"}.`
    );
    lines.push(
      "Request-source shares (share of all-source requests; requests / failed):"
    );
    lines.push("| Source | Share | Requests | Failed | Error rate |");
    lines.push("|---|---:|---:|---:|---:|");
    for (const name of ["cache", "runner", "visitor", "unknown"]) {
      const item = breakdown.sources[name];
      if (name === "runner" && !runnerAvailable) {
        lines.push("| runner | unknown | unknown | unknown | unknown |");
      } else {
        const label =
          name === "visitor" && !runnerAvailable
            ? "visitor / possible runner"
            : name;
        lines.push(
          `| ${label} | ${percent(item.requests / Math.max(1, all.requests))} | ${item.requests} | ${item.failed} | ${percent(item.failed / Math.max(1, item.requests))} |`
        );
      }
    }
  }
  const breached =
    threshold > 0
      ? guardRows.filter(
          row => row.total >= minRequests && row.rate > threshold
        )
      : [];
  lines.push(
    `Current guard checks (unchanged calculation): ${breached.length ? `${breached.length} route(s) over threshold` : "no route over threshold"}.`
  );
  if (breached.length) {
    lines.push("| Route | Current guard rate | Guard requests / failures |");
    lines.push("|---|---:|---:|");
    for (const row of breached)
      lines.push(
        `| ${row.path} | ${percent(row.rate)} | ${row.total} / ${row.failed} |`
      );
  }
  if (
    breakdown &&
    !sourceFailure &&
    runnerAvailable &&
    !sourceTruncated &&
    threshold > 0
  ) {
    const visitorByPath = new Map(
      breakdown.visitorRoutes.map(route => [route.path, route])
    );
    const nonVisitorByPath = new Map(
      breakdown.nonVisitorRoutes.map(route => [route.path, route])
    );
    const guardComparableByPath = new Map(
      breakdown.guardComparableRoutes.map(route => [route.path, route])
    );
    const unreconciled = breached.filter(row => {
      const sourceRoute = guardComparableByPath.get(row.path) ?? {
        requests: 0,
        failed: 0,
      };
      return (
        sourceRoute.requests !== row.total || sourceRoute.failed !== row.failed
      );
    });
    const unreconciledPaths = new Set(unreconciled.map(row => row.path));
    const currentGuardOnly = breached.filter(row => {
      if (unreconciledPaths.has(row.path)) return false;
      const visitorRoute = visitorByPath.get(row.path) ?? {
        requests: 0,
        failed: 0,
      };
      const nonVisitorRoute = nonVisitorByPath.get(row.path) ?? {
        requests: 0,
        failed: 0,
      };
      const visitorRate =
        visitorRoute.failed / Math.max(1, visitorRoute.requests);
      const nonVisitorRate =
        nonVisitorRoute.failed / Math.max(1, nonVisitorRoute.requests);
      return (
        visitorRoute.requests >= minRequests &&
        visitorRate <= threshold &&
        nonVisitorRoute.requests >= minRequests &&
        nonVisitorRate > threshold
      );
    });
    const currentGuardLowSample = breached.filter(row => {
      const visitorRoute = visitorByPath.get(row.path) ?? { requests: 0 };
      return visitorRoute.requests < minRequests;
    });
    const nonVisitorLowSample = breached.filter(row => {
      const nonVisitorRoute = nonVisitorByPath.get(row.path) ?? { requests: 0 };
      const visitorRoute = visitorByPath.get(row.path) ?? { requests: 0 };
      return (
        visitorRoute.requests >= minRequests &&
        nonVisitorRoute.requests < minRequests
      );
    });
    lines.push(
      `Current guard breach not present in visitor-only traffic (route counts reconcile; at least ${minRequests} visitor and non-visitor requests): ${currentGuardOnly.length ? currentGuardOnly.length + " route(s)" : "none"}.`
    );
    lines.push(
      `Guard/source route counts did not reconcile for: ${unreconciled.length ? unreconciled.map(row => row.path).join(", ") : "none"}; no non-visitor attribution is claimed for those routes.`
    );
    if (currentGuardOnly.length) {
      lines.push(
        "| Route | Guard rate | Visitor-only rate | Non-visitor-only rate | Guard requests | Visitor requests | Non-visitor requests |"
      );
      lines.push("|---|---:|---:|---:|---:|---:|---:|");
      for (const row of currentGuardOnly) {
        const visitorRoute = visitorByPath.get(row.path);
        const nonVisitorRoute = nonVisitorByPath.get(row.path) ?? {
          requests: 0,
          failed: 0,
        };
        lines.push(
          `| ${row.path} | ${percent(row.rate)} | ${percent(visitorRoute.failed / Math.max(1, visitorRoute.requests))} | ${percent(nonVisitorRoute.failed / Math.max(1, nonVisitorRoute.requests))} | ${row.total} | ${visitorRoute.requests} | ${nonVisitorRoute.requests} |`
        );
      }
    }
    lines.push(
      `Current guard breach with insufficient visitor sample: ${currentGuardLowSample.length ? currentGuardLowSample.map(row => row.path).join(", ") : "none"}.`
    );
    lines.push(
      `Current guard breach with insufficient non-visitor sample: ${nonVisitorLowSample.length ? nonVisitorLowSample.map(row => row.path).join(", ") : "none"}.`
    );
    const excludedOnly = breakdown.routes.filter(route => {
      const visitorRoute = visitorByPath.get(route.path) ?? {
        requests: 0,
        failed: 0,
      };
      const allRate = route.failed / Math.max(1, route.requests);
      const visitorRate =
        visitorRoute.failed / Math.max(1, visitorRoute.requests);
      return (
        route.requests >= minRequests &&
        allRate > threshold &&
        visitorRoute.requests >= minRequests &&
        visitorRate <= threshold
      );
    });
    const insufficientVisitorSample = breakdown.routes.filter(route => {
      const visitorRoute = visitorByPath.get(route.path) ?? { requests: 0 };
      const allRate = route.failed / Math.max(1, route.requests);
      return (
        route.requests >= minRequests &&
        allRate > threshold &&
        visitorRoute.requests < minRequests
      );
    });
    lines.push(
      `All-source-only threshold breaches (all-source over ${percent(threshold)}, visitor-only at or below it with at least ${minRequests} visitor requests): ${excludedOnly.length ? `${excludedOnly.length} route(s)` : "none"}. This is diagnostic only and does not alter the existing guard verdict.`
    );
    if (excludedOnly.length) {
      lines.push(
        "| Route | All-source rate | Visitor-only rate | All requests | Visitor requests |"
      );
      lines.push("|---|---:|---:|---:|---:|");
      for (const route of excludedOnly) {
        const visitorRoute = visitorByPath.get(route.path);
        lines.push(
          `| ${route.path} | ${percent(route.failed / Math.max(1, route.requests))} | ${percent(visitorRoute.failed / Math.max(1, visitorRoute.requests))} | ${route.requests} | ${visitorRoute.requests} |`
        );
      }
    }
    lines.push(
      `Insufficient visitor sample for an all-source-only comparison: ${insufficientVisitorSample.length ? insufficientVisitorSample.map(route => route.path).join(", ") : "none"}.`
    );
  } else if (threshold <= 0) {
    lines.push(
      "All-source-only threshold assessment: not applicable because ERROR_MAX_RATE is disabled; the existing guard judged no rate threshold."
    );
  } else {
    lines.push(
      "All-source-only threshold assessment: unavailable or incomplete because runner attribution/source totals are unknown; the existing guard verdict is unchanged."
    );
  }
  if (resourceKills.length) {
    lines.push(
      `Live 1102 check failed on ${resourceKills.map(kill => `${kill.path} (live status ${kill.status})`).join(", ")}.`
    );
  }
  lines.push(
    `Failed guard check(s): ${breached.length ? "route rate above threshold" : "none by route rate"}${resourceKills.length ? "; live 1102 detected" : ""}.`
  );
  return lines.join("\n") + "\n";
}
