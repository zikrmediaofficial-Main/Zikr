/**
 * Counts the REST reads a build makes, and writes them where a deploy can keep them.
 *
 * Why this exists. The egress audit of 2026-12-20 could only infer who made a request from the
 * network it arrived on - GitHub's Azure ranges against Cloudflare's own - because nothing in the
 * build said how many reads it made. An address range cannot tell a build apart from any other
 * tenant of the same cloud, so the inference could never be closed. This makes the build testify.
 *
 * Load it on the build step so it covers every node process the build spawns, including the
 * prebuild bake scripts and next build's workers, not only the process that starts it:
 *
 *   env:
 *     NODE_OPTIONS: --require ./scripts/build-rest-counter.cjs
 *     ZIKR_BUILD_REST_REPORT: ${{ runner.temp }}/zikr-build-rest.jsonl
 *
 * Inert unless ZIKR_BUILD_REST_REPORT names a file, so a stray import costs nothing. It never
 * changes a request or a response: the response object is passed through untouched, and every
 * number comes from headers PostgREST already sends.
 */
const fs = require("node:fs");

const reportPath = process.env.ZIKR_BUILD_REST_REPORT;

if (reportPath && !globalThis.__zikrRestCounterInstalled) {
  globalThis.__zikrRestCounterInstalled = true;

  const originalFetch = globalThis.fetch;
  const byShape = new Map();
  let calls = 0;
  let rowsReturned = 0;
  let rowsMatched = 0;
  let bytes = 0;

  const isRest = (url) => typeof url === "string" && url.includes("/rest/v1/");

  // The slug value is masked so 104 videos report as one shape rather than 104.
  const shapeOf = (url) => {
    try {
      const parsed = new URL(url);
      return parsed.pathname + parsed.search.replace(/=[^&]*/g, "=*");
    } catch {
      return "unparseable";
    }
  };

  // PostgREST answers every GET with Content-Range: start-end/total.
  // The returned count is what costs bytes; the total is what a bulk read would cost.
  const readRange = (response) => {
    const header = response.headers.get("content-range");
    if (!header) return { returned: 0, matched: 0 };
    const match = /^(\d+)-(\d+)\/(\d+|\*)$/.exec(header.trim());
    if (!match) return { returned: 0, matched: 0 };
    const returned = Number(match[2]) - Number(match[1]) + 1;
    const matched = match[3] === "*" ? returned : Number(match[3]);
    return { returned, matched };
  };

  globalThis.fetch = async function countedFetch(input, init) {
    const url = typeof input === "string" ? input : input && input.url;
    const response = await originalFetch(input, init);
    if (!isRest(url)) return response;

    calls += 1;
    const shape = shapeOf(url);
    const entry = byShape.get(shape) ?? { shape, calls: 0, rowsReturned: 0, rowsMatched: 0, bytes: 0 };
    entry.calls += 1;

    const { returned, matched } = readRange(response);
    const size = Number(response.headers.get("content-length") ?? NaN);

    entry.rowsReturned += returned;
    entry.rowsMatched += matched;
    if (Number.isFinite(size)) entry.bytes += size;
    byShape.set(shape, entry);

    rowsReturned += returned;
    rowsMatched += matched;
    if (Number.isFinite(size)) bytes += size;

    return response;
  };

  const flush = () => {
    const top = [...byShape.values()].sort((a, b) => b.calls - a.calls).slice(0, 20);
    try {
      fs.appendFileSync(
        reportPath,
        JSON.stringify({
          pid: process.pid,
          at: new Date().toISOString(),
          restCalls: calls,
          rowsReturned,
          rowsMatched,
          bytes,
          top,
        }) + "\n",
      );
    } catch {
      // A report that cannot be written must not fail a build that otherwise succeeded.
    }
    if (calls > 0) {
      console.log(
        `[build-rest] pid=${process.pid} rest_calls=${calls} rows_returned=${rowsReturned} rows_matched=${rowsMatched} bytes=${bytes}`,
      );
    }
  };

  process.once("exit", flush);
}
