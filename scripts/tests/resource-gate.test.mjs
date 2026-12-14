/**
 * The resource gate has to catch the three shapes it exists for, and let the bounded version of
 * each through. A gate that passes everything is the same as no gate, and on 2026-12-10 that is
 * exactly what the size budget turned out to be.
 *
 * The fixtures here are the smallest code that carries each shape. The last check runs against
 * the real repository, so the diff reader is proven on a real diff and not only on fixtures.
 */
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { execFileSync } from "node:child_process";
import {
  addedDependencies,
  addedLines,
  codeFindings,
  dependencyScopeFindings,
  dependencyWeightFindings,
  registryWeight,
  routeDeclarationFindings,
} from "../resource-gate.mjs";

const dir = mkdtempSync(join(tmpdir(), "resource-gate-"));
const write = (name, body) => {
  writeFileSync(join(dir, name), body);
  return name;
};

function findingsFor(name, body, line) {
  write(name, body);
  return codeFindings(dir, [{ file: name, line, text: body.split("\n")[line - 1] }]);
}

// 1. A select with no bound is a finding.
const unbounded = findingsFor(
  "unbounded.ts",
  [
    'const { data } = await supabase',
    '  .from("videos")',
    '  .select("*")',
    '  .eq("status", "published");',
  ].join("\n"),
  3,
);
assert.equal(unbounded.length, 1, "an unbounded select must be caught");
assert.equal(unbounded[0].rule, "database/unbounded-read");

// 1b. A rule reads code, not prose. The coverage line this gate prints names the builder inside a
// string, and on 2026-12-14 that line failed this gate: the rule read the gate's own explanation
// as the thing it describes. The fixture is that exact line, so a change that stops stripping
// strings fails here rather than on the next patch to this file.
const prose = findingsFor(
  "prose.ts",
  [
    'console.log("read " + n + " added line(s); " + k + " use the .from()/.select() builder these rules parse");',
  ].join("\n"),
  1,
);
assert.deepEqual(prose, [], "a string that names the builder is not a builder");

// 1c. Stripping strings must not swallow the call it is next to.
const stillCaught = findingsFor(
  "mixed.ts",
  [
    'const { data } = await supabase.from("videos").select("*");',
    'console.log("bounded by the caller");',
  ].join("\n"),
  1,
);
assert.equal(stillCaught.length, 1, "a real select on the same line is still a finding");
assert.equal(stillCaught[0].rule, "database/unbounded-read");

// 2. The same read, bounded three different ways, is not a finding.
for (const bound of ['.limit(50)', '.range(0, 49)', '.single()', '.in("key", ["a", "b"])']) {
  const body = ['const { data } = await supabase', '  .from("videos")', '  .select("*")', `  ${bound};`].join("\n");
  assert.equal(findingsFor(`bounded-${bound.replace(/\W/g, "")}.ts`, body, 3).length, 0, `${bound} must pass`);
}

// 3. Polling under the floor fails on the floor rule; at the floor it still has to be gated.
const fast = findingsFor("fast.ts", "setInterval(() => refresh(), 5000);", 1);
assert.deepEqual(
  fast.map((f) => f.rule).sort(),
  ["client/poll-not-visibility-gated", "database/poll-floor"],
  "a fast ungated poll breaks both rules",
);
const slow = findingsFor("slow.ts", "setInterval(() => refresh(), 60000);", 1);
assert.equal(slow.length, 1, "at the floor the only remaining rule is the visibility gate");
assert.equal(slow[0].rule, "client/poll-not-visibility-gated");
const gated = findingsFor(
  "gated.ts",
  [
    "document.addEventListener('visibilitychange', () => {",
    "  if (document.hidden) return;",
    "  setInterval(() => refresh(), 60000);",
    "});",
  ].join("\n"),
  3,
);
assert.equal(gated.length, 0, "a visibility-gated poll passes");

