import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { markTiming, serverTimingHeader, startRouteTiming, timeStep, withServerTiming } from "../../src/lib/observability/route-timing";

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
  const admin = readFileSync(resolve(process.cwd(), "src/features/admin/services/admin.ts"), "utf8");
  for (const step of ["createClient", "getUser", "profile", "assignment"]) {
    assert.ok(admin.includes(`timeStep(timing, '${step}'`), `the auth chain must record ${step}`);
  }
  for (const route of ["src/app/api/admin/overview/route.ts", "src/app/api/admin/social/route.ts"]) {
    const source = readFileSync(resolve(process.cwd(), route), "utf8");
    assert.ok(source.includes("startRouteTiming()"), `${route} must start a timing`);
    assert.ok(source.includes("withServerTiming("), `${route} must return the timings on the response`);
    assert.ok(/requireAdminApi\("[^"]+", timing\)/.test(source), `${route} must hand the timing to the auth chain`);
  }
}

console.log("route timing: 5 groups of assertions passed");
