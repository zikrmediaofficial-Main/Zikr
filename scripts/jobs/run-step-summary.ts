/**
 * The run summary, on the page where the next reader actually looks.
 *
 * console.log reaches the log, and the log is the one place nobody opens - and the one place
 * that cannot be read at all without a token: on 2026-12-22 two insights runs failed with
 * "3 provider failure(s)" and every number behind that sentence (which provider, how many
 * reads, what values they returned) sat in a log the API answered 403 to. A green run was no
 * better: it proved nothing, because "no failures" and "no reads" print the same thing.
 *
 * GitHub's step summary is on the run page, survives the run, and needs no token. So the same
 * JSON the worker logs goes there, with the numbers pulled out in front of it: which provider
 * failed, how many rows each read, and - for Facebook Reels, the provider whose silence cost a
 * month - up to three real reads with the play count they returned.
 *
 * The writer never throws. A run's verdict must not change because its summary could not be
 * written.
 */
import { appendFileSync } from "node:fs";
import { describeInsightFailures } from "./insights-failure-report";

/** GitHub allows 1 MiB per step; this stays far below it and keeps the JSON block honest. */
const STEP_SUMMARY_LIMIT = 60_000;
/** Above this the JSON block is replaced by the insights section alone, which is the part read. */
const JSON_LIMIT = 40_000;

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function count(value: unknown): string {
  return typeof value === "number" && Number.isFinite(value) ? String(value) : "-";
}

function providerLine(value: Record<string, unknown> | null): string {
  if (!value) return "not run";
  if (value.configured === false) {
    return "not configured" + (typeof value.reason === "string" ? " (" + value.reason + ")" : "");
  }
  const parts = [
    count(value.candidates) + " candidates",
    count(value.fetched) + " fetched",
    count(value.updated) + " updated",
    count(value.failed) + " failed",
  ];
  if (value.unplayable !== undefined) parts.push(count(value.unplayable) + " unplayable");
  return parts.join(", ");
}

/**
 * Up to three reads with the number they returned. This is the line that tells a green run
 * apart from an empty one: "4 reads with a positive value" cannot be produced by a run that
 * read nothing, and a sample of "0 plays" is the shape that hid the Reels break for a month.
 */
function sampleLine(value: Record<string, unknown> | null): string {
  const samples = Array.isArray(value?.samples) ? value.samples : [];
  if (samples.length === 0) return "none recorded";
  return samples
    .map((sample) => {
      const row = asRecord(sample);
      const videoId = typeof row?.videoId === "string" && row.videoId ? row.videoId : "unknown id";
      const plays = typeof row?.plays === "number" && Number.isFinite(row.plays)
        ? row.plays + " plays"
        : "plays not returned";
      return videoId + ": " + plays;
    })
    .join("; ");
}

function profileLine(value: Record<string, unknown> | null): string {
  if (!value) return "not run";
  const flags = [value.configured === true ? "configured" : "not configured"];
  if (value.stale === true) flags.push("stale");
  if (typeof value.error === "string" && value.error) flags.push("error");
  return flags.join(", ");
}

/** The markdown a run leaves behind, built from the summary object the worker already logs. */
export function buildRunStepSummary(summary: unknown): string {
  const root = asRecord(summary);
  if (!root) return "";
  const insights = asRecord(root.insights);
  const lines: string[] = ["## Background job run summary", "", "| Field | Value |", "| --- | --- |"];
  lines.push("| Target | " + (typeof root.target === "string" ? root.target : "-") + " |");

  if (insights) {
    const facebook = asRecord(insights.facebookInsights);
    const youtube = asRecord(insights.youtubeInsights);
    const causes = describeInsightFailures(insights);
    lines.push("| Insights provider failures | " + count(insights.failed) + " |");
    lines.push("| Facebook Page profile | " + profileLine(asRecord(insights.facebookProfileSync)) + " |");
    lines.push("| Facebook Reels | " + providerLine(facebook) + " |");
    lines.push("| Facebook Reels reads with a positive value | " + count(facebook?.readWithValues) + " |");
    lines.push("| Facebook Reels samples | " + sampleLine(facebook) + " |");
    lines.push("| YouTube public statistics | " + providerLine(youtube) + " |");
    lines.push("| Causes | " + (causes || "none recorded") + " |");
  } else {
    lines.push("| Insights | not run in this target |");
  }

  lines.push("| Duration | " + count(root.durationMs) + " ms |", "");
  lines.push("<details><summary>Run summary JSON</summary>", "");

  const json = JSON.stringify(summary, null, 2);
  if (json.length > JSON_LIMIT) {
    lines.push(
      "_The full run summary JSON was " + json.length + " characters, so only the insights section is shown._",
      "",
      "```json",
      JSON.stringify({ target: root.target, insights: root.insights, insightsFailed: root.insightsFailed }, null, 2).slice(0, JSON_LIMIT),
      "```",
    );
  } else {
    lines.push("```json", json, "```");
  }
  lines.push("", "</details>", "");

  const body = lines.join("\n");
  return body.length > STEP_SUMMARY_LIMIT
    ? body.slice(0, STEP_SUMMARY_LIMIT) + "\n\n_Summary truncated at " + STEP_SUMMARY_LIMIT + " characters._\n"
    : body;
}

/**
 * Append the summary to the step summary when the runner offers one. Returns whether anything
 * was written; a failure here is reported and swallowed, never thrown into the run's verdict.
 */
export function writeRunStepSummary(summary: unknown, env: NodeJS.ProcessEnv = process.env): boolean {
  const path = env.GITHUB_STEP_SUMMARY;
  if (!path) return false;
  try {
    const body = buildRunStepSummary(summary);
    if (!body) return false;
    appendFileSync(path, body.endsWith("\n") ? body : body + "\n");
    return true;
  } catch (error) {
    console.error(
      "[background-jobs] Run summary could not be written to the step summary:",
      error instanceof Error ? error.message : String(error),
    );
    return false;
  }
}