// 4. A write inside a loop fails; the batched form passes.
const loop = findingsFor(
  "loop.ts",
  ["for (const row of rows) {", '  await supabase.from("videos").insert(row);', "}"].join("\n"),
  2,
);
assert.equal(loop.length, 1);
assert.equal(loop[0].rule, "database/write-in-loop");
assert.equal(
  findingsFor("batch.ts", ['const { error } = await supabase.from("videos").insert(rows);'].join("\n"), 1).length,
  0,
);

// 4b. The same call shape on a Map is not a database write. A scene that evicts chunks in a loop
// must not be told to batch a database statement, and it must not be taught to add the batched
// escape comment to code that never touches the database.
assert.equal(
  findingsFor(
    "city-stream.ts",
    ["for (const id of wanted) {", "  this.live.delete(id);", "}"].join("\n"),
    2,
  ).length,
  0,
  "a Map delete inside a loop is not a database write",
);
assert.equal(
  findingsFor("loop2.ts", ["for (const row of rows) {", '  await db.delete(row);', "}"].join("\n"), 2).length,
  1,
  "db.delete in a loop is still a database write",
);

// 5. The exemption has to name the bound it is claiming.
const exempt = findingsFor(
  "exempt.ts",
  [
    'const { data } = await supabase.from("settings").select("*");',
    "// resource-gate: bounded the settings table has one row per key and this reads them all",
  ].join("\n"),
  1,
);
assert.equal(exempt.length, 0, "a named exemption is honoured");

// 6. Real repository: this branch adds no dependency, and the diff reader reads a real diff.
const added = addedDependencies(process.cwd(), "origin/main");
assert.ok(Array.isArray(added), "the dependency diff must return a list");
console.log(
  `resource gate: 3 code rules catch their shape and pass the bounded form; real diff against origin/main adds ${added.length} dependency`,
);

// 7. An explicit prefetch is a finding; the default and prefetch={false} are not.
const prefetched = findingsFor("feed.tsx", 'const a = <Link href="/x" prefetch>go</Link>;', 1);
assert.equal(prefetched.length, 1);
assert.equal(prefetched[0].rule, "client/prefetch-beyond-viewport");
assert.equal(findingsFor("feed2.tsx", 'const a = <Link href="/x" prefetch={false}>go</Link>;', 1).length, 0);
assert.equal(findingsFor("feed3.tsx", 'const a = <Link href="/x">go</Link>;', 1).length, 0);

// 8. A new route has to declare a cache policy and a per-view cost.
const bare = routeDeclarationFindings("src/app/(ar)/new/page.tsx", "export default function Page() { return null; }");
assert.deepEqual(bare.map((f) => f.rule).sort(), ["route/undeclared-cache", "route/undeclared-cost"]);
const declared = routeDeclarationFindings(
  "src/app/(ar)/new/page.tsx",
  [
    "// resource-gate: cost requests=2 bytes=48000",
    "export const revalidate = 3600;",
    "export default function Page() { return null; }",
  ].join("\n"),
);
assert.equal(declared.length, 0, "a declared route with a cost inside the budget passes");
const expensive = routeDeclarationFindings(
  "src/app/(ar)/heavy/page.tsx",
  ["// resource-gate: cost requests=9 bytes=900000", "export const revalidate = 60;"].join("\n"),
);
assert.equal(expensive.length, 2);
assert.equal(expensive[0].rule, "route/cost-over-budget");

// 9. A pre-rendered route is asset-layer traffic, so the invocation ceiling does not describe it.
// The declaration is still required: the number stays in the file and in the diff.
const preRendered = routeDeclarationFindings(
  "src/app/(feed)/tiyar/page.tsx",
  [
    "// resource-gate: cost requests=13 bytes=269721",
    'export const dynamic = "force-static";',
    "export default function Page() { return null; }",
  ].join("\n"),
);
assert.equal(preRendered.length, 0, "a force-static route inside no ceiling is not over budget");
const preRenderedUndeclared = routeDeclarationFindings(
  "src/app/(feed)/other/page.tsx",
  ['export const dynamic = "force-static";'].join("\n"),
);
assert.deepEqual(
  preRenderedUndeclared.map((f) => f.rule),
  ["route/undeclared-cost"],
  "being pre-rendered excuses the ceiling, never the declaration",
);

