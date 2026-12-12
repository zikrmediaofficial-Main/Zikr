import assert from "node:assert/strict";
import { DEFAULT_ALLOWED_HOSTS, isAllowedHost, parseAllowedHosts } from "../../src/lib/host-guard";

// The canonical and preview hosts must be answered exactly as before.
assert.equal(isAllowedHost("zikrmediaofficial.dpdns.org", DEFAULT_ALLOWED_HOSTS), true);
assert.equal(isAllowedHost("preview.zikrmediaofficial.dpdns.org", DEFAULT_ALLOWED_HOSTS), true);

// Every mirror is refused, whatever the subdomain or the port.
for (const host of [
  "zikr.mediaofficial.workers.dev",
  "zikr-staging.mediaofficial.workers.dev",
  "anything.pages.dev",
  "zikrmediaofficial.vercel.app",
  "localhost",
  "",
]) {
  assert.equal(isAllowedHost(host, DEFAULT_ALLOWED_HOSTS), false, `${host} must be refused`);
}
assert.equal(isAllowedHost("zikrmediaofficial.dpdns.org:443", DEFAULT_ALLOWED_HOSTS), true);

// Case and whitespace cannot smuggle a mirror through.
assert.equal(isAllowedHost("ZIKRMEDIAOFFICIAL.DPDNS.ORG", DEFAULT_ALLOWED_HOSTS), true);
assert.equal(isAllowedHost(" zikr.mediaofficial.workers.dev ", DEFAULT_ALLOWED_HOSTS), false);

// A missing or empty configuration falls back to the defaults, never to "allow all".
assert.deepEqual(parseAllowedHosts(undefined), [...DEFAULT_ALLOWED_HOSTS]);
assert.deepEqual(parseAllowedHosts(""), [...DEFAULT_ALLOWED_HOSTS]);
assert.deepEqual(parseAllowedHosts(" , "), [...DEFAULT_ALLOWED_HOSTS]);
assert.deepEqual(parseAllowedHosts("example.org, Zikr.example"), ["example.org", "zikr.example"]);

console.log("host-guard: all assertions passed");
