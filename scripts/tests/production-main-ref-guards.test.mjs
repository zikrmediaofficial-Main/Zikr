import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const cases = [
  {
    workflow: ".github/workflows/enqueue-approved-video.yml",
    job: "enqueue",
    reason: "this workflow can write approved video rows into the production social queue",
  },
  {
    workflow: ".github/workflows/hf-video-provider-smoke.yml",
    job: "provider-smoke",
    reason: "this workflow consumes provider GPU quota and uploads media using production Cloudinary credentials",
  },
];

for (const { workflow, job, reason } of cases) {
  const source = readFileSync(workflow, "utf8");
  const jobHeader = new RegExp(`^  ${job}:\\s*$`, "m");
  assert.match(source, jobHeader, `${workflow}: expected the protected job to exist`);
  assert.match(
    source,
    /^    if: github\\.ref == ['"]refs\\/heads\\/main['"]$/m,
    `${workflow}: ${reason}; it must skip before production environment secrets are exposed unless the ref is main`,
  );
}

console.log(`production main-ref guards: ${cases.length} protected workflows`);
