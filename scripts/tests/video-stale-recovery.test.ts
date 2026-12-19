/**
 * A stale row with a film and no attempts is finished work, not a failed render.
 *
 * 99f2f603 («أنبياء الله — الحلقة ٢: نوح», a handmade clay episode) was written with the default
 * status pending while carrying a video_url, claimed at 05:23 on 2026-12-19, and left in processing
 * with generation_attempts 0 and last_attempt_at null. The recovery rule counted the reclaim as an
 * attempt, which sent it to retry_wait — and the next run would have re-rendered over a film that
 * already exists. The rule now has three outcomes and this holds all of them.
 */
import assert from "node:assert/strict";

import { decideStaleRecovery } from "../../src/features/videos/services/stale-request-recovery";

const film = "https://example.test/clay/nuh-episode-2.mp4";

assert.deepEqual(
  decideStaleRecovery({ attempts: 0, videoUrl: film, maxRetries: 3 }),
  {
    status: "completed",
    attempts: 0,
    countedAsAttempt: false,
    errorMessage: "استُعيد صف عالق لم يُحاول قط، وفيه فيلم جاهز: أُعيد إلى مكتمل بدل إعادة توليده.",
    errorDetails:
      "Stale processing row with a video_url and zero attempts: a finished film that was claimed, not a failed render. Recovered to completed instead of retried.",
  },
  "a claimed film with no attempts goes back to completed, and is not counted as an attempt",
);

const firstRetry = decideStaleRecovery({ attempts: 0, videoUrl: null, maxRetries: 3 });
assert.equal(firstRetry.status, "retry_wait", "a row that was attempted and has no film goes back to waiting");
assert.equal(firstRetry.attempts, 1, "and the recovery counts as the attempt it was");
assert.equal(firstRetry.countedAsAttempt, true);

const secondRetry = decideStaleRecovery({ attempts: 1, videoUrl: null, maxRetries: 3 });
assert.equal(secondRetry.status, "retry_wait", "one more attempt is still inside the ceiling");

const lastChance = decideStaleRecovery({ attempts: 2, videoUrl: null, maxRetries: 3 });
assert.equal(lastChance.status, "failed", "the third attempt is the ceiling and the row stops there");
assert.match(lastChance.errorMessage, /حد المحاولات/);

const noAttemptsNoFilm = decideStaleRecovery({ attempts: null, videoUrl: null, maxRetries: 3 });
assert.equal(noAttemptsNoFilm.status, "retry_wait", "null attempts is zero attempts, and without a film it is retried");

console.log("stale video recovery: completed for a claimed film, retry_wait and failed for real attempts");
