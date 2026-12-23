/**
 * The Egyptian-voice failure message, held to the rule main set on 2026-12-20.
 *
 * On 2026-12-20 three films failed at the voice step inside 24 seconds and the message said "the
 * requested Egyptian Arabic neural voice is unavailable" - a symptom dressed as a verdict, when the
 * same voice on the same runner synthesized at attempt 1 four minutes later. So the window is wider
 * and the sentence states the unblock. This test reads the script because the failure it describes
 * only happens against a live endpoint; the message and the window are what can be held here.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync("scripts/generate-arabic-voice.py", "utf8");

// The window: six attempts, ten seconds and climbing, rather than four attempts inside 24 seconds.
assert.match(
  source,
  /ARABIC_TTS_EDGE_ATTEMPTS", "6"/,
  "the default attempt count outlasts one rejected connection rather than counting to four",
);
assert.match(
  source,
  /ARABIC_TTS_EDGE_BACKOFF_SECONDS", "10"/,
  "and the backoff is configurable, because the endpoint's behaviour is not ours to fix",
);
assert.match(source, /backoff_seconds \* attempt/, "the delay grows with each attempt");

// The sentence: attempts, elapsed window, the diagnosis, and the unblock.
const message = source.slice(source.indexOf("The requested Egyptian Arabic neural voice ({voice})"));
assert.ok(message.length > 0, "the refusal is still there and still names the voice");
assert.match(message, /attempt\(s\) in \{elapsed\}s/, "the message names the attempts and the elapsed window");
assert.match(message, /usually transient and the next run succeeds/, "and says what the failure usually means");
assert.match(message, /Unblock:/, "and states the unblock, not only the symptom");
assert.match(message, /generic Arabic fallback stays disabled/, "without inviting the dialect fallback the channel forbids");

console.log("tts-failure-states-the-unblock: the window outlasts a rejection and the message names the unblock");
