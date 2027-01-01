/**
 * A throttled photo or story is not a broken post.
 *
 * The owner asked for 24 image posts in one go (2027-01-01), and a Page that publishes 24 photos in
 * a row can be told to slow down. Meta answers that with a rate-limit error rather than a refusal:
 * code 4 ("Application request limit reached"), 17 ("User request limit reached"), 32 ("Page request
 * limit reached"), 613 ("Calls to this api have exceeded the rate limit") or HTTP 429. None of those
 * say anything about the picture.
 *
 * The rule this file exists for: a throttled call is recorded as throttled, with Meta's own words,
 * and the row stays queued to be finished later. It is never counted as published (it was not) and
 * never spent as a failure (nothing was wrong with it). The cooldown is shared, so the rest of the
 * batch waits with it instead of hammering a wall that is already up.
 */
export const FACEBOOK_POST_THROTTLE_COOLDOWN_MS = 15 * 60 * 1000;

const THROTTLE_CODES = new Set([4, 17, 32, 613]);
const THROTTLE_PHRASES = [
  "request limit reached",
  "rate limit",
  "too many calls",
  "exceeded the rate limit",
  "temporarily blocked",
  "user request limit",
];

export type FacebookThrottleVerdict = { throttled: boolean; reason: string };

/**
 * Whether a Graph response is a throttle. Takes the status and the parsed-or-raw body, because Meta
 * puts the code in the JSON body for some edges and only in the status for others.
 */
export function isFacebookThrottleResponse(status: number, body: unknown): FacebookThrottleVerdict {
  const raw = typeof body === "string" ? body : JSON.stringify(body ?? {});
  const lower = raw.toLowerCase();
  const code = typeof body === "object" && body !== null
    ? Number((body as { error?: { code?: unknown } }).error?.code)
    : Number.NaN;
  const phrase = THROTTLE_PHRASES.find((candidate) => lower.includes(candidate)) ?? null;
  const throttled = status === 429 || THROTTLE_CODES.has(code) || Boolean(phrase);
  return {
    throttled,
    reason: throttled
      ? "HTTP " + status + (Number.isFinite(code) ? " code " + code : "") + (phrase ? ": " + phrase : "") + " - " + raw.slice(0, 200)
      : raw.slice(0, 200),
  };
}

/** The error a throttled call throws, carrying the time the batch may try again. */
export function facebookPostThrottledError(reason: string, until: string): Error {
  return new Error(
    "Facebook is throttling this Page, so the post was not published: " + reason +
      " [facebook_post_throttled=" + until + "]",
  );
}

export function extractFacebookPostNextAllowedAt(value: unknown): string | null {
  const message = value instanceof Error ? value.message : String(value ?? "");
  const match = /facebook_post_throttled=([^\s,;\]]+)/i.exec(message);
  if (!match) return null;
  const timestamp = Date.parse(match[1]);
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null;
}

export function isFacebookPostThrottledError(value: unknown): boolean {
  return Boolean(extractFacebookPostNextAllowedAt(value));
}

export function resolveFacebookPostNextAllowedAt(value: unknown, nowMs: number = Date.now()): string | null {
  return extractFacebookPostNextAllowedAt(value) ?? new Date(nowMs + FACEBOOK_POST_THROTTLE_COOLDOWN_MS).toISOString();
}
