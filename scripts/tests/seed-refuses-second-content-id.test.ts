import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Rule: the factory's own insert must ask whether the film exists before it writes a second content id.
//
// The seeder is not the studio writer: it POSTs its own row, so the duplicate-film guard #1425 put on
// createVideoGenerationRequest never ran for the rows the automation makes - and those are the rows
// that duplicated. This test reads the insert site and fails if the check is removed, moved after the
// write, or left able to write on the collision path.
const WORKER = readFileSync("scripts/jobs/template-video-automation.ts", "utf8");

// 1. THE GUARD IS IMPORTED. A guard nobody imports is a guard-shaped hole.
assert.match(
  WORKER,
  /from "\.\.\/\.\.\/src\/features\/videos\/services\/film-seed-guard"/,
  "the seeder must import the film-seed guard",
);

// 2. THE READ COMES BEFORE THE INSERT, on the same hash the insert writes.
const seedInsert = WORKER.indexOf('film_hash: seedFilmHash,');
assert.ok(seedInsert > 0, "the daily seed insert must write the hash it checked, not recompute it");
const collisionCheck = WORKER.indexOf("filmSeedCollision(await requestsHoldingFilm(seedFilmHash, ");
assert.ok(collisionCheck > 0, "the daily seed must ask which requests already hold this film");
assert.ok(collisionCheck < seedInsert, "the question must be asked before the row is written");

// 3. THE COLLISION PATH CANNOT WRITE. Between the refusal and the next step there is no POST.
const collisionBranchStart = WORKER.indexOf("if (filmCollision) {");
assert.ok(collisionBranchStart > 0, "the collision must have a branch of its own");
const collisionBranchEnd = WORKER.indexOf("if (engineConfig().dryRun) {", collisionBranchStart);
assert.ok(collisionBranchEnd > collisionBranchStart, "the collision branch must end before the dry-run step");
const collisionBranch = WORKER.slice(collisionBranchStart, collisionBranchEnd);
assert.doesNotMatch(collisionBranch, /method:\s*"POST"/, "a collided film must not be inserted");
assert.match(collisionBranch, /recordSkip\(/, "a refused slot is recorded, not silently dropped");
assert.match(collisionBranch, /continue;/, "a collided film ends the slot");

// 4. THE ADHKAR BRANCH WALKS THE ROTATION instead of taking its head blindly, so refusing a film
//    that already exists does not cost the slot: the next dhikr without a film fills it.
//
//    The rotation is indexed by the slot's programme position, which used to be the batch index and is
//    now slotPosition: equal to it in a batch run, and the dispatched slot's own position in a dispatched
//    run, where the batch index is always 0 and every dispatched film came out as the first position's
//    type. The walk itself is pickAdhkarCandidate, shared with the supply probe that decides whether the
//    slot can be filled by adhkar at all, so the two cannot answer differently.
assert.match(WORKER, /adhkarSlotCandidates\(pool as never, day, slotPosition, adhkarType\)/, "the adhkar branch must walk the rotation");
// The call gained an options argument when the walk learned to prefer the dhikr that has rested
// longest, so the assertion matches the call and its arguments rather than the exact closing paren:
// what it is protecting is that the walk IS the shared picker, not that the picker takes three
// arguments forever.
assert.match(WORKER, /pickAdhkarCandidate\(pool, filmedAdhkar, adhkarCandidates\b/, "the walk must be the shared picker, not a second copy");
// The set now comes with the date each film was made, because the walk prefers the dhikr that has
// rested longest. Either reader is fine; what the assertion protects is that the walk is told what
// already has a film, not which function supplies it.
assert.match(WORKER, /filmedFilm(?:Hashes|Dates)\("adhkar", signal\)/, "the walk must know which dhikr already have films");
assert.doesNotMatch(
  WORKER,
  /pool\[pickAdhkarSlotIndex\(/,
  "the head of the rotation alone is the defect: it hands back a dhikr that already has a film",
);
const walkStart = WORKER.indexOf("const adhkarCandidates = adhkarSlotCandidates(");
assert.ok(walkStart > 0);
// The window is measured in characters, so it has to grow when the walk does: it now also decides
// how many times the chosen dhikr is said (adhkar-repetition.ts), which added about 400 characters
// between the candidate list and the refusal branch. The assertion below is unchanged.
const walkBlock = WORKER.slice(walkStart, walkStart + 2400);
assert.match(walkBlock, /if \(!row\) \{/, "an exhausted pool leaves the slot empty rather than repeating a film");
assert.match(walkBlock, /recordSkip\(/, "an exhausted pool is recorded with a reason");

// 5. THE HASH THE WALK USES IS THE ONE THE INSERT USES. Both go through filmHashFor, which reads the
//    film through resolveFilmIdentity - the same reader the studio guard uses.
assert.match(WORKER, /function adhkarCandidateFilmHash\(row: \{ id\?: unknown; text\?: unknown \}\): string \{/, "the walk must read a candidate's film the way the insert will");
assert.match(WORKER, /return filmHashFor\(\{/, "the walk's hash must come from filmHashFor, not from a second reader");

console.log("seed-refuses-second-content-id: ok");
