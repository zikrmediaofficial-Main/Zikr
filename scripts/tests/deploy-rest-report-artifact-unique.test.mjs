import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const workflow = readFileSync(".github/workflows/deploy-cloudflare.yml", "utf8");

assert.equal(
  (workflow.match(/^\s+name: build-rest-report\s*$/gm) ?? []).length,
  1,
  "the deploy workflow must upload the build REST report artifact exactly once per run",
);
assert.equal(
  (workflow.match(/^\s+- name: Keep the REST report\s*$/gm) ?? []).length,
  1,
  "the REST report must have one upload step",
);
assert.match(workflow, /pnpm cf:build/, "the public Cloudflare build must remain in the deploy workflow");

console.log("deploy REST report artifact contract passed: one upload per run, build preserved");
