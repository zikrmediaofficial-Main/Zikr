import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/**
 * The API invocation probe is temporary, sampled, and written before the work.
 *
 * It exists because 1,566 invocations a day were killed at the CPU ceiling and the platform
 * could not name the paths they were on. Three properties make it safe and useful, and all
 * three are the kind that disappear silently in a later edit:
 *
 *   1. It stops by itself. A probe that needs a deploy to turn off stays on.
 *   2. It samples. One line per API request on a plan already over its log ingestion limit is
 *      not a probe, it is an outage with a timestamp.
 *   3. It writes BEFORE the handler runs. The invocations it exists to find are the ones that
 *      die mid-flight, and a line written afterwards never appears for them.
 */

const worker = readFileSync("worker.ts", "utf8");
// The region is delimited by what the probe must contain, not by the name of one function: the probe
// grew a second half on 19 December (a done line with the outcome and the time) and the slice below
// was pinned to the old function's name, so it went empty and failed on a change that kept every
// property it asserts. If the expiry constant ever goes, indexOf returns -1 and the slice is empty -
// so the assertions below still fail on the defect they name.
const probeStart = worker.indexOf("const API_PROBE_UNTIL");
const probeEnd = worker.indexOf("export default");
assert.ok(probeStart > 0 && probeEnd > probeStart, "the probe region must exist in worker.ts");
const probe = worker.slice(probeStart, probeEnd);

assert.match(probe, /API_PROBE_UNTIL/, "the probe must carry the timestamp it stops at");
assert.match(worker, /const API_PROBE_UNTIL = Date\.parse\("[\d-]+T[\d:]+Z"\)/, "the stop time must be a fixed instant, not a duration from boot");
assert.match(probe, /Date\.now\(\) > API_PROBE_UNTIL/, "and it must actually check it");
assert.match(worker, /const API_PROBE_SAMPLE = 0\.1;/, "the probe samples ten percent, not every request");
assert.match(probe, /Math\.random\(\) >= API_PROBE_SAMPLE/, "and it must apply the sample");
assert.match(probe, /pathname\.startsWith\("\/api\/"\)/, "the probe covers the API surface, not pages: pages are served from cache and are not where the CPU goes");
// 4. It writes at a level this account captures. The first version wrote at console.log and was
//    silent: on 2026-12-19 the account's Workers Logs held 215 level=error events and zero
//    level=log events in half an hour, with 190 of my own API requests visible as request events
//    in the same window. A probe that writes at a dropped level is a probe that finds nothing and
//    looks like it found nothing.
assert.match(probe, /console\.error\(/, "the probe must write at console.error: level=log is not captured on this account");
assert.doesNotMatch(probe, /console\.log\(/, "and it must not write at console.log, which produced nothing for a whole window");

// The call is found by what it does, not by the name of the function it calls: the probe gained a
// second half on 19 December and the entry point was renamed with it, so a search for the old name
// reported "the probe must be called" about a probe that was being called on every request.
const callSite = worker.search(/const probe = startApiProbe\(url, request\);/);
// Found by the call, not by the wrapper around it. The dispatch used to be written inline as
// `return finish(await (openNextWorker as { fetch }).fetch(...))`; it now runs inside
// withResponseSource and its result reaches finish through withSourceHeader. The invariant is the
// same in both shapes - the handler's result is what finish() closes the probe around - so the check
// looks for the dispatch, then for the finish() that comes after it, rather than for one expression.
const dispatch = worker.search(/\(openNextWorker as \{ fetch: ExportedHandlerFetchHandler \}\)\.fetch\(request, env, ctx\)/);
assert.ok(dispatch !== -1, "the OpenNext handler dispatch must still exist");
const closes = dispatch === -1 ? -1 : worker.indexOf("return finish(", dispatch);
assert.ok(closes > dispatch, "the dispatch must be wrapped so its probe closes");
assert.ok(callSite !== -1, "the probe must be called");
assert.ok(callSite < dispatch, "the probe must be called BEFORE the handler, so a killed invocation still leaves its line");
