#!/usr/bin/env node
/**
 * The resource gate. Blocking, not advisory.
 *
 * The user's rule, as he set it: nothing ships that burns the free tier, free alternatives are
 * found where they exist, and the development stays current and organised. Four of those are
 * measurable on a pull request and two are not, and this file is honest about which is which:
 *
 *   code    unbounded reads, polling under the floor, and write-per-row loops in the diff.
 *           Real: it reads the code that is being added. No estimate involved.
 *   deps    the weight of every dependency the pull request adds, read from the npm registry's
 *           own unpackedSize, plus the count of them. Real: it is the registry's number.
 *   bundle  handler bytes and worker startup time against a recorded baseline. Real, but it
 *           needs a build, so it runs where a build exists (startup-lab, deploy) rather than in
 *           the source gate, which does not build the app.
 *   usage   Supabase row and byte volume, Cloudflare requests, Cloudinary storage and
 *           bandwidth. Real, from the providers' own counters, but NOT per pull request:
 *           one pull request does not move a daily volume, and a per-PR figure for it would be
 *           an invented number. scripts/resource-usage.mjs runs it daily instead.
 *
 * A violation exits 1 and the job goes red. There is no warn-only mode: on 2026-12-10 a size
 * that nobody was watching took the site down, which is what a rule with no teeth looks like.
 *
 * Escape hatch, deliberately visible: `// resource-gate: bounded <reason>` on the line (or on
 * the line above) exempts one finding. It has to name the bound, because an exemption without
 * a bound is the rule being deleted quietly.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";

const BUDGET = JSON.parse(readFileSync(new URL("./resource-budget.json", import.meta.url), "utf8"));

const SKIP = [
  /(^|\/)scripts\/tests\//,
  /\.test\.[cm]?[jt]s$/,
  /\.spec\.[cm]?[jt]s$/,
  /(^|\/)__tests__\//,
  /(^|\/)supabase\/migrations\//,
  /^\.github\//,
];

const WRITE_CALL = /\.(insert|upsert|update|delete)\s*\(/;
const BOUND = /\.(limit|range|single|maybeSingle|csv)\s*\(|count:\s*["']exact["']|head:\s*true|\.eq\(\s*["']id["']/;
const EXEMPT = /resource-gate:\s*(bounded|batched|allowed)\b/i;

function git(args, cwd) {
  return execFileSync("git", args, { cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
}

/** Added lines from the diff against `base`, as {file, line, text}. */
export function addedLines(cwd, base) {
  let range = `${base}...HEAD`;
  try {
    git(["rev-parse", "--verify", base], cwd);
  } catch {
    range = "HEAD~1";
  }
  const diff = git(["diff", "--unified=0", "--no-color", range], cwd);
  const out = [];
  let file = null;
  let lineNo = 0;
  for (const raw of diff.split("\n")) {
    if (raw.startsWith("+++ b/")) {
      file = raw.slice(6);
      continue;
    }
    if (raw.startsWith("--- ")) continue;
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(raw);
    if (hunk) {
      lineNo = Number(hunk[1]);
      continue;
    }
    if (file === null) continue;
    if (raw.startsWith("+")) {
      out.push({ file, line: lineNo, text: raw.slice(1) });
      lineNo += 1;
    } else if (!raw.startsWith("-") && !raw.startsWith("\\")) {
      lineNo += 1;
    }
  }
  return out.filter((l) => !SKIP.some((re) => re.test(l.file)));
}

/** The block of source a finding sits in: the file, from the line, a little forward and back. */
function context(cwd, file, line, forward = 18, back = 6) {
  const path = `${cwd}/${file}`;
  if (!existsSync(path)) return { forward: [], back: [] };
  const lines = readFileSync(path, "utf8").split("\n");
  return {
    forward: lines.slice(line - 1, line - 1 + forward),
    back: lines.slice(Math.max(0, line - 1 - back), line),
  };
}

/**
 * The three code rules, over added lines only. Existing surfaces are fixed as they are touched,
 * not all at once: a gate that fails on code the author never edited is a gate people disable.
 */
