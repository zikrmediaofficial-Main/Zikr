import assert from "node:assert/strict";
import { closeStallIssues, openOrUpdateStallIssue } from "../jobs/publish-stall-guard";

// A stub GitHub API: enough to prove the guard opens one issue, comments on it
// afterwards, and closes it once publishing is healthy again.
type Call = { url: string; method: string; body: unknown };
const calls: Call[] = [];
let openIssues: Array<{ number: number; title: string }> = [];
let nextNumber = 71;

globalThis.fetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
  const url = String(input);
  const method = (init.method ?? "GET").toUpperCase();
  const body = init.body ? JSON.parse(String(init.body)) : null;
  calls.push({ url, method, body });
  if (method === "GET" && url.includes("/issues?state=open")) {
    return new Response(JSON.stringify(openIssues), { status: 200 });
  }
  if (method === "POST" && url.endsWith("/issues")) {
    const created = { number: nextNumber++, title: (body as { title: string }).title };
    openIssues = [created, ...openIssues];
    return new Response(JSON.stringify(created), { status: 201 });
  }
  if (method === "POST" && url.includes("/comments")) return new Response("{}", { status: 201 });
  if (method === "PATCH" && /\/issues\/\d+$/.test(url)) {
    const number = Number(url.split("/").pop());
    openIssues = openIssues.filter((issue) => issue.number !== number);
    return new Response("{}", { status: 200 });
  }
  return new Response("{}", { status: 200 });
}) as typeof fetch;

process.env.GH_TOKEN = "test-token";
process.env.GITHUB_REPOSITORY = "zikrmediaofficial-Main/Zikr";

// First stall opens one issue with STALL and the row id in the title.
const first = await openOrUpdateStallIssue("STALL: publishing stopped (row-abc)", "body one");
assert.equal(first, "issue: opened #71");
const opened = calls.find((call) => call.method === "POST" && call.url.endsWith("/issues"));
assert.ok(opened, "an issue was created");
assert.match(String((opened!.body as { title: string }).title), /^STALL: publishing stopped \(row-abc\)$/);

// The next stall comments on the open issue instead of opening a second one.
calls.length = 0;
const second = await openOrUpdateStallIssue("STALL: publishing stopped (row-abc)", "body two");
assert.equal(second, "issue: commented on #71");
assert.equal(calls.filter((call) => call.method === "POST" && call.url.endsWith("/issues")).length, 0);

// A healthy run closes it, and closing twice is a no-op.
assert.equal(await closeStallIssues("recovered"), "issue: closed #71");
assert.equal(await closeStallIssues("recovered"), "issue: none open");
assert.equal(openIssues.length, 0);

console.log("publish-stall-guard issue path: ok");