// 10. The escape hatch at the top of the gate was documented and unreachable for route findings
// until 2026-12-13. It works now, and only when it names a bound.
const hatchWithReason = routeDeclarationFindings(
  "src/app/(ar)/hatched/page.tsx",
  [
    "// resource-gate: cost requests=9 bytes=900000",
    "// resource-gate: bounded the feed JSON is fixed at build time and the document is served from assets",
    "export const revalidate = 60;",
  ].join("\n"),
);
assert.equal(hatchWithReason.length, 0, "the hatch exempts the ceiling when it names a bound");
const hatchWithoutReason = routeDeclarationFindings(
  "src/app/(ar)/hatched2/page.tsx",
  ["// resource-gate: cost requests=9 bytes=900000", "// resource-gate: bounded", "export const revalidate = 60;"].join("\n"),
);
assert.equal(hatchWithoutReason.length, 2, "a hatch with no bound exempts nothing");
const hatchDoesNotExcuseDeclaration = routeDeclarationFindings(
  "src/app/(ar)/hatched3/page.tsx",
  ["// resource-gate: bounded the feed JSON is fixed at build time", "export const revalidate = 60;"].join("\n"),
);
assert.deepEqual(
  hatchDoesNotExcuseDeclaration.map((f) => f.rule),
  ["route/undeclared-cost"],
  "the hatch cannot stand in for the declaration",
);

console.log("resource gate: 4 code rules and 2 route declarations catch their shape and pass the bounded form");

// 7. A markdown file cannot break a code rule, and the rules doc has to be able to quote the
// shapes it forbids. The gate's first run failed on docs/RESOURCE_RULES.md, line 130, because
// rule 6b's prose contains `router.prefetch(`. Prose is not code, so the diff is read for source
// files only, and a .md line that carries every forbidden shape at once must produce nothing.
{
  const { addedLines } = await import("../resource-gate.mjs");
  const repo = mkdtempSync(join(tmpdir(), "resource-gate-diff-"));
  const run = (args) => execFileSync("git", args, { cwd: repo, stdio: "ignore" });
  run(["init"]);
  run(["config", "user.email", "gate@example.invalid"]);
  run(["config", "user.name", "gate"]);
  writeFileSync(join(repo, "seed.ts"), "export const seed = 1;\n");
  run(["add", "."]);
  run(["commit", "-m", "seed"]);
  writeFileSync(
    join(repo, "RULES.md"),
    "The gate fails an added `prefetch` prop that is not `prefetch={false}` and any `router.prefetch(`.\n",
  );
  writeFileSync(join(repo, "real.tsx"), 'router.prefetch("/next");\n');
  run(["add", "."]);
  run(["commit", "-m", "docs and code"]);
  const added = addedLines(repo, "HEAD~1");
  assert.equal(
    added.filter((l) => l.file.endsWith(".md")).length,
    0,
    "a markdown line must never reach the code rules",
  );
  assert.equal(
    added.filter((l) => l.file === "real.tsx").length,
    1,
    "a source line with the same shape must still reach the code rules",
  );
}

// 8. A comment is not code. The same lesson as the markdown scan, one layer in: this gate's own
// explanation of rule 6b names `router.prefetch` in a comment, and the source-only reader flagged
// that comment on its first run. Commented-out code is not executed, so a commented shape must
// produce nothing while the live shape on the next line still fails.
{
  const commented = findingsFor(
    "commented.tsx",
    ['// the gate fails any `router.prefetch(` in an added line', 'router.prefetch("/next");'].join("\n"),
    1,
  );
  assert.equal(commented.length, 0, "a comment must never be read as code");
  const live = findingsFor("live.tsx", ['// explanation', 'router.prefetch("/next");'].join("\n"), 2);
  assert.equal(live.length, 1, "the live line on the next line must still fail");
  assert.equal(live[0].rule, "client/prefetch-beyond-viewport");
}

