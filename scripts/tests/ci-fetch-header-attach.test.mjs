// Every deploy check that talks to the canonical host goes through ci-fetch-header.mjs, and the
// zone's custom ruleset skips a request only when it carries `x-zikr-ci-smoke`. On 2026-12-12
// the wrapper was attaching the header to none of them: it built its Headers from
// `init?.headers ?? (typeof input === "object" && input?.headers) ?? {}`, and for the string
// and URL forms that middle term is `false`, which is not nullish, so `?? {}` never replaced
// it. `new Headers(false)` threw, the wrapper's own catch swallowed the error, and the request
// went out bare. The result was the asset proof being refused for seven minutes and holding
// the deploy lane.
//
// So this measures the wrapper by what the server receives, for every way a caller can invoke
// fetch, and it fails if any of them goes out without the header.

import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createServer } from "node:http";
import { spawn } from "node:child_process";

const wrapper = resolve("scripts/ci-fetch-header.mjs");
const TOKEN = "test-token-0123456789";

const seen = [];
const server = createServer((req, res) => {
  seen.push({ path: req.url, header: req.headers["x-zikr-ci-smoke"] ?? null });
  res.writeHead(200, { "content-type": "text/plain" });
  res.end("ok");
});
await new Promise((done) => server.listen(0, "127.0.0.1", done));
const { port } = server.address();

const dir = mkdtempSync(join(tmpdir(), "ci-header-"));
const child = join(dir, "child.mjs");
writeFileSync(
  child,
  `import ${JSON.stringify(wrapper)};
const base = process.argv[2];
const calls = [
  ["string", () => fetch(base + "/string")],
  ["url", () => fetch(new URL(base + "/url"))],
  ["request", () => fetch(new Request(base + "/request"))],
  ["init-headers", () => fetch(base + "/init", { headers: { "x-other": "1" } })],
  ["init-object", () => fetch(base + "/init-object", { cache: "no-store", signal: AbortSignal.timeout(5000) })],
  ["other-host", () => fetch(process.argv[3] + "/other-host")],
];
for (const [name, call] of calls) {
  const response = await call();
  if (response.status !== 200) { console.error(name, response.status); process.exit(3); }
}
`,
);

const run = await new Promise((done) => {
  const proc = spawn(process.execPath, [child, `http://127.0.0.1:${port}`, `http://localhost:${port}`], {
    env: { ...process.env, ZIKR_CI_SMOKE_TOKEN: TOKEN, ZIKR_CI_HEADER_HOSTS: "127.0.0.1" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let err = "";
  proc.stderr.on("data", (d) => (err += d));
  proc.on("close", (code) => done({ code, err }));
});

server.close();
rmSync(dir, { recursive: true, force: true });

assert.equal(run.code, 0, `the child's fetches all returned 200:\n${run.err}`);

const headerFor = (path) => seen.find((entry) => entry.path === path)?.header ?? null;
for (const path of ["/string", "/url", "/request", "/init", "/init-object"]) {
  assert.equal(
    headerFor(path),
    TOKEN,
    `a fetch to our host through ${path} must carry x-zikr-ci-smoke; without it the edge challenges the request and the check reads as a refusal`,
  );
}
assert.equal(
  headerFor("/other-host"),
  null,
  "a request to another origin must not carry our header; it is not ours to annotate",
);

console.log("ci-fetch-header-attach: every way of calling fetch carries the CI header, and no other host does");