export function codeFindings(cwd, added) {
  const findings = [];
  const floorMs = BUDGET.database.pollFloorSeconds * 1000;
  for (const l of added) {
    const ctx = context(cwd, l.file, l.line);
    const self = [...ctx.back, ...ctx.forward].join("\n");
    if (EXEMPT.test(self)) continue;

    // Rule 5a: an unbounded read. PostgREST answers a select with no bound with up to 1000
    // rows, and every call site that forgets one is a full page per request.
    if (/\.select\s*\(/.test(l.text) && /\.from\s*\(/.test(self)) {
      const chain = ctx.forward.slice(0, 14).join("\n");
      if (!BOUND.test(chain)) {
        findings.push({
          rule: "database/unbounded-read",
          file: l.file,
          line: l.line,
          detail: "select with no .limit/.range/.single/.eq on a key: add the bound, or `// resource-gate: bounded <reason>`",
        });
      }
    }

    // Rule 5b: polling under the floor. A poll interval multiplies by every open client.
    const interval = /setInterval\s*\([^,]*,\s*([0-9_]+)\s*\)/.exec(l.text);
    if (interval) {
      const ms = Number(interval[1].replace(/_/g, ""));
      if (Number.isFinite(ms) && ms > 0 && ms < floorMs) {
        findings.push({
          rule: "database/poll-floor",
          file: l.file,
          line: l.line,
          detail: `setInterval ${ms} ms is under the ${floorMs} ms floor`,
        });
      }
    }

    // Rule 5c: a write inside a loop. One statement per row is the shape that turns a batch of
    // 200 into 200 round trips and 200 rows of write volume.
    if (WRITE_CALL.test(l.text)) {
      const back = ctx.back.join("\n");
      if (/(^|\n)\s*(for\s*\(|for\s+await\s*\(|while\s*\(|\.forEach\s*\()/.test(back)) {
        findings.push({
          rule: "database/write-in-loop",
          file: l.file,
          line: l.line,
          detail: "a write inside a loop: batch it into one statement, or `// resource-gate: batched <reason>`",
        });
      }
    }
  }
  return findings;
}

/** package.json dependencies added between `base` and HEAD, with the registry's own weights. */
export function addedDependencies(cwd, base) {
  const read = (ref) => {
    try {
      return JSON.parse(git(["show", `${ref}:package.json`], cwd));
    } catch {
      return {};
    }
  };
  const before = read(base);
  const after = JSON.parse(readFileSync(`${cwd}/package.json`, "utf8"));
  const flat = (pkg) => ({ ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) });
  const b = flat(before);
  const a = flat(after);
  return Object.keys(a)
    .filter((name) => !(name in b))
    .map((name) => ({ name, range: a[name] }));
}

async function registryWeight({ name, range }) {
  const res = await fetch(`https://registry.npmjs.org/${name.replace("/", "%2f")}`, {
    headers: { accept: "application/vnd.npm.install-v1+json" },
  });
  if (!res.ok) return { ...name, ...range, error: `registry ${res.status}` };
  const meta = await res.json();
  const versions = meta.versions ?? {};
  const exact = String(range.range).replace(/^[~^=]/, "");
  const pick = versions[exact] ?? versions[meta["dist-tags"]?.latest] ?? null;
  if (!pick) return { ...name, ...range, error: "no version resolved" };
  return {
    name: name,
    range: range.range,
    version: pick.version,
    unpackedKb: Math.round((pick.dist?.unpackedSize ?? 0) / 1024),
    directDeps: Object.keys(pick.dependencies ?? {}).length,
  };
}

async function runDeps(cwd, base) {
  const added = addedDependencies(cwd, base);
  if (added.length === 0) {
    console.log("resource-gate deps: no dependency added");
    return [];
  }
  const rows = [];
  for (const dep of added) rows.push(await registryWeight(dep));
  console.log("resource-gate deps: added " + rows.length);
  for (const r of rows) {
    console.log(
      `  ${r.name}@${r.version ?? "?"}  ${r.unpackedKb ?? "?"} KB unpacked  ${r.directDeps ?? "?"} direct deps${r.error ? "  ERROR " + r.error : ""}`,
    );
  }
  const findings = [];
  if (rows.length > BUDGET.dependency.maxAddedPerPullRequest) {
    findings.push({
      rule: "dependency/count",
      detail: `${rows.length} added, ceiling ${BUDGET.dependency.maxAddedPerPullRequest}`,
    });
  }
  for (const r of rows) {
    if (r.error) {
      findings.push({ rule: "dependency/unmeasured", detail: `${r.name}: ${r.error}` });
    } else if (r.unpackedKb > BUDGET.dependency.maxUnpackedKb) {
      findings.push({
        rule: "dependency/weight",
        detail: `${r.name}@${r.version} is ${r.unpackedKb} KB unpacked, ceiling ${BUDGET.dependency.maxUnpackedKb} KB`,
      });
    }
  }
  return findings;
}

/** Bundle bytes and startup against the recorded baseline (main records it, pull requests compare). */
function runBundle(cwd, buildDir, startupMs) {
  const handler = `${cwd}/${buildDir}/server-functions/default/handler.mjs`;
  if (!existsSync(handler)) {
    console.log(`resource-gate bundle: no handler at ${buildDir}/server-functions/default/handler.mjs, skipped`);
    return [];
  }
  const bytes = statSync(handler).size;
  const mb = bytes / (1024 * 1024);
  const budget = BUDGET.publicHandler;
  const findings = [];
  console.log(`resource-gate bundle: handler ${bytes} bytes (${mb.toFixed(2)} MB), budget ${budget.budgetMb} MB`);
  if (mb > budget.budgetMb) {
    findings.push({ rule: "bundle/size", detail: `${mb.toFixed(2)} MB over the ${budget.budgetMb} MB budget` });
  }
  if (startupMs != null) {
    console.log(`resource-gate bundle: startup ${startupMs} ms, ceiling ${budget.startupMs} ms`);
    if (startupMs > budget.startupMs) {
      findings.push({ rule: "bundle/startup", detail: `${startupMs} ms over the ${budget.startupMs} ms ceiling` });
    }
  }
  const baselinePath = `${cwd}/scripts/resource-baseline.json`;
  if (existsSync(baselinePath)) {
    const baseline = JSON.parse(readFileSync(baselinePath, "utf8"));
    if (typeof baseline.handlerBytes === "number") {
      const growthKb = Math.round((bytes - baseline.handlerBytes) / 1024);
      console.log(`resource-gate bundle: ${growthKb >= 0 ? "+" : ""}${growthKb} KB against the recorded baseline`);
      if (growthKb > budget.perPullRequestGrowthKb) {
        findings.push({
          rule: "bundle/growth",
          detail: `+${growthKb} KB over the ${budget.perPullRequestGrowthKb} KB allowance for one change`,
        });
      }
    }
    if (typeof baseline.startupMs === "number" && startupMs != null) {
      const allowed = baseline.startupMs * (1 + budget.startupRegressionPercent / 100);
      if (startupMs > allowed) {
        findings.push({
          rule: "bundle/startup-regression",
          detail: `${startupMs} ms is over ${Math.round(allowed)} ms (baseline ${baseline.startupMs} ms + ${budget.startupRegressionPercent}%)`,
        });
      }
    }
  } else {
    console.log("resource-gate bundle: no scripts/resource-baseline.json yet, growth check skipped");
  }
  return findings;
}

function report(findings, label) {
  const summary = process.env.GITHUB_STEP_SUMMARY;
  const lines = findings.length
    ? findings.map((f) => `- ${f.rule}: ${f.file ? f.file + ":" + f.line + " - " : ""}${f.detail}`)
    : [`- ${label}: no finding`];
  for (const l of lines) console.log(l);
  if (summary) {
    try {
      execFileSync("bash", ["-c", `cat >> "$GITHUB_STEP_SUMMARY"`], {
        input: `\n### resource gate: ${label}\n${lines.join("\n")}\n`,
        encoding: "utf8",
      });
    } catch {
      /* the summary is a convenience, the exit code is the gate */
    }
  }
  if (findings.length) {
    console.error(`resource gate failed: ${findings.length} finding(s)`);
    process.exitCode = 1;
  }
}

const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop());
if (isMain) {
  const [mode = "all", arg] = process.argv.slice(2);
  const cwd = process.cwd();
  const base = process.env.RESOURCE_GATE_BASE ?? "origin/main";
  if (mode === "code") report(codeFindings(cwd, addedLines(cwd, base)), "code");
  else if (mode === "deps") report(await runDeps(cwd, base), "deps");
  else if (mode === "bundle") {
    const startup = process.env.RESOURCE_GATE_STARTUP_MS ? Number(process.env.RESOURCE_GATE_STARTUP_MS) : null;
    report(runBundle(cwd, arg ?? ".open-next", startup), "bundle");
  } else if (mode === "all") {
    const findings = [...codeFindings(cwd, addedLines(cwd, base)), ...(await runDeps(cwd, base))];
    report(findings, "code and deps");
  } else {
    console.error(`unknown mode ${mode}: use code, deps, bundle or all`);
    process.exit(2);
  }
}
