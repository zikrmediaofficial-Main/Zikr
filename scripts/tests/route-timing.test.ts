import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";
import { resolve } from "node:path";

import { markTiming, serverTimingHeader, stampTiming, startRouteTiming, timeStep, withServerTiming } from "../../src/lib/observability/route-timing";

/**
 * The 1102 instrument. It exists so the next measurement of the authenticated
 * admin path needs no log access and no second deploy: the steps ride back on the
 * response as a standard Server-Timing header.
 *
 * The limits are part of the contract, so they are asserted: no timing object
 * means no work and no header, the header is valid Server-Timing syntax, and
 * attaching it can never fail the request it measured.
 */

// 1. No timing object: nothing is recorded and no header is produced.
{
  assert.equal(serverTimingHeader(undefined), null);
  markTiming(undefined, "getUser"); // must not throw
  const response = withServerTiming(new Response("x"), undefined);
  assert.equal(response.headers.get("Server-Timing"), null);
}

// 2. Steps are recorded in order and the header carries each one plus a total.
{
  const timing = startRouteTiming();
  await timeStep(timing, "createClient", async () => 1);
  await timeStep(timing, "getUser", async () => 2);
  markTiming(timing, "profile");
  const header = serverTimingHeader(timing);
  assert.ok(header, "a recorded route must produce a header");
  const names = header!.split(", ").map((part) => part.split(";")[0]);
  assert.deepEqual(names, ["createClient", "getUser", "profile", "total"]);
  for (const part of header!.split(", ")) {
    assert.match(part, /^[a-zA-Z]+;dur=\d+(\.\d+)?$/, `invalid Server-Timing segment: ${part}`);
  }
}

// 3. A step that throws still records its time, so a failing step is visible.
{
  const timing = startRouteTiming();
  await assert.rejects(timeStep(timing, "handler", async () => { throw new Error("boom"); }), /boom/);
  assert.ok(serverTimingHeader(timing)!.indexOf("handler;dur=") >= 0);
}

// 4. Attaching the header to a response works, and a response whose headers are
//    immutable does not turn a measured request into a failed one.
{
  const timing = startRouteTiming();
  markTiming(timing, "getUser");
  const response = withServerTiming(new Response("x"), timing);
  assert.ok(response.headers.get("Server-Timing")!.indexOf("getUser;dur=") >= 0);
  const locked = new Response("x");
  Object.defineProperty(locked, "headers", { get() { throw new Error("immutable"); } });
  assert.doesNotThrow(() => withServerTiming(locked as unknown as Response, timing));
}

// 5. Wiring: the auth chain records its steps, and the two measured routes pass
//    the timing in rather than measuring nothing.
{
  const admin = stripComments(readFileSync(resolve(process.cwd(), "src/features/admin/services/admin.ts"), "utf8"));
  for (const step of ["createClient", "getUser", "profile", "assignment"]) {
    assert.ok(admin.includes(`timeStep(timing, '${step}'`), `the auth chain must record ${step}`);
  }
  for (const route of ["src/app/api/admin/overview/route.ts", "src/app/api/admin/social/route.ts"]) {
    const source = stripComments(readFileSync(resolve(process.cwd(), route), "utf8"));
    assert.ok(source.includes("startRouteTiming()"), `${route} must start a timing`);
    assert.ok(source.includes("withServerTiming("), `${route} must return the timings on the response`);
    assert.ok(/requireAdminApi\("[^"]+", timing\)/.test(source), `${route} must hand the timing to the auth chain`);
  }
}

console.log("route timing: 5 groups of assertions passed");

// 6. The middleware stamps every response it returns, so a public page that dies
//    still tells us the middleware's share on the ones that survive - and a
//    request with no session says so instead of implying a session read it never did.
{
  const fake = () => ({ headers: new Headers() });
  const marks: Array<[string, number]> = [["client", 1.5], ["session", 9.25]];
  const timed = stampTiming(fake(), performance.now() - 12, marks, false);
  const header = timed.headers.get("Server-Timing")!;
  assert.ok(header, "the middleware must stamp a Server-Timing header");
  const names = header.split(", ").map((part: string) => part.split(";")[0]);
  assert.deepEqual(names, ["client", "session", "mw", "nosession"]);
  for (const part of header.split(", ")) {
    assert.match(part, /^[a-z]+;dur=\d+(\.\d+)?$/i, `invalid Server-Timing segment: ${part}`);
  }
  const withSession = stampTiming(fake(), performance.now() - 4, [["session", 2]] as Array<[string, number]>, true);
  assert.equal(withSession.headers.get("Server-Timing")!.includes("nosession"), false);
  // A response whose headers refuse writes must not turn into a failed request.
  const locked = { get headers(): Headers { throw new Error("immutable"); } };
  assert.doesNotThrow(() => stampTiming(locked as unknown as { headers: Headers }, performance.now(), [], true));
  // Wiring: the middleware must actually call it, or the public measurement is a
  // header nobody sets. Scoped to the middleware source, not to the whole tree.
  const proxy = stripComments(readFileSync(resolve(process.cwd(), "src/proxy.ts"), "utf8"));
  assert.ok(proxy.includes("stampTiming("), "the middleware must stamp its timing on the response");
  assert.ok(proxy.includes('marks.push(["client"'), "the middleware must time the client it builds");
  assert.ok(proxy.includes('marks.push(["session"'), "the middleware must time the session read");
}

console.log("middleware timing: stamped on every response it returns");
