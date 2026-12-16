/**
 * Two doors to the same table, one guard - or the same defect twice.
 *
 * On 2026-12-16 the adhkar branch of the seeder refused an editorial brief before a row existed,
 * and the studio's create route did not: it accepted a curated entry whose stored text is "" and
 * wrote a request whose card text was empty or a paragraph about the video. The operator was told
 * the request had been created; the worker then refused it at render time, three attempts later.
 *
 * So this test holds two things. First, that every curated adhkar entry resolves to a dhikr, which
 * is the property both doors depend on. Second, that both doors call the same resolution and the
 * same guard, asserted from source text because importing either route pulls in the Next server.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { listCuratedVideoSources } from "../../src/features/videos/data/curated-content";
import { ADHKAR_EDITORIAL_BRIEFS } from "../../src/features/videos/data/adhkar-editorial-briefs";
import { editorialAdhkarTopicIdFor } from "../../src/features/videos/services/adhkar-source-eligibility";
import { findAdhkarCardTextProblem } from "../../src/features/videos/services/adhkar-card-text";
import { resolveComparableSourceText } from "../../src/features/videos/services/video-source-text-gate";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

// 1. Every curated adhkar entry is a dhikr once resolved, and none of them is an editorial topic.
const curated = listCuratedVideoSources("adhkar");
assert.ok(curated.length > 0, "the curated adhkar list must not be empty");
for (const entry of curated) {
  const id = String((entry as { id?: unknown }).id ?? "(no id)");
  const text = resolveComparableSourceText(entry as { text?: string | null; corpus?: unknown });
  assert.ok(
    text.trim().length > 0,
    id + " resolves to empty text; a card drawn from it would carry nothing, and the worker refuses that",
  );
  assert.equal(
    editorialAdhkarTopicIdFor(entry as { id?: unknown; text?: unknown }, ADHKAR_EDITORIAL_BRIEFS),
    null,
    id + " is an editorial topic rather than a dhikr, so no card can be drawn from it",
  );
  assert.equal(
    findAdhkarCardTextProblem(text),
    null,
    id + " resolves to text the adhkar card guard refuses: " + String(findAdhkarCardTextProblem(text)?.code),
  );
}

// 2. The studio's create route uses the same resolution and the same guard as the seeder.
const createRoute = readFileSync(path.join(root, "src/app/api/admin/videos/create/route.ts"), "utf8");
assert.match(
  createRoute,
  /import \{ assertAdhkarCardText \} from "@\/features\/videos\/services\/adhkar-card-text"/,
  "the create route must use the adhkar card guard, not a second copy of the rule",
);
assert.match(
  createRoute,
  /import \{ resolveComparableSourceText \} from "@\/features\/videos\/services\/video-source-text-gate"/,
  "the create route must resolve a corpus-backed adhkar entry to the dhikr itself",
);
assert.match(
  createRoute,
  /assertNotEditorialAdhkarSource\(\s*\{ id: source\.id, text: source\.text \},\s*ADHKAR_EDITORIAL_BRIEFS/,
  "the create route must refuse an editorial adhkar topic by the same function the seeder uses",
);
const adhkarGuardAt = createRoute.indexOf('if (category === "adhkar") {');
assert.ok(adhkarGuardAt > 0, "the create route must carry an adhkar branch");
const firstWriteAt = createRoute.indexOf("await createVideoGenerationRequest({");
assert.ok(firstWriteAt > adhkarGuardAt, "the adhkar guard must run before the request is written");
assert.match(
  createRoute.slice(adhkarGuardAt, adhkarGuardAt + 1600),
  /status: 422/,
  "a refused adhkar source must be a visible refusal, not a silently created request",
);

// 3. The picker shows the text the card will draw, and does not offer what the create route refuses.
const sourcesRoute = readFileSync(
  path.join(root, "src/app/api/admin/video-generation/sources/route.ts"),
  "utf8",
);
assert.match(sourcesRoute, /dropEditorialAdhkarSources\(/, "the adhkar picker must drop editorial topics");
assert.match(
  sourcesRoute,
  /resolveComparableSourceText\(source\)/,
  "the adhkar picker must resolve a corpus-backed entry to the dhikr, so the list and the card agree",
);
assert.match(
  sourcesRoute,
  /\.filter\(\(source\) => String\(\(source as \{ text\?: unknown \}\)\.text \?\? ""\)\.trim\(\)\.length > 0\)/,
  "the adhkar picker must not offer a source with no text to draw",
);

console.log("adhkar-source-paths: ok — " + curated.length + " curated adhkar entries resolve to a dhikr, and both doors share the guard");
