import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";

const source = stripComments(readFileSync("src/features/kids/components/games/games-index.tsx", "utf8"));

// The saved-progress fetch must expose three states instead of failing silently.
assert.match(source, /useState<"loading" \| "ready" \| "unavailable">\("loading"\)/);
assert.match(source, /setProgressState\("ready"\)/);
assert.match(source, /setProgressState\("unavailable"\)/);
assert.match(source, /if \(!response\.ok\) throw new Error\("progress-unavailable"\)/);

// No silent swallow left on the progress request.
assert.doesNotMatch(source, /\.catch\(\(\) => undefined\)/);

// Both locales explain what happened, in Arabic and English.
assert.match(source, /تعذر تحميل نتائجك المحفوظة الآن/);
assert.match(source, /Your saved results could not be loaded right now/);
assert.match(source, /جارٍ تحميل نتائجك المحفوظة/);

// The state is announced, not just painted.
assert.match(source, /role="status"/);

console.log("kids-games-progress-states: ok");
