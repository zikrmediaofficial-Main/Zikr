/**
 * The API probe writes a start line and a done line, with the same id.
 *
 * The first version named the paths but not the outcome, so 1,566 exceededCpu invocations could not be
 * attributed to a route that was killed versus one that was merely expensive. The pair is what answers
 * that: many starts and few dones on one path is the path being killed.
 *
 * Asserted on the source because the probe runs in the Worker entry, which a test cannot instantiate;
 * the assertion is on the behaviour the code must have, not on how it is spelled.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const worker = readFileSync("worker.ts", "utf8");

assert.match(worker, /phase: "start"/, "the probe writes a start line before the work");
assert.match(worker, /phase: "done"/, "and a done line after it");
assert.match(worker, /probe: started\.probe/, "the done line carries the same id as its start, or the pair cannot be matched");
assert.match(worker, /status, ms: Math\.round\(ms\)/, "the done line carries the status and the elapsed milliseconds");
assert.match(worker, /const finish = \(response: Response\): Response/, "every exit from fetch goes through one place that closes the probe");
assert.match(worker, /Date\.now\(\) > API_PROBE_UNTIL/, "the probe still stops by itself");
assert.doesNotMatch(worker, /cpuTime/, "wall time is not called cpu time: the runtime does not expose CPU time to the script");

// The one that matters: a line written only after the work never appears for a killed invocation.
const startIndex = worker.indexOf('phase: "start"');
const fetchIndex = worker.indexOf("const probe = startApiProbe(url, request);");
assert.ok(startIndex > 0 && fetchIndex > startIndex, "the start line is emitted before the handler runs");

// The entry must hand the OpenNext handler its own three arguments. Its second argument is `env` and
// its third is `ctx`; inserting anything between `request` and `env` shifts both, so the handler reads
// the URL as its bindings and the bindings as its context, and the first `ctx.waitUntil.bind(...)`
// inside it throws "Cannot read properties of undefined (reading 'bind')" on every request that is not
// served from the edge cache. That is what took the site down for 3m43s on 19 December: a fourth
// argument, added for the probe, shipped because worker.ts is not in the tsconfig include and nothing
// type-checked the call.
assert.match(
  worker,
  /\.fetch\(request, env, ctx\)/,
  "the OpenNext handler is called with (request, env, ctx) and nothing else",
);
assert.doesNotMatch(
  worker,
  /\.fetch\(request, url,/,
  "no extra argument may sit between request and env: it shifts env and ctx and every request throws",
);

console.log("api-probe-outcome: ok — start and done are paired, timed and stop by themselves");
