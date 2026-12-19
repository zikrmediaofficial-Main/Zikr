// The panel must not wear the public site.
//
// The defect this holds shut: /admin lived under the (ar) route group, so every admin page inherited
// SiteShell — the public navbar, the install prompt, the footer — and with them a «تسجيل الدخول»
// button rendered above an admin bar that said super admin. Every one of the 23 doors told a signed-in
// operator two opposite things about their own session, and no page could opt out: a parent layout is
// always drawn.
//
// The fix is structural (its own root in src/app/(admin)), and a structure that nothing asserts is a
// structure that comes back the first time someone adds a page to the public group because that is
// where the other pages are. So this reads the files and fails if the boundary is broken in any of the
// four ways it can be broken.

import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = process.cwd();
const APP = join(ROOT, "src/app");
const PANEL_ROOT = join(APP, "(admin)");
const PUBLIC_GROUP = join(APP, "(ar)");
const PUBLIC_ONLY = ["SiteShell", "Navbar", "Footer", "InstallPrompt", "NotificationPermissionBanner"];

function files(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) files(path, out);
    else if (/\.(tsx|ts|jsx|js|mjs)$/.test(entry)) out.push(path);
  }
  return out;
}

test("the panel has its own root document, and it is the panel document", () => {
  const layout = join(PANEL_ROOT, "layout.tsx");
  assert.ok(existsSync(layout), "src/app/(admin)/layout.tsx is the panel's root; without it the panel falls back to a parent shell");
  const source = readFileSync(layout, "utf8");
  assert.match(source, /chrome="panel"/, "the panel root asks RootDocument for the panel document, not the site document");
  assert.match(source, /globals\.css/, "the panel root carries the app's stylesheet");
});

test("RootDocument draws the public shell only in the site branch", () => {
  const source = readFileSync(join(ROOT, "src/components/layout/root-document.tsx"), "utf8");
  assert.match(source, /chrome\?:\s*"site"\s*\|\s*"panel"/, "RootDocument takes the chrome it is asked for");
  assert.match(source, /const panel = chrome === "panel"/, "and derives the branch from it");
  assert.match(source, /panel \? children : \(/, "the panel gets its children and nothing else");
  // SiteShell may only appear inside the else-branch fragment, which starts after that ternary.
  const shellIndex = source.indexOf("<SiteShell");
  const branchIndex = source.indexOf("panel ? children : (");
  assert.ok(shellIndex > branchIndex, "SiteShell is inside the site branch, never above it");
});

test("no admin page reaches for a public-shell component", () => {
  // Imports and rendered tags, not prose: the panel's own root layout explains SiteShell in a
  // comment, and a comment that names the thing it is avoiding is the opposite of a violation.
  const offenders = [];
  for (const path of files(PANEL_ROOT)) {
    const source = readFileSync(path, "utf8");
    for (const name of PUBLIC_ONLY) {
      const imported = new RegExp(`import\\s+[^;]*\\b${name}\\b[^;]*from`).test(source);
      const rendered = new RegExp(`<${name}[\\s/>]`).test(source);
      if (imported || rendered) offenders.push(`${relative(ROOT, path)}: ${name}`);
    }
  }
  assert.deepEqual(offenders, [], `these admin files reach for the public shell:\n  ${offenders.join("\n  ")}`);
});

test("no admin route lives inside the public group", () => {
  const strayAdmin = join(PUBLIC_GROUP, "admin");
  assert.equal(
    existsSync(strayAdmin),
    false,
    "src/app/(ar)/admin exists again: every page under it would wear the public navbar, the install prompt and a sign-in button above the admin bar",
  );
});

test("the panel stays out of search results", () => {
  const layout = readFileSync(join(PANEL_ROOT, "admin/layout.tsx"), "utf8");
  assert.match(layout, /robots:\s*\{\s*index:\s*false/, "the admin layout keeps robots noindex");
});