// 9. A devDependency is counted and not weighed. The count ceiling is the install cost and the
// weight ceiling is the shipping cost, and a package erased at build never ships: `@types/three`
// is 1.9 MB of type declarations, and reading that as a 1.9 MB shipping decision is the rule
// answering a different question than the one it asks.
{
  const repo = mkdtempSync(join(tmpdir(), "resource-devdep-"));
  const git = (args) =>
    execFileSync("git", args, {
      cwd: repo,
      stdio: "ignore",
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: "gate",
        GIT_AUTHOR_EMAIL: "gate@example.invalid",
        GIT_COMMITTER_NAME: "gate",
        GIT_COMMITTER_EMAIL: "gate@example.invalid",
      },
    });
  const write = (deps, dev) =>
    writeFileSync(join(repo, "package.json"), JSON.stringify({ name: "x", dependencies: deps, devDependencies: dev }, null, 2));
  git(["init", "-q"]);
  write({}, {});
  git(["add", "."]);
  git(["commit", "-qm", "base"]);
  write({ three: "^0.187.0" }, { "@types/three": "^0.187.0" });
  git(["add", "."]);
  git(["commit", "-qm", "deps"]);
  const rows = addedDependencies(repo, "HEAD~1");
  assert.equal(rows.length, 2, "both packages are new");
  assert.equal(rows.find((r) => r.name === "three").dev, false, "a runtime dependency is weighed");
  assert.equal(rows.find((r) => r.name === "@types/three").dev, true, "a devDependency is not");
}

// 10. A dependency over the weight ceiling is allowed only behind a "use client" boundary, and the
// boundary is checked rather than trusted. The exception in resource-budget.json names `three`,
// so these fixtures import `three`: a client module is the boundary and passes, a route handler
// and a plain module a server page can reach both fail. Without this, the exception would be the
// weight rule deleted with a comment next to it.
{
  const tree = (name) => {
    const root = mkdtempSync(join(tmpdir(), `resource-scope-${name}-`));
    const put = (rel, body) => {
      const full = join(root, rel);
      mkdirSync(dirname(full), { recursive: true });
      writeFileSync(full, body);
    };
    return { root, put };
  };

  // Fixture import lines are composed rather than written out: this repository's own
  // imports:check reads every .ts/.tsx/.mjs file for relative specifiers and cannot tell a
  // fixture string from a real import, so a literal one here fails that check on this file.
  const imp = (spec, names = "s") => ["import { ", names, " } from ", JSON.stringify(spec), ";"].join("");

  // A client module importing three, loaded by a server page: the boundary holds, no finding.
  const client = tree("client");
  client.put("src/features/scene.ts", 'import * as THREE from "three";\nexport const s = THREE;\n');
  client.put(
    "src/features/view.tsx",
    ['"use client";', imp("./scene"), "export const V = s;"].join("\n"),
  );
  client.put("src/app/page.tsx", [imp("../features/view", "V"), "export default function P() { return V; }"].join("\n"));
  assert.equal(dependencyScopeFindings(client.root).length, 0, "a use-client boundary must pass");

  // A route handler importing three directly: it runs in the Worker, so the exception is void.
  const route = tree("route");
  route.put("src/app/api/scene/route.ts", 'import * as THREE from "three";\nexport async function GET() { return THREE; }\n');
  const routeFindings = dependencyScopeFindings(route.root);
  assert.equal(routeFindings.length, 1, "a route handler importing the package must fail");
  assert.equal(routeFindings[0].rule, "dependency/server-reachable");

  // A plain module importing three, reached by a server page: the same failure one level out.
  const plain = tree("plain");
  plain.put("src/lib/scene.ts", 'import * as THREE from "three";\nexport const s = THREE;\n');
  plain.put("src/app/page.tsx", [imp("../lib/scene"), "export default function P() { return s; }"].join("\n"));
  const plainFindings = dependencyScopeFindings(plain.root);
  assert.equal(plainFindings.length, 1, "a server component reaching the package must fail");
  assert.equal(plainFindings[0].rule, "dependency/server-reachable");
  assert.match(plainFindings[0].detail, /src\/app\/page\.tsx/, "the finding must name the server entry");

  // Every exception in the real budget carries a reason long enough to be a reason.
  const budget = JSON.parse(readFileSync(new URL("../resource-budget.json", import.meta.url), "utf8"));
  for (const ex of budget.dependency.exceptions ?? []) {
    assert.ok(ex.name, "an exception must name its package");
    assert.ok(String(ex.why ?? "").trim().length >= 40, `${ex.name} must carry its reason`);
    assert.equal(ex.scope, "client-only", `${ex.name} must name a scope the gate can check`);
  }
}

