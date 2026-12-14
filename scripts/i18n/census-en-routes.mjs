#!/usr/bin/env node
/**
 * Census of Arabic on the English tree, route by route, with what each route is.
 *
 *   node scripts/i18n/census-en-routes.mjs                       # measure a local build
 *   node scripts/i18n/census-en-routes.mjs --base http://localhost:3100
 *   node scripts/i18n/census-en-routes.mjs --json                # the same rows as JSON
 *
 * verify-en-arabic.mjs answers one question: did this route gain Arabic since it was
 * reviewed. This answers the planning question that number cannot: of the routes that
 * still carry Arabic, which are ours to finish and which are somebody else's words.
 *
 * The count is the guard's own: visible Arabic strings in the rendered HTML, counted the
 * same way, so the two numbers are comparable. The kind comes from the reviewed reason
 * already recorded in scripts/en-arabic-baseline.json, so nothing here is a guess about
 * intent. A route with no budget entry is reported as unbudgeted rather than as zero.
 *
 * Local counts are source counts: a page whose copy lives in the database renders empty
 * without one, and the row says so instead of reading as finished.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";

const ARABIC = /[\u0600-\u06FF]/;
const ALWAYS_ALLOWED = new Set(["العربية", "ZIKR | ذِكرٌ"]);
const args = process.argv.slice(2);
const BASE = (
  args.includes("--base")
    ? args[args.indexOf("--base") + 1]
    : "http://localhost:3100"
).replace(/\/$/, "");
const JSON_OUT = args.includes("--json");
// Positional arguments narrow the run to those routes, which is what a review wants.
const ONLY = args.filter(
  (a, i) => !a.startsWith("--") && args[i - 1] !== "--base"
);

/** The four kinds of Arabic the baseline already distinguishes, by its reviewed reason. */
const KINDS = [
  { kind: "ours-to-finish", match: /page copy we wrote/i },
  { kind: "content-stays-ui-owed", match: /scripture and narration stay/i },
  { kind: "third-party-words", match: /YouTube and Facebook/i },
  { kind: "admin-entered", match: /entered by an admin/i },
];

function kindOf(reason) {
  if (!reason) return "unbudgeted";
  return KINDS.find(entry => entry.match.test(reason))?.kind ?? "unreviewed";
}

function routes() {
  const enDir = join(process.cwd(), "src", "app", "en");
  const out = [];
  const walk = dir => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name === "page.tsx") {
        const route = relative(enDir, full)
          .split(sep)
          .join("/")
          .replace(/\/?page\.tsx$/, "");
        if (!route.includes("[")) out.push(route ? "/" + route : "/");
      }
    }
  };
  walk(enDir);
  return out.sort();
}

/** The same extraction verify-en-arabic.mjs uses, so the counts are comparable. */
function arabicStrings(html) {
  const withoutCode = html.replace(
    /<(script|style|noscript)\b[\s\S]*?<\/\1>/gi,
    " "
  );
  const text = withoutCode.replace(/<[^>]+>/g, "\n");
  return text
    .split("\n")
    .map(line => line.trim())
    .filter(
      line =>
        line &&
        ARABIC.test(line) &&
        !ALWAYS_ALLOWED.has(line) &&
        !line.startsWith("©")
    );
}

async function measure(path) {
  const response = await fetch(`${BASE}/en${path === "/" ? "" : path}`, {
    redirect: "manual",
    headers: { "user-agent": "Mozilla/5.0 (compatible; zikr-census)" },
  });
  if (response.status >= 300 && response.status < 400)
    return { redirect: response.status };
  if (response.status !== 200) return { failed: response.status };
  const html = await response.text();
  if (
    /Just a moment|Access denied|Worker exceeded resource limits/i.test(
      html.slice(0, 4000)
    )
  ) {
    return { challenged: true };
  }
  return { count: arabicStrings(html).length };
}


/**
 * Is the count a total or a floor?
 *
 * The guard counts what is on screen. A page that renders one item at a time, a tab, a
 * step, a quiz card that shows the next question only after an answer, shows one item and
 * holds the rest. /kids/adventures measures 5 and holds eight missions of four fields each,
 * because only the first mission is rendered until a child taps one. So a count on an
 * interactive route is a floor, not the size of the job, and the difference has to be
 * visible next to the number.
 *
 * The check is a heuristic: a page or a component in its import graph that calls useState
 * is probably interactive. It over-reports (a component can hold state and render
 * everything), so a floor means "look at the items behind it", never "this route is big".
 */
function interactivityOf(path) {
  const page = join(process.cwd(), "src", "app", "(ar)", path === "/" ? "" : path.slice(1), "page.tsx");
  const seen = new Set();
  const queue = [page];
  while (queue.length) {
    const file = queue.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    let source;
    try {
      source = readFileSync(file, "utf8");
    } catch {
      continue;
    }
    if (/useState\s*\(/.test(source)) return "floor";
    for (const match of source.matchAll(/from\s+["']([^"']+)["']/g)) {
      const spec = match[1];
      const base = spec.startsWith("@/")
        ? join(process.cwd(), "src", spec.slice(2))
        : spec.startsWith(".")
          ? join(dirname(file), spec)
          : null;
      if (!base) continue;
      for (const ext of [".tsx", ".ts", "/index.tsx", "/index.ts"]) {
        if (existsSync(base + ext)) queue.push(base + ext);
      }
    }
  }
  return "total";
}

const baseline = JSON.parse(
  readFileSync(
    join(process.cwd(), "scripts", "en-arabic-baseline.json"),
    "utf8"
  )
);
const rows = [];
for (const path of ONLY.length ? ONLY : routes()) {
  const entry = baseline[path];
  const measured = await measure(path);
  rows.push({
    path,
    kind: kindOf(entry?.reason),
    countIs: interactivityOf(path),
    budget: entry?.budget ?? null,
    count: measured.count ?? null,
    status: measured.redirect
      ? `redirect ${measured.redirect}`
      : measured.failed
        ? `http ${measured.failed}`
        : measured.challenged
          ? "challenge page"
          : "ok",
  });
}

const byKind = {};
for (const row of rows) {
  byKind[row.kind] ??= { routes: 0, budget: 0, measured: 0 };
  byKind[row.kind].routes += 1;
  byKind[row.kind].budget += row.budget ?? 0;
  byKind[row.kind].measured += row.count ?? 0;
}

if (JSON_OUT) {
  console.log(JSON.stringify({ base: BASE, rows, byKind }, null, 2));
} else {
  console.log(`# Arabic on the English tree, measured against ${BASE}\n`);
  console.log("| route | kind | count is | budget | measured | note |");
  console.log("| --- | --- | --- | --- | --- | --- |");
  for (const row of rows.sort((a, b) => (b.count ?? -1) - (a.count ?? -1))) {
    console.log(
      `| ${row.path} | ${row.kind} | ${row.countIs} | ${row.budget ?? "-"} | ${row.count ?? "-"} | ${row.status} |`
    );
  }
  console.log("\n## By kind\n");
  console.log("| kind | routes | budget | measured |");
  console.log("| --- | --- | --- | --- |");
  for (const [kind, totals] of Object.entries(byKind).sort(
    (a, b) => b[1].measured - a[1].measured
  )) {
    console.log(
      `| ${kind} | ${totals.routes} | ${totals.budget} | ${totals.measured} |`
    );
  }
  console.log(
    "\nmeasured counts source only: a route whose copy lives in the database renders empty here and must be read with its budget. `floor` means the page renders one item at a time, so the count is what is on screen rather than the size of the job."
  );
}
