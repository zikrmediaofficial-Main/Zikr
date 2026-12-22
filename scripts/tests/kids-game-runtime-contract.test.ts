import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";

const queue = stripComments(readFileSync("src/lib/games/offline-queue.ts", "utf8"));
const validationRoute = stripComments(readFileSync("src/app/api/kids/games/validate/route.ts", "utf8"));
assert.ok(validationRoute.includes("Object.values(GAME_REGISTRY)"), "the validation endpoint must inspect the live runtime registry");
assert.ok(validationRoute.includes("Object.values(GAME_REGISTRY)"), "the validation endpoint must inspect the live runtime registry");
assert.ok(validationRoute.includes("total: games.length"), "the endpoint must report the actual runtime inventory");
assert.ok(validationRoute.includes("Object.values(checks).every(Boolean)"), "overall readiness must derive from all runtime checks");
assert.ok(validationRoute.includes("status: ok ? 'success' : 'warning'"), "the API status must not be hard-coded to success");
assert.ok(validationRoute.includes("status: ok ? 200 : 503"), "failed validation must not return HTTP 200");
assert.ok(!validationRoute.includes("games-index"), "the endpoint must not use the removed legacy catalog");
assert.ok(!validationRoute.includes("g.maxEnemies"), "runtime scoring checks must only use fields defined by the GameDefinition contract");
const registry = stripComments(readFileSync("src/lib/games/registry.ts", "utf8"));
const stage = stripComments(readFileSync("src/features/kids/components/games/world-game-stage.tsx", "utf8"));
const shell = stripComments(readFileSync("src/features/kids/components/games/game-shell.tsx", "utf8"));
const scoreRoute = stripComments(readFileSync("src/app/api/kids/games/score/route.ts", "utf8"));

assert.ok(!queue.includes("@ts-nocheck"), "offline queue must remain type checked");
assert.ok(!queue.includes("MAX_ATTEMPTS) continue"), "exhausted retries must not remain silently pending");
assert.ok(queue.includes('status: failed ? "failed" : "pending"'), "retry exhaustion must enter a visible failed state");
assert.ok(queue.includes("getFailedGameResultCount"), "failed results must be queryable");
assert.ok(queue.includes("retryFailedGameResults"), "failed results must support explicit recovery");
assert.ok(queue.includes("retryQueuedGameResults"), "pending results must support an explicit sync retry");
assert.ok(queue.includes("if (syncInFlight) return syncInFlight"), "simultaneous sync triggers must share one in-flight request");
assert.ok(queue.includes("response.status === 401"), "unauthenticated sync must wait for a session instead of consuming retries");
assert.ok(queue.includes("response.status === 429"), "rate-limited sync must be rescheduled instead of dead-lettered");
assert.ok(scoreRoute.includes('"Retry-After": "60"'), "score API must provide a retry delay for rate-limited submissions");
assert.ok(queue.includes("AUTH_RETRY_MS"), "authentication failures must use a longer retry delay");
assert.ok(queue.includes("if (all.length >= MAX_QUEUE_SIZE) return null"), "a full queue must reject new results instead of evicting older results");
assert.ok(!queue.includes(".slice(0, all.length - MAX_QUEUE_SIZE)"), "queue capacity must never silently delete earlier results");
assert.ok(registry.includes('status?: "pending" | "failed"'), "persisted queue status must be typed");
assert.ok(!stage.includes("noopController"), "stage must not advertise a no-op controller");
assert.ok(!stage.includes("StageController"), "stage must not expose an inert controller contract");
assert.ok(stage.includes("onReady: (ready: boolean) => void"), "stage readiness must be explicit");
assert.ok(shell.includes("setPaused(value => !value)"), "pause must update the state consumed by game runtimes");
assert.ok(shell.includes("getFailedGameResultCount"), "the game shell must expose failed queue state");
assert.ok(shell.includes("retryQueuedGameResults"), "the game shell must expose manual pending-result sync");
assert.ok(shell.includes('document.addEventListener("visibilitychange"'), "returning to the game tab must retry eligible queued results");
assert.ok(shell.includes("sync();"), "queued results must be checked when the game shell mounts");
assert.ok(shell.includes("retryFailedGameResults"), "the game shell must let users retry failed results");
assert.ok(!shell.includes("controller"), "the game shell must not retain stale controller references");
// The two states now carry two catalogue keys with different copy; the guarantee is
// that they stay distinct, so assert both keys are used and their copy differs.
const messagesSource = stripComments(readFileSync("src/lib/i18n/messages.ts", "utf8"));
assert.ok(
  shell.includes("game-shell.could-not-store-this-result-offline-reconn") &&
    shell.includes("game-shell.could-not-store-this-result-offline-sign-i"),
  "storage-unavailable and full-queue states must not be mislabeled as the same cause"
);
assert.ok(
  messagesSource.includes("Reconnect before continuing") &&
    messagesSource.includes("Sign in and sync before continuing"),
  "the two failure states must keep distinct copy in the catalogue"
);

console.log("Kids runtime contract passed: offline dead-letter recovery and state-driven pause controls.");
