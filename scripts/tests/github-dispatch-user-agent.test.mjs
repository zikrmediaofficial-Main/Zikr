import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// GitHub rejects a REST call with no User-Agent: "Request forbidden by administrative rules.
// Please make sure your request has a User-Agent header." Node's fetch does not always send one,
// so the dispatch sets it explicitly. Proven against the live API on the app's own token: the
// same request without the header returns that 403, and with it reaches the workflow lookup.
const source = readFileSync("src/lib/github/dispatch-workflow.ts", "utf8");

test("the workflow dispatch sends a User-Agent", () => {
  const headers = source.slice(source.indexOf("headers: {"), source.indexOf("body: JSON.stringify"));
  assert.match(headers, /"User-Agent":/);
});
