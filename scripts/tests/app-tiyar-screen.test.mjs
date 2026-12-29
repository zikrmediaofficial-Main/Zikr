#!/usr/bin/env node
/**
 * Tiyar in the app is a screen, not a link. This test holds the four things that make it
 * one — the screen is registered and reachable from the library rather than a sixth tab,
 * the pack carries the cards, the flag the Android build has always passed is read, and an
 * English reader is told which cards are Arabic — and then executes the two freshness
 * gates, because a gate nobody has watched fail is a comment.
 *
 * The two gates answer different questions and the release needs both:
 *   1. the pack watermark: the feed is not older than the snapshot it is packed with;
 *   2. the corpus check: the feed matches the corpus in the checkout being released.
 * A feed regenerated after a card correction, packed with an older snapshot, passes (1)
 * and fails (2). That is the case below, and it is the reason (2) exists.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const read = (path) => readFileSync(path, "utf8");

const app = read("mobile-shell/app.js");
const shell = read("mobile-shell/views-tiyar.js");
const library = read("mobile-shell/views-library.js");
const core = read("mobile-shell/core.js");
const pack = read("scripts/build-app-pack.mjs");
const css = read("mobile-shell/styles.css");
const androidWorkflow = read(".github/workflows/build-android-release.yml");

// 1. Registered, and reachable from the library screen.
assert.match(app, /import \{ tiyarScreen \} from "\.\/views-tiyar\.js"/, "app.js must import the tiyar screen");
assert.match(app, /\n {2}tiyar: tiyarScreen,/, "app.js must register the screen in SCREENS");
assert.match(library, /data-go="tiyar"/, "the library screen must be the way in");

// 2. Not a sixth tab. The five tabs are the app's own navigation decision, stated in
//    app.js's header comment; publishing Tiyar must not overwrite it.
const tabs = app.match(/const TABS = \[([^\]]+)\]/);
assert.ok(tabs, "app.js must still declare TABS");
const tabNames = tabs[1].split(",").map((value) => value.trim().replace(/^"|"$/g, "")).filter(Boolean);
assert.deepEqual(tabNames, ["today", "read", "listen", "library", "you"], "TABS must stay the five the app was designed around");
assert.ok(!tabNames.includes("tiyar"), "Tiyar must not become a tab");

// 3. The pack carries the cards, --require-fresh is read rather than merely passed, and the
//    release job asks the corpus question before it packs.
assert.match(pack, /process\.argv\.includes\("--require-fresh"\)/, "--require-fresh must be read by the script that the Android build passes it to");
assert.match(pack, /bytes\.tiyar = write\("tiyar\.json"/, "the pack must write tiyar.json");
assert.match(pack, /tiyar feed is stale/, "a stale feed must fail the pack build by name");
assert.match(shell, /await load\("tiyar\.json"\)/, "the screen must read the pack, not the network");
assert.match(androidWorkflow, /node --import tsx scripts\/build-tiyar-feed\.mjs --check/, "the release job must ask the corpus question before packing");
const checkStep = androidWorkflow.indexOf("node --import tsx scripts/build-tiyar-feed.mjs --check");
const packStep = androidWorkflow.indexOf("node scripts/build-app-pack.mjs --require-fresh");
assert.ok(checkStep > -1 && packStep > -1 && checkStep < packStep, "the corpus check must run before the pack is built");

// 4. The English surface says what it is: Arabic cards are marked, and the note exists in
//    both languages. The web page does the same with lang="ar".
assert.match(shell, /const isArabicOnly = \(item\) => !isAr\(\) && !item\.textEn;/, "the note must be decided by whether the card has English");
assert.match(shell, /lang="\$\{bodyLang\(item\)\}"/, "each card body must carry the language it is written in");
assert.equal((core.match(/tiyarArabicOnly:/g) || []).length, 2, "the Arabic-only note must exist in both languages");

// 5. The screen is a full-screen feed, not a list: snapping is what makes it one card at
//    a time, and a stylesheet that lost it would still look right in a diff.
assert.match(css, /scroll-snap-type: y mandatory/, "the feed must snap one card at a time");
assert.match(css, /\.tiyar-card \{[^}]*scroll-snap-align: start/, "each card must be a snap target");

// ---------------------------------------------------------------- the two gates, executed

const FEED = "src/features/tiyar/feed.generated.json";
const committed = JSON.parse(read(FEED));
const snapshotAt = JSON.parse(read("public/offline-content/v1/manifest.json")).generatedAt;
const work = mkdtempSync(join(tmpdir(), "tiyar-freshness-"));

const writeFeed = (name, mutate) => {
  const copy = JSON.parse(JSON.stringify(committed));
  mutate(copy);
  const path = join(work, name);
  writeFileSync(path, JSON.stringify(copy, null, 2) + "\n");
  return path;
};

// The feed builder imports src/features/seerah/data.ts, so it needs the same loader the
// package scripts give it (`node --import tsx scripts/build-tiyar-feed.mjs`). Run through bare
// node it throws ERR_UNKNOWN_FILE_EXTENSION before it can answer, and this test then reports its
// own assertion about naming the drifting card - a harness fault wearing a content fault's
// clothes. The option is explicit per call so the difference is visible where it matters.
const run = (script, args, feedPath, { tsx = false } = {}) =>
  spawnSync(process.execPath, [...(tsx ? ["--import", "tsx"] : []), script, ...args], {
    encoding: "utf8",
    env: { ...process.env, TIYAR_FEED_PATH: feedPath },
  });

// (1) The watermark: a feed built before the snapshot it is packed with fails the pack.
const older = writeFeed("older.json", (feed) => {
  feed.generatedAt = "2026-11-01T00:00:00.000Z";
});
const watermark = run("scripts/build-app-pack.mjs", ["--require-fresh"], older);
assert.notEqual(watermark.status, 0, "a feed older than the snapshot must fail the pack build");
assert.match(String(watermark.stderr), /tiyar feed is stale/, "the failure must name staleness");
assert.ok(String(watermark.stderr).includes(snapshotAt), "the failure must print the snapshot it compared against");

// (2) The case the watermark cannot see: the feed is NEWER than the snapshot, and its cards
//     no longer match the corpus. The pack passes it — which is exactly why the release job
//     runs the corpus check — and the corpus check must refuse it.
const drifted = writeFeed("drifted.json", (feed) => {
  feed.generatedAt = new Date(Date.parse(snapshotAt) + 86_400_000).toISOString();
  feed.items[0].text = `${feed.items[0].text} (edited after the last regeneration)`;
});
const driftedId = JSON.parse(read(drifted)).items[0].id;
const watermarkOnDrift = run("scripts/build-app-pack.mjs", ["--require-fresh"], drifted);
assert.equal(watermarkOnDrift.status, 0, "the watermark must pass a newer feed even when its cards drifted — that is the gap the corpus check closes");
const corpus = run("scripts/build-tiyar-feed.mjs", ["--check"], drifted, { tsx: true });
assert.notEqual(corpus.status, 0, "a feed that drifted from the corpus must fail the corpus check");
assert.match(String(corpus.stderr), new RegExp(driftedId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")), "the failure must name the card that drifted");

// Leave the pack as the committed feed makes it: the run above wrote the drifted cards.
const restored = spawnSync(process.execPath, ["scripts/build-app-pack.mjs"], { encoding: "utf8" });
assert.equal(restored.status, 0, "the pack must rebuild cleanly from the committed feed");

console.log("app tiyar screen and freshness contract passed.");
