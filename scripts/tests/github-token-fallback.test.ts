import assert from "node:assert/strict";
import { fetchWithTokenFallback, githubTokenCandidates } from "../../src/features/releases/services/github-token-candidates";

assert.deepEqual(githubTokenCandidates({}), []);
assert.deepEqual(githubTokenCandidates({ GH_TOKEN: " a ", GITHUB_DISPATCH_TOKEN: "b" }), ["a", "b"]);
assert.deepEqual(githubTokenCandidates({ GITHUB_TOKEN: "x", GH_TOKEN: "x", GITHUB_DISPATCH_TOKEN: "y" }), ["x", "y"], "duplicates removed");

const seen: string[] = [];
const res = await fetchWithTokenFallback(["bad", "good"], async (t) => { seen.push(t); return new Response("{}", { status: t === "good" ? 200 : 401 }); });
assert.equal(res.status, 200); assert.deepEqual(seen, ["bad", "good"]);
const seen2: string[] = [];
const forbidden = await fetchWithTokenFallback(["a", "b"], async (t) => { seen2.push(t); return new Response("{}", { status: 403 }); });
assert.equal(forbidden.status, 403); assert.deepEqual(seen2, ["a"], "only 401 falls through");
const allBad = await fetchWithTokenFallback(["a", "b"], async () => new Response("{}", { status: 401 }));
assert.equal(allBad.status, 401);
await assert.rejects(() => fetchWithTokenFallback([], async () => new Response("")));
console.log("github-token-fallback tests passed");