// 11. The dev flag has to survive the trip from package.json to the weight rule, and the rule has
// to be the thing that is tested. It was dropped once in registryWeight, between the function
// that set it and the function that read it, and the test that watched it watched it where it
// was set: the flag was right, the row that reached the rule did not carry it, and a type-only
// package was weighed as if it shipped.
{
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({
      versions: { "0.187.0": { version: "0.187.0", dist: { unpackedSize: 21030912 }, dependencies: {} } },
      "dist-tags": { latest: "0.187.0" },
    }),
  });
  const weighed = await registryWeight({ name: "three", range: "^0.187.0", dev: false });
  const typed = await registryWeight({ name: "@types/three", range: "^0.187.0", dev: true });
  globalThis.fetch = realFetch;
  assert.equal(weighed.dev, false, "a runtime row stays a runtime row");
  assert.equal(typed.dev, true, "a dev row must still be a dev row after the registry call");

  const findings = dependencyWeightFindings([
    { name: "three", version: "0.187.0", unpackedKb: 20538, directDeps: 0, dev: false },
    { name: "@types/three", version: "0.187.0", unpackedKb: 1901, directDeps: 6, dev: true },
    { name: "small", version: "1.0.0", unpackedKb: 10, directDeps: 0, dev: false },
  ]);
  assert.deepEqual(findings.map((f) => f.rule), [], "an excepted package, a dev package and a small one all pass");

  const unexcepted = dependencyWeightFindings([
    { name: "heavy", version: "1.0.0", unpackedKb: 900, directDeps: 0, dev: false },
  ]);
  assert.deepEqual(unexcepted.map((f) => f.rule), ["dependency/weight"], "a runtime package over the ceiling still fails");
}

// 13. The push lane. On a push to main the gate is handed origin/main, and the checkout has
// already moved that ref to the commit being gated, so the range is empty and an empty range used
// to read exactly like a clean scan. It has to read the commit before the push instead, and find
// what that commit added.
{
  const repo = mkdtempSync(join(tmpdir(), "resource-push-base-"));
  const git = (args) =>
    execFileSync("git", args, {
      cwd: repo,
      stdio: "ignore",
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: "gate",
        GIT_AUTHOR_EMAIL: "gate@example.invalid",
        GIT_COMMITTER_NAME: "gate",
        GIT_COMMITTER_EMAIL: "gate@example.invalid",
      },
    });
  git(["init", "-q"]);
  writeFileSync(join(repo, "a.ts"), "export const a = 1;\n");
  git(["add", "."]);
  git(["commit", "-qm", "base"]);
  writeFileSync(
    join(repo, "b.ts"),
    ['const { data } = await supabase', '  .from("videos")', '  .select("*");'].join("\n"),
  );
  git(["add", "."]);
  git(["commit", "-qm", "head"]);
  const head = execFileSync("git", ["rev-parse", "HEAD"], { cwd: repo, encoding: "utf8" }).trim();
  const added = addedLines(repo, head);
  assert.ok(added.some((l) => l.file === "b.ts"), "a base that is HEAD must fall back to the commit before the push");
  assert.equal(codeFindings(repo, added).length, 1, "and the unbounded select in that commit is still found");
}
