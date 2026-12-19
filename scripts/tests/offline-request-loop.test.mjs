/**
 * The request loop that took the site down tonight, pinned so it cannot come back.
 *
 * One Android reader generated 12,769 requests in two hours. The cause was ours, in four
 * places, and each of them looks reasonable on its own: a sixty-second update check, an
 * offline pack whose completion condition could never be met, a service worker that activated
 * immediately and reloaded the page, and three reminder hooks that each fetched the same
 * document on mount. Every assertion below is a floor, not a preference.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const register = readFileSync("src/components/layout/service-worker-register.tsx", "utf8");
const sw = readFileSync("public/sw.js", "utf8");
const offlinePack = readFileSync("src/lib/offline-pack.ts", "utf8");
const salawat = readFileSync("src/features/reminders/hooks/use-salawat-reminder.ts", "utf8");
const dhikr = readFileSync("src/features/reminders/hooks/use-dhikr-reminder.ts", "utf8");

// 1. The update check is hourly, and a lower interval fails here rather than in production.
const intervalMatch = register.match(/UPDATE_CHECK_INTERVAL_MS\s*=\s*([^;]+);/);
assert.ok(intervalMatch, "the update interval must stay a named constant so it can be pinned");
const intervalMs = intervalMatch[1].includes("*")
  ? intervalMatch[1].split("*").map((part) => Number(part.trim())).reduce((a, b) => a * b, 1)
  : Number(intervalMatch[1]);
assert.equal(Number.isFinite(intervalMs), true, "the update interval must be a number");
assert.ok(
  intervalMs >= 60 * 60 * 1000,
  `the update check must not run more often than hourly (found ${intervalMs} ms)`,
);
assert.doesNotMatch(
  register,
  /setInterval\([^)]*,\s*(?:[1-9]\d{0,4}|[1-5]\d{5})\s*\)/,
  "no interval shorter than a minute may be scheduled for the service worker",
);

// 2. The page asks for a new deploy on the moments a reader actually returns.
assert.match(register, /visibilitychange/, "a returning tab must re-check");
assert.match(register, /addEventListener\('online'/, "coming back online must re-check");
assert.match(register, /addEventListener\('resume'/, "app resume must re-check");

// 3. No forced activation, and no reload the reader did not ask for.
const installBlock = sw.slice(sw.indexOf('addEventListener("install"'), sw.indexOf('addEventListener("activate"'));
assert.ok(installBlock.length > 0, "the install handler must exist");
// skipWaiting is required now, and this assertion used to forbid it. A device stuck in the loop
// kept the old worker in control until a cold start, so the fix for the loop could not reach the
// device it was written for. Activating on install does not reload anything by itself: the reload
// the old assertion warned about comes from a controllerchange handler that navigates, and the
// two assertions below still forbid that, plus section 8 pins the boundary a failed chunk reaches.
assert.match(
  installBlock,
  /skipWaiting\(\)/,
  "install must skipWaiting: a stuck device has to receive the fix on the next deploy, not the next cold start",
);
assert.doesNotMatch(
  register,
  /type:\s*['"]SKIP_WAITING['"]/,
  "the page must not post SKIP_WAITING; the new worker takes control on the next cold start",
);
assert.doesNotMatch(
  register,
  /window\.location\.reload\(\)/,
  "a deploy must never reload the page from the controllerchange handler",
);

// 4. The pack backs off instead of retrying every minute forever.
assert.match(register, /HYDRATION_BACKOFF_MINUTES\s*=\s*\[\s*1\s*,\s*5\s*,\s*15\s*,\s*60\s*\]/, "the pack must back off 1, 5, 15, 60 minutes");
assert.match(register, /hydrationExhausted/, "after the last backoff the pack must wait for the foreground");

// 5. The public pack inventory holds no authenticated page, so its completion is reachable.
const essentialRoutes = offlinePack.slice(
  offlinePack.indexOf("const ESSENTIAL_ROUTES"),
  offlinePack.indexOf("];", offlinePack.indexOf("const ESSENTIAL_ROUTES")),
);
for (const privatePath of ['"/settings"', '"/profile"', '"/dashboard"', '"/admin"']) {
  assert.equal(
    essentialRoutes.includes(privatePath),
    false,
    `${privatePath} is authenticated and must not be in the public offline pack inventory`,
  );
}

// 6. One read of the reminder document per app start, not one per hook.
for (const [name, source] of [["salawat", salawat], ["dhikr", dhikr]]) {
  assert.doesNotMatch(
    source,
    /fetch\(\s*['"]\/api\/reminders\/background['"]\s*,\s*\{\s*cache:/,
    `the ${name} hook must read the reminder document through the shared module, not fetch it itself`,
  );
  assert.match(
    source,
    /fetchBackgroundReminderSettings/,
    `the ${name} hook must use the shared reminder document read`,
  );
}

// 7. Navigations are network-first. Removing skipWaiting leaves an old worker in control until
// the next cold start, so a navigation served from cache could hand the reader HTML that
// references a chunk the deploy has already replaced: a broken page, not a stale one. The
// handler must try the network first and use the cache only when the network fails, so a reader
// who is online always gets HTML matching the deployed chunks. Hashed static assets may stay
// cache-first, because their content never changes under a name.
const htmlBranchStart = sw.indexOf('if (request.headers.get("accept")?.includes("text/html"))');
assert.ok(htmlBranchStart > 0, "the HTML branch of the fetch handler must exist");
const htmlBranchEnd = sw.indexOf("return;", htmlBranchStart);
assert.ok(htmlBranchEnd > htmlBranchStart, "the navigation branch must end with a return");
const htmlBranch = sw.slice(htmlBranchStart, htmlBranchEnd);
assert.match(htmlBranch, /fetch\(request\)\.catch\(/, "navigations must try the network first");
assert.doesNotMatch(
  htmlBranch,
  /caches\.match\(request\)\.then\(cached => \{\s*if \(cached\) return cached;\s*return fetch/,
  "navigations must not be cache-first: an old worker would serve HTML for chunks the deploy replaced",
);
assert.ok(
  htmlBranch.indexOf("fetch(request)") < htmlBranch.indexOf("caches.match(request)"),
  "the network call must come before the cache lookup in the navigation branch",
);
assert.match(
  sw,
  /url\.searchParams\.has\("_rsc"\)/,
  "RSC payloads belong to one deploy and must go to the network, never the cache",
);

// 8. A chunk that no longer exists reaches a boundary that waits for a person, not one that
// retries itself. skipWaiting carries one real risk today: a tab can run the previous build's
// JavaScript under a new worker and ask for a chunk the deploy has replaced. That must end at an
// error screen with a button, because a boundary that reloads on its own turns a single 404 into
// the reload storm this file exists to prevent.
const boundaries = [
  ["the admin route error boundary", readFileSync("src/app/(admin)/admin/error.tsx", "utf8")],
  ["the global error boundary", readFileSync("src/app/global-error.tsx", "utf8")],
];
for (const [name, source] of boundaries) {
  // Precise rather than blanket: at most one reload site, inside a control the person presses, and
  // guarded by the one-per-session claim. A reload from the boundary's own render, from an effect, or a
  // second time in the same session is the loop this file exists to prevent, and the claim is what makes
  // "one retry per session" true rather than hoped for.
  const reloadSites = source.match(/location\.reload\s*\(/g) ?? [];
  assert.ok(reloadSites.length <= 1, `${name} must not reload from more than one place`);
  if (reloadSites.length === 1) {
    // The reload lives in a named retry handler now, and the only way to reach it is the button. Both
    // halves are asserted: the handler owns the reload, and no effect does.
    const handler = source.match(/const retry = \(\) => \{[\s\S]*?\n  \};/);
    assert.ok(handler, `${name} must name its retry handler`);
    assert.match(handler[0], /location\.reload/, `${name}: the retry handler must own the reload`);
    assert.match(source, /onClick=\{retry\}/, `${name} must only reach that reload through a control the person presses`);
    assert.doesNotMatch(source, /useEffect\([\s\S]*?location\.reload[\s\S]*?\}\)/, `${name} must not reload from an effect`);
    assert.match(source, /chunkFailed && claimChunkReload\(chunkIdentity\(error\)\)/, `${name} must claim one reload per failed chunk`);
  }
  assert.doesNotMatch(source, /location\.href\s*=/, `${name} must not navigate on its own`);
  assert.doesNotMatch(source, /location\.assign\s*\(/, `${name} must not navigate on its own`);
  assert.doesNotMatch(
    source,
    /setTimeout\s*\(/,
    `${name} must not schedule its own retry: a chunk 404 on a timer is a reload loop`,
  );
  assert.match(
    source,
    /reset/,
    `${name} must offer a manual reset, so a person chooses when to retry a failed chunk`,
  );
}

console.log("offline loop: hourly update check, skipWaiting with no forced reload, network-first navigations, backoff, one reminder read per app start, chunk failures wait for a person");
