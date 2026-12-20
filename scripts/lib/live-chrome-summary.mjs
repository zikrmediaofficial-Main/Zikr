function resultLabel(result, budget) {
  if (result.measurementError)
    return `measurement failed: ${result.measurementError}`;
  if (result.challenged)
    return `challenge/error page (HTTP ${result.status}), not measured`;
  if (result.failed) return `HTTP ${result.status}, not measured`;
  if (result.redirected) return `redirect ${result.status}, not measured`;
  if (result.unmeasured)
    return `database-backed content not measurable here (${result.count} strings observed)`;
  return result.count > budget
    ? `budget breach (${result.count} > ${budget})`
    : `measured (${result.count} / ${budget})`;
}

export function buildArabicStepSummary(
  results,
  baseline,
  { configurationFailure = null } = {}
) {
  const rows = results.map(result => {
    const budget = baseline[result.path]?.budget ?? 0;
    return { result, budget, label: resultLabel(result, budget) };
  });
  const breached = rows.filter(
    ({ result, budget }) =>
      !result.measurementError &&
      !result.failed &&
      !result.challenged &&
      !result.redirected &&
      result.count > budget
  );
  const measurementFailures = rows.filter(
    ({ result }) =>
      result.measurementError || result.failed || result.challenged
  );
  const checks = [];
  if (breached.length)
    checks.push(
      `Arabic-string budget exceeded on ${breached.map(({ result }) => result.path).join(", ")}`
    );
  if (measurementFailures.length)
    checks.push(
      `measurement unavailable on ${measurementFailures.map(({ result }) => result.path).join(", ")}`
    );
  if (configurationFailure) checks.push(configurationFailure);
  const lines = [
    "## Live Chrome Guard: Arabic on English routes",
    `Checked ${results.length} route(s). Existing per-route budgets are unchanged. Failed checks: ${checks.length ? checks.join("; ") : "none"}.`,
    "| Route | Budget | Measured Arabic strings | Result |",
    "|---|---:|---:|---|",
  ];
  for (const { result, budget, label } of rows) {
    const count =
      result.measurementError ||
      result.failed ||
      result.challenged ||
      result.redirected
        ? "not measured"
        : result.count;
    lines.push(`| ${result.path} | ${budget} | ${count} | ${label} |`);
  }
  return lines.join("\n") + "\n";
}
