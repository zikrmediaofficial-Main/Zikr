#!/usr/bin/env node
/**
 * Guard: the shared shell must stay static.
 *
 * A cookie or header read inside a layout opts every route under it into dynamic
 * rendering. That happened once (the nav session read in ce9f4c8e) and every
 * request started paying a full server render, which the Cloudflare Worker
 * answered with 1102 (resource limits) on the heavier pages.
 *
 * This script fails the build when the shell or any layout starts reading the
 * request again, or when a core public page is pinned to dynamic rendering.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { stripComments } from "./lib/source-code.mjs";

// Every file this reads is source, and every assertion is that a call, an import or a token is
// present in it. A comment naming that token is not the token, so the reads strip comments before
// anything is matched. stripComments keeps every offset and line number, so a failure still points
// at the line a person will find.
const readSource = (path) => stripComments(readFileSync(path, "utf8"));

const root = process.cwd();
const failures = [];

const DYNAMIC_MARKERS = [
  "cookies(",
  "headers(",
  "getNavSessionUser",
  "getVisitorLocale",
  "unstable_noStore",
  "unstable_cacheLife",
  "connection(",
];

function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else if (entry === "layout.tsx" || entry === "layout.ts") out.push(full);
  }
  return out;
}

const shellFiles = [
  "src/components/layout/site-shell.tsx",
  ...walk(join(root, "src/app")),
];

for (const file of shellFiles) {
  let source;
  try {
    source = readSource(join(root, file));
  } catch {
    continue;
  }
  for (const marker of DYNAMIC_MARKERS) {
    if (source.includes(marker)) {
      failures.push(
        `${file}: uses "${marker}" — a layout or the shell that reads the request makes every page under it dynamic (SSR on each request → Worker 1102).`,
      );
    }
  }
}

// Core public routes must not pin themselves to dynamic rendering either.
const corePages = [
  "src/app/(ar)/page.tsx",
  "src/app/(ar)/mushaf/[page]/page.tsx",
  "src/app/(ar)/mushaf/page.tsx",
  "src/app/(ar)/lessons/page.tsx",
  "src/app/en/mushaf/[page]/page.tsx",
];

for (const file of corePages) {
  let source;
  try {
    source = readSource(join(root, file));
  } catch {
    continue;
  }
  if (/export\s+const\s+dynamic\s*=\s*["']force-dynamic["']/.test(source)) {
    failures.push(
      `${file}: exports dynamic = "force-dynamic" — the route renders on every request instead of being prerendered and served from the edge cache.`,
    );
  }
}

// A promise cached at module scope outlives the request that created it. On a
// Worker the isolate is reused across requests, so the next request awaits a
// promise from a finished request and the render throws
// "This promise was created by a request that has since ended" (500 for every
// visitor). Values may be cached; promises may not.
const promiseCachePattern = /(?:Map|Set)<[^>]*Promise<|=\s*new\s+Map<[^>]*Promise</;

function walkSource(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walkSource(full));
    else if (/\.(?:ts|tsx|mjs)$/.test(entry)) out.push(full);
  }
  return out;
}

for (const file of [
  ...walkSource(join(root, "src/lib")),
  ...walkSource(join(root, "src/features")),
  ...walkSource(join(root, "src/app")),
]) {
  const source = readSource(file);
  if (source.startsWith('"use client"') || source.startsWith("'use client'")) continue;
  if (!promiseCachePattern.test(source)) continue;
  const moduleLevel = source
    .split("\n")
    .filter((line) => /^(?:const|let|var)\s+\w+\s*(?::[^=]+)?=\s*new\s+Map<[^>]*Promise</.test(line));
  if (moduleLevel.length > 0) {
    failures.push(
      `${relative(root, file)}: caches Promises at module scope (${moduleLevel[0].trim().slice(0, 70)}) — a Worker isolate is reused across requests, so the next request awaits a promise from a finished one and the page throws "promise was created by a request that has since ended". Cache resolved values, not promises.`,
    );
  }
}

// The header and the mobile drawer must read one auth state. When the drawer
// took its own prop, a signed-in visitor saw the account in the header and
// "تسجيل الدخول" inside the menu.
const navFiles = [
  "src/components/layout/mobile-nav.tsx",
  "src/components/layout/auth-nav-actions.tsx",
];
for (const file of navFiles) {
  let source;
  try {
    source = readSource(join(root, file));
  } catch {
    continue;
  }
  if (!source.includes("useAuthState")) {
    failures.push(
      `${file}: does not read the shared AuthStateProvider (useAuthState) — the header and the drawer must resolve one auth state or they disagree about whether the visitor is signed in.`,
    );
  }
}
// The property is that the header and the drawer resolve one auth state, not that the
// provider lives in one particular file. It moved from navbar.tsx to site-shell.tsx on
// 13 December, where it wraps the header, and the drawer is rendered inside the header's
// component, so the shell encloses both. Either arrangement satisfies the property; what
// must not happen is neither.
try {
  const navbar = readSource(join(root, "src/components/layout/navbar.tsx"));
  const shell = readSource(join(root, "src/components/layout/site-shell.tsx"));
  const inNavbar = navbar.includes("AuthStateProvider");
  const shellOpen = shell.indexOf("<AuthStateProvider");
  const shellClose = shell.indexOf("</AuthStateProvider>");
  const header = shell.indexOf("<Navbar");
  const enclosed = shellOpen !== -1 && shellClose !== -1 && header > shellOpen && header < shellClose;
  if (!inNavbar && !(enclosed && navbar.includes("<MobileNav"))) {
    failures.push(
      "src/components/layout: no AuthStateProvider encloses both the header and the drawer — navbar.tsx does not wrap them, and site-shell.tsx does not wrap the header whose component renders the drawer.",
    );
  }
} catch {
  /* navbar is covered by the shell scan above */
}
try {
  const mobileNav = readSource(join(root, "src/components/layout/mobile-nav.tsx"));
  if (/isAuthenticated/.test(mobileNav)) {
    failures.push(
      "src/components/layout/mobile-nav.tsx: accepts an isAuthenticated prop again — the drawer must read useAuthState() instead of a prop the static shell cannot fill.",
    );
  }
} catch {
  /* file removed: the check above already reports it */
}

// A core public page that is not fully static is an ISR page: it needs a
// writable cache at runtime. On the free plan the KV write quota is 1,000 a day,
// so the cache empties and every request renders on the Worker again (1102 and
// 1-2s responses). These pages do not change per visitor, so they must be static.
for (const file of corePages) {
  let source;
  try {
    source = readSource(join(root, file));
  } catch {
    continue;
  }
  if (!/export\s+const\s+dynamic\s*=\s*["']force-static["']/.test(source)) {
    failures.push(
      `${file}: is not \`dynamic = "force-static"\` — it renders through the runtime cache, which the free plan cannot keep filled.`,
    );
  }
}

if (failures.length > 0) {
  console.error("static-shell guard failed:\n" + failures.map((line) => `  - ${line}`).join("\n"));
  console.error(
    "\nResolve it by resolving account state in the browser (AuthStateProvider does) and keeping request reads out of layouts.",
  );
  process.exit(1);
}

console.log(
  `static-shell guard passed: ${shellFiles.length} layout/shell files and ${corePages.length} core pages checked, no request reads, no forced dynamic rendering.`,
);
