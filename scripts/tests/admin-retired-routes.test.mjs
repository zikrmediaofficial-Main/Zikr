// A retired admin route is an edge rule, not a page.
//
// /admin/library, /admin/editorial and the seven others used to keep a page whose whole body was
// redirect(). It answered 200, it cost a Worker invocation to say nothing, and the route inventory
// counted it as a page. The owner's instruction was to delete the duplicate page and keep the
// address working; public/_redirects is what keeps it working, before the Worker runs.
//
// The guarantee that has to survive the next deletion is this one: every admin page removed from
// the tree has an exact edge rule, and that rule points at a page that still exists. The deleted
// list is read from git, so a tenth page deleted without a rule fails here on its own - nobody has
// to remember to add it to a list. A redirect to a page that is itself gone is the same defect in
// a different hat, which is why the target is checked for a page rather than for a string.
//
// When the checkout has no git history the deletion half says so and the other checks still run.
// That is a gap in the proof, not a pass, and it is printed.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const ADMIN_ROOT = "src/app/(ar)/admin";
const ROUTES_ROOT = "src/app/(ar)";
const REDIRECTS = "public/_redirects";

const read = (path) => readFileSync(path, "utf8");

function pageRoutes(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...pageRoutes(full));
    else if (entry.name === "page.tsx") out.push("/" + full.slice(ROUTES_ROOT.length + 1).replace(/\/page\.tsx$/, ""));
  }
  return out;
}

/** A page that renders nothing: its whole body is a redirect() and it has no JSX of its own. */
function isRedirectStub(source) {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  return /\bredirect\(/.test(code) && !/<[A-Za-z]/.test(code);
}

const rules = read(REDIRECTS)
  .split("\n")
  .map((line) => line.trim())
  .filter((line) => line && !line.startsWith("#"))
  .map((line) => {
    const [from, to, status] = line.split(/\s+/);
    return { from, to, status };
  });
const REDIRECT_STATUSES = new Set(["301", "307", "308"]);
const ruleBySource = new Map(rules.map((rule) => [rule.from, rule]));
const ruleSources = new Set(ruleBySource.keys());
const adminRules = rules.filter((rule) => rule.from.startsWith("/admin/"));

function hasPage(route) {
  return existsSync(join(ROUTES_ROOT, route.replace(/^\//, ""), "page.tsx"));
}

// 1. No admin page may be a redirect stub. The aliases are edge rules now, and a new page that
//    only redirects is the same waste with a newer date on it.
const liveRoutes = pageRoutes(ADMIN_ROOT);
const stubs = liveRoutes.filter((route) => isRedirectStub(read(join(ROUTES_ROOT, route.replace(/^\//, ""), "page.tsx"))));
assert.deepEqual(stubs, [], "an admin page that only redirects must be deleted and answered from public/_redirects instead");

// 2. Every admin rule is an exact path whose target is a page that exists and is not itself a rule.
//    This is the half that needs no git: it holds for every rule in the file, old and new.
for (const rule of adminRules) {
  assert.ok(!rule.from.includes("*"), `an admin rule must not be dynamic: ${rule.from}`);
  assert.ok(!rule.to.includes(":splat"), `an admin rule must not forward a splat: ${rule.from} -> ${rule.to}`);
  assert.ok(REDIRECT_STATUSES.has(rule.status), `an admin rule needs a redirect status: ${rule.from}`);
  assert.ok(!hasPage(rule.from), `an admin rule must not shadow a live page: ${rule.from}`);
  const target = rule.to.split("?")[0];
  assert.ok(hasPage(target), `an admin rule must land on a page that exists: ${rule.from} -> ${rule.to}`);
  assert.ok(!ruleSources.has(target), `an admin rule must land on a page, not on another rule: ${rule.from} -> ${rule.to}`);
}

// 3. Every admin page deleted in this change has a rule, read from git rather than from a list.
function git(args) {
  try {
    return execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return null;
  }
}

const insideRepo = git(["rev-parse", "--git-dir"]) !== null;
if (!insideRepo) {
  console.log("admin-retired-routes: no git history in this checkout, the deleted-page half did not run");
} else {
  const base = process.env.ADMIN_RETIRED_BASE || git(["merge-base", "HEAD", "origin/main"]) || "HEAD";
  const diff = git(["diff", "--diff-filter=D", "--name-only", base, "--", ADMIN_ROOT]);
  const deleted = (diff ?? "")
    .split("\n")
    .filter((line) => line.endsWith("/page.tsx"))
    .map((line) => "/" + line.slice(ROUTES_ROOT.length + 1).replace(/\/page\.tsx$/, ""));
  for (const route of deleted) {
    const rule = ruleBySource.get(route);
    assert.ok(rule, `deleted admin page has no edge rule: ${route}`);
    assert.ok(hasPage(rule.to.split("?")[0]), `the rule for ${route} lands on a page that does not exist: ${rule.to}`);
  }
  console.log(`admin-retired-routes: ${deleted.length} deleted admin page(s) checked against ${adminRules.length} admin rule(s), base ${base.slice(0, 12)}`);
}

console.log("admin-retired-routes: every retired admin address is an exact edge rule onto a live page.");
