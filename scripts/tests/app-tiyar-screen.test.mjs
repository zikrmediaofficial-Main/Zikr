#!/usr/bin/env node
/**
 * Tiyar in the app is a screen, not a link. This test holds the four things that make it
 * one: the screen is registered and reachable from the library rather than a sixth tab,
 * the pack carries the cards, the flag the Android build has always passed is read, and
 * an English reader is told which cards are Arabic instead of being handed Arabic under
 * an English heading.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(path, "utf8");

const app = read("mobile-shell/app.js");
const shell = read("mobile-shell/views-tiyar.js");
const library = read("mobile-shell/views-library.js");
const core = read("mobile-shell/core.js");
const pack = read("scripts/build-app-pack.mjs");
const css = read("mobile-shell/styles.css");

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

// 3. The pack carries the cards, and --require-fresh is read rather than merely passed.
assert.match(pack, /process\.argv\.includes\("--require-fresh"\)/, "--require-fresh must be read by the script that the Android build passes it to");
assert.match(pack, /bytes\.tiyar = write\("tiyar\.json"/, "the pack must write tiyar.json");
assert.match(pack, /tiyar feed is stale/, "a stale feed must fail the pack build by name");
assert.match(shell, /await load\("tiyar\.json"\)/, "the screen must read the pack, not the network");

// 4. The English surface says what it is: Arabic cards are marked, and the note exists in
//    both languages. The web page does the same with lang="ar".
assert.match(shell, /const isArabicOnly = \(item\) => !isAr\(\) && !item\.textEn;/, "the note must be decided by whether the card has English");
assert.match(shell, /lang="\$\{bodyLang\(item\)\}"/, "each card body must carry the language it is written in");
assert.equal((core.match(/tiyarArabicOnly:/g) || []).length, 2, "the Arabic-only note must exist in both languages");

// 5. The screen is a full-screen feed, not a list: snapping is what makes it one card at
//    a time, and a stylesheet that lost it would still look right in a diff.
assert.match(css, /scroll-snap-type: y mandatory/, "the feed must snap one card at a time");
assert.match(css, /\.tiyar-card \{[^}]*scroll-snap-align: start/, "each card must be a snap target");

console.log("app tiyar screen contract passed.");
