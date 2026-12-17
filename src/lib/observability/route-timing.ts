/**
 * Per-step timings for an authenticated admin route, small enough that the
 * instrument cannot become the cost it is measuring.
 *
 * Why it exists. On 2026-12-17 the admin API was killed by Cloudflare error 1102
 * (worker CPU) on roughly three calls in four while the admin *pages* survived
 * four in five - and a 132-byte JSON died as often as a 600 KB one, so payload
 * size is not the cost. What separates them is the authenticated request path,
 * and nothing measured which step inside it is expensive. This records the steps
 * and reports them on the response as a standard Server-Timing header, so the
 * next measurement needs no log access and no deploy of its own.
 *
 * Deliberate limits: a handful of performance.now() calls per request, one short
 * header, no JSON of the payload, no allocation proportional to the response.
 */
export type RouteTiming = {
  startedAt: number;
  marks: Array<{ name: string; ms: number }>;
};

export function startRouteTiming(): RouteTiming {
  return { startedAt: performance.now(), marks: [] };
}

export function markTiming(timing: RouteTiming | undefined, name: string): void {
  if (!timing) return;
  timing.marks.push({ name, ms: Math.round((performance.now() - timing.startedAt) * 10) / 10 });
}

/** Run one step and record the elapsed time since the route started. */
export async function timeStep<T>(
  timing: RouteTiming | undefined,
  name: string,
  run: () => Promise<T>,
): Promise<T> {
  try {
    return await run();
  } finally {
    markTiming(timing, name);
  }
}

/** `getUser;dur=12.3, profile;dur=8.1` - the standard Server-Timing syntax. */
export function serverTimingHeader(timing: RouteTiming | undefined): string | null {
  if (!timing || timing.marks.length === 0) return null;
  const steps = timing.marks.map((mark) => `${mark.name};dur=${mark.ms}`).join(", ");
  const total = Math.round((performance.now() - timing.startedAt) * 10) / 10;
  return `${steps}, total;dur=${total}`;
}

/** Attach the timings to the response the route already built. */
export function withServerTiming<T extends { headers: Headers }>(response: T, timing: RouteTiming | undefined): T {
  const header = serverTimingHeader(timing);
  if (header) {
    try {
      response.headers.set("Server-Timing", header);
    } catch {
      // A locked or immutable response must never fail the request it measured.
    }
  }
  return response;
}

/**
 * What a request spent, stamped on the response, in standard Server-Timing syntax.
 *
 * Lives here rather than in the middleware so it can be tested without Next's server runtime, and
 * takes anything with mutable headers so both a NextResponse and a bare Response can carry it.
 * Header writes cannot fail a request: a response that refuses them is left as it was.
 */
export function stampTiming(
  response: { headers: Headers },
  startedAt: number,
  marks: ReadonlyArray<readonly [string, number]>,
  carriesSession: boolean,
  totalName = "mw",
): { headers: Headers } {
  try {
    const ms = (value: number) => Math.max(0, value).toFixed(1);
    const parts = marks.map(([name, duration]) => `${name};dur=${ms(duration)}`);
    parts.push(`${totalName};dur=${ms(performance.now() - startedAt)}`);
    if (!carriesSession) parts.push("nosession;dur=0");
    response.headers.set("Server-Timing", parts.join(", "));
  } catch {
    // A missing header is not a reason to fail a request.
  }
  return response;
}
