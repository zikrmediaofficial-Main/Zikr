/**
 * Proof instrument for the load check's edge verdicts. Not part of the test suite: it drives a real
 * headless Chrome, and the gate's runner has none.
 *
 *   node scripts/proof-load-check-edge.mjs challenge   -> must exit 0, INCONCLUSIVE, never "passed"
 *   node scripts/proof-load-check-edge.mjs worker      -> must exit 1, FAILED on every probe
 *   node scripts/proof-load-check-edge.mjs ok          -> must exit 0, "load check passed"
 *
 * It exists because on 2026-12-16 two probes that were not routed through the classifier rolled
 * good deploys back: the browser burst at 12:50Z, and the detail-route fetch at 14:34Z.
 */
import { createServer } from "node:http";
import { spawn } from "node:child_process";

const MODE = process.argv[2]; // "challenge" | "worker" | "ok"
const BLOCK = `<!DOCTYPE html><html><head><title>Attention Required! | Cloudflare</title></head><body><h1>Sorry, you have been blocked</h1><div class="cf-error-details">error 1020</div></body></html>`;
const GOOD = `<!DOCTYPE html><html><head><title>zikr</title></head><body><h1>مرحبا</h1><p>${"نص ".repeat(300)}</p></body></html>`;

const DETAIL = /^\/(en\/)?(hadith|dua)\//;
const REDIRECT = /^\/(profile|admin|wird)$/;

const server = createServer((req, res) => {
  const p = new URL(req.url, "http://127.0.0.1").pathname;
  if (p.startsWith("/api/health")) {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: true, commit: "local" }));
    return;
  }
  if (MODE === "challenge" && (DETAIL.test(p) || REDIRECT.test(p))) {
    res.writeHead(403, { "content-type": "text/html; charset=utf-8", "cf-mitigated": "challenge" });
    res.end(BLOCK);
    return;
  }
  if (MODE === "worker" && (DETAIL.test(p) || REDIRECT.test(p))) {
    res.writeHead(500, { "content-type": "text/html; charset=utf-8" });
    res.end("<html><head><title>خطأ</title></head><body>Internal Server Error</body></html>");
    return;
  }
  if (MODE === "ok" && REDIRECT.test(p)) {
    res.writeHead(307, { location: "/auth/login?next=" + encodeURIComponent(p) });
    res.end();
    return;
  }
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  res.end(GOOD);
});

await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;
console.log(`[proof] mode=${MODE} base=${base}`);

const child = spawn(process.execPath, [
  "scripts/load-check.mjs", base,
  "--concurrency", "2", "--rounds", "1",
  "--pause-between-routes", "0", "--pause-before-redirects", "0",
], { env: { ...process.env, LOAD_CHECK_PUBLIC_DOMAIN: base, LOAD_CHECK_BASE_URL: base }, encoding: "utf8" });

let out = "";
child.stdout.on("data", (c) => (out += c));
child.stderr.on("data", (c) => (out += c));
const code = await new Promise((r) => child.on("close", r));
server.close();
server.closeAllConnections();
console.log(`[proof] exit=${code}`);
console.log("---- relevant lines ----");
for (const line of out.split("\n")) {
  if (/load check (passed|FAILED|INCONCLUSIVE|inconclusive)/.test(line)) console.log(line);
}
