import { appendFileSync } from "node:fs";

export function appendStepSummary(markdown) {
  const path = process.env.GITHUB_STEP_SUMMARY;
  if (!path) {
    console.log(markdown.trimEnd());
    return;
  }
  appendFileSync(path, markdown, "utf8");
}
