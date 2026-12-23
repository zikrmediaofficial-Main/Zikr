import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const cases = [
  { workflow: ".github/workflows/enqueue-approved-video.yml", job: "enqueue", reason: "writes production video queue rows when apply=true" },
  { workflow: ".github/workflows/hf-video-provider-smoke.yml", job: "provider-smoke", reason: "consumes GPU quota and uploads media to production Cloudinary" },
  { workflow: ".github/workflows/quran-tafsir-en-sync.yml", job: "sync", reason: "writes English tafsir content to production" },
  { workflow: ".github/workflows/repair-recitation-declarations.yml", job: "repair", reason: "repairs production recitation declarations" },
  { workflow: ".github/workflows/youtube-readiness.yml", job: "readiness", reason: "reads production YouTube and Supabase credentials" },
  { workflow: ".github/workflows/youtube-video-privacy.yml", job: "privacy", reason: "changes production YouTube video privacy" },
  { workflow: ".github/workflows/youtube-video-privacy.yml", job: "readiness", reason: "reads production YouTube and Supabase credentials" },
];

for (const { workflow, job, reason } of cases) {
  const source = readFileSync(workflow, "utf8");
  const lines = source.split("\n");
  const jobStart = lines.findIndex((line) => line === `  ${job}:`);
  assert.notEqual(jobStart, -1, `${workflow}: expected job ${job} to exist`);
  const nextJob = lines.findIndex((line, index) => index > jobStart && /^  [A-Za-z0-9_-]+:\s*$/.test(line));
  const jobBlock = lines.slice(jobStart, nextJob < 0 ? lines.length : nextJob).join("\n");
  assert.match(
    jobBlock,
    /    if: .*github\.ref == ['"]refs\/heads\/main['"]/m,
    `${workflow}#${job}: ${reason}; it must skip before production environment secrets are exposed unless the ref is main`,
  );
  assert.match(
    jobBlock,
    /    environment: production\s*(?:\n|$)/m,
    `${workflow}#${job}: the production environment must protect this job's credentials`,
  );
}


const enqueue = readFileSync(".github/workflows/enqueue-approved-video.yml", "utf8");
assert.match(enqueue, /inputs\.apply != true \|\| inputs\.confirmation != ['"]['"]/);
assert.match(enqueue, /ENQUEUE_APPROVED_VIDEO/);
assert.match(enqueue, /ENQUEUE_APPROVED_VIDEO " \+ ids\.length \+ " " \+ process\.env\.PROJECT_REF/);
assert.match(enqueue, /Duplicate request ids are not allowed/);
assert.match(enqueue, /Every request id must be a UUID/);

const repair = readFileSync(".github/workflows/repair-recitation-declarations.yml", "utf8");
assert.match(repair, /inputs\.apply != true \|\| inputs\.confirmation == ['"]REPAIR_RECITATION_DECLARATIONS['"]/);

const privacy = readFileSync(".github/workflows/youtube-video-privacy.yml", "utf8");
assert.match(privacy, /SET_YOUTUBE_PRIVATE/);
assert.match(privacy, /SET_YOUTUBE_UNLISTED/);
assert.match(privacy, /Validate explicit privacy mutation confirmation/);
assert.match(privacy, /inputs\.set_private == 'yes' && inputs\.confirmation == 'SET_YOUTUBE_PRIVATE'/);
assert.match(privacy, /inputs\.set_unlisted == 'yes' && inputs\.confirmation == 'SET_YOUTUBE_UNLISTED'/);

console.log(`production main-ref guards: ${cases.length} protected production jobs`);
