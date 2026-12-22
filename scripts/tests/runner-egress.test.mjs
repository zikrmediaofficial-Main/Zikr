/**
 * The runner ranges are derived from GitHub's published list, so the matching has to be right in
 * both families and in the mapped form, and it has to fail closed on an address it cannot read.
 */
import assert from "node:assert/strict";
import { fetchRunnerCidrs, inCidr, makeRunnerMatcher, parseAddress, runnerCidrsFromMeta } from "../lib/runner-egress.mjs";

assert.equal(inCidr("4.175.1.2", "4.175.0.0/16"), true, "an address inside an IPv4 range is a match");
assert.equal(inCidr("4.176.0.1", "4.175.0.0/16"), false, "an address outside it is not");
assert.equal(inCidr("20.84.151.66", "20.64.0.0/10"), true, "the deploy runner's address on 2026-12-19 is inside GitHub's 20.64.0.0/10");
assert.equal(inCidr("20.84.151.66", "20.64.0.0/13"), false, "a narrower range it is not in does not match");

assert.equal(inCidr("2603:1030::1", "2603:1030::/32"), true, "an address inside an IPv6 range is a match");
assert.equal(inCidr("2603:1031::1", "2603:1030::/32"), false, "an address outside it is not");
assert.equal(inCidr("::ffff:4.175.1.2", "4.175.0.0/16"), true, "an IPv4-mapped address matches the IPv4 range");

assert.equal(inCidr("not-an-address", "4.175.0.0/16"), false, "an unreadable address matches nothing rather than everything");
assert.equal(inCidr("4.175.1.2", "4.175.0.0/99"), false, "a width wider than the family is refused");
assert.equal(inCidr("4.175.1.2", "2603:1030::/32"), false, "a range of the other family does not match");

assert.deepEqual(parseAddress("4.175.1.2"), { value: 0x04af0102n, bits: 32 }, "IPv4 parses to its value");
assert.equal(parseAddress("4.175.1.256"), null, "an octet above 255 is not an address");

const meta = { actions: ["4.175.0.0/16", "2603:1030::/32"], hooks: ["192.30.252.0/22"] };
assert.deepEqual(runnerCidrsFromMeta(meta), ["4.175.0.0/16", "2603:1030::/32"], "only the runner ranges are taken");
assert.throws(() => runnerCidrsFromMeta({}), /no "actions" ranges/, "a meta response without runner ranges is an error, not an empty list");

const isRunner = makeRunnerMatcher(["20.64.0.0/10"]);
assert.equal(isRunner("20.84.151.66"), true, "the matcher answers for the runner");
assert.equal(isRunner("41.33.157.220"), false, "and not for a reader");
assert.equal(isRunner(""), false, "an absent address is not the runner");

const okFetch = async () => ({ ok: true, json: async () => meta });
assert.deepEqual(await fetchRunnerCidrs({ fetchImpl: okFetch }), ["4.175.0.0/16", "2603:1030::/32"], "the ranges come from the fetched meta");
const badFetch = async () => ({ ok: false, status: 503, json: async () => ({}) });
await assert.rejects(() => fetchRunnerCidrs({ fetchImpl: badFetch }), /503/, "an unreachable meta throws so the caller can say so");

console.log("runner-egress: ok - both families, the mapped form, and a refusal to fail open");
