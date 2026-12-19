#!/usr/bin/env node
/**
 * Which pictures earn the views: published films joined to the scenes they were made from.
 *
 * The owner's rule is that the store is steered by how films perform. This prints the number that answers
 * "should we draw more clay plates or more light plates" - per film published, by family, by scene and by
 * topic - with the sample size beside every line, and it says plainly when the sample is too small to act
 * on rather than printing a ranking that looks like a finding.
 *
 * Read-only. Nothing here writes to the database, the queue or the store.
 *
 *   pnpm tsx scripts/report-film-attribution.ts
 *   pnpm tsx scripts/report-film-attribution.ts --window-days 90 --platform facebook_reels
 *   pnpm tsx scripts/report-film-attribution.ts --json > /tmp/attribution.json
 *   pnpm tsx scripts/report-film-attribution.ts --from-json /tmp/attribution-fixture.json
 *
 * `--from-json` reads { requests, queue, insights, store } from a file instead of the database, so the
 * report can be checked without production credentials - which is how its own tests run it.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import {
  DEFAULT_VIEW_PLATFORM,
  DEFAULT_WINDOW_DAYS,
  buildAttributionReport,
  type AttributionInsightRow,
  type AttributionQueueRow,
  type AttributionReport,
  type AttributionRequestRow,
  type AttributionStore,
} from "../src/features/videos/services/film-attribution";
import { supabaseServerAdminRequest } from "../src/lib/supabase/admin-rest";

const STORE_PATH = "src/features/videos/data/background-store.json";

function argValue(name: string): string | null {
  const index = process.argv.indexOf("--" + name);
  if (index === -1) return null;
  const value = process.argv[index + 1];
  return value && !value.startsWith("--") ? value : "";
}

function numericArg(name: string, fallback: number): number {
  const raw = argValue(name);
  if (raw === null) return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) throw new Error("--" + name + " must be a positive number, got " + JSON.stringify(raw));
  return parsed;
}

function loadStore(): AttributionStore | null {
  try {
    return JSON.parse(readFileSync(path.join(process.cwd(), STORE_PATH), "utf8")) as AttributionStore;
  } catch (error) {
    // A missing store is not fatal: the report still answers by family from the render's own record, and
    // says the scene and origin sections are empty because the store could not be read.
    console.warn("report-film-attribution: store not read (" + (error instanceof Error ? error.message : String(error)) + ")");
    return null;
  }
}

function chunk<T>(values: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let index = 0; index < values.length; index += size) chunks.push(values.slice(index, index + size));
  return chunks;
}

async function readFromDatabase(windowStart: string, platform: string): Promise<{
  requests: AttributionRequestRow[];
  queue: AttributionQueueRow[];
  insights: AttributionInsightRow[];
}> {
  // The queue first, because it decides which films are in the window. Fetching requests by their own
  // created_at would drop a film created before the window and published inside it - a re-render, or a
  // film held for a slot - and that film would then be counted as unattributed when its record exists.
  const queue = await supabaseServerAdminRequest<AttributionQueueRow[]>(
    "/rest/v1/social_publish_queue?select=id,content_id,content_type,status,published_at" +
      "&status=in.(published,partial)&or=(content_type.eq.video,content_type.eq.video_generation,content_type.like.*_video)&published_at=gte." +
      encodeURIComponent(windowStart) +
      "&order=published_at.desc&limit=5000",
  );
  const requestIds = [...new Set(queue.map((row) => row.content_id).filter((id): id is string => Boolean(id)))];
  const requests: AttributionRequestRow[] = [];
  for (const ids of chunk(requestIds, 60)) {
    const rows = await supabaseServerAdminRequest<AttributionRequestRow[]>(
      "/rest/v1/video_generation_requests?select=id,category,content&id=in.(" +
        ids.map((id) => encodeURIComponent(id)).join(",") +
        ")&limit=1000",
    );
    requests.push(...rows);
  }
  const queueIds = queue.map((row) => row.id).filter(Boolean);
  const insights: AttributionInsightRow[] = [];
  for (const ids of chunk(queueIds, 80)) {
    const rows = await supabaseServerAdminRequest<AttributionInsightRow[]>(
      "/rest/v1/social_post_insights?select=queue_id,platform,metrics,captured_at,status&platform=eq." +
        encodeURIComponent(platform) +
        "&queue_id=in.(" +
        ids.map((id) => encodeURIComponent(id)).join(",") +
        ")&limit=1000",
    );
    insights.push(...rows);
  }
  return { requests, queue, insights };
}

function column(value: string | number, width: number): string {
  return String(value).padEnd(width);
}

function groupLines(groups: AttributionReport["families"], minFilmsToRank: number, extra?: (key: string) => string): string[] {
  if (groups.length === 0) return ["  (nothing published in the window)"];
  return groups.map((group) => {
    const verdict = group.rankable ? "" : "too small to act on (" + group.measuredFilms + " of " + minFilmsToRank + ")";
    return (
      "  " +
      column(group.key, 30) +
      column(group.films + " films", 12) +
      column(group.measuredFilms + " measured", 14) +
      column("total " + group.totalViews, 14) +
      column("median " + group.medianViews, 14) +
      column("mean " + Math.round(group.meanViews), 12) +
      (extra ? column(extra(group.key), 10) : "") +
      verdict
    );
  });
}

function formatReport(report: AttributionReport): string {
  const lines: string[] = [];
  const coverage = report.coverage;
  lines.push("film attribution - " + report.generatedAt);
  lines.push(
    "window: published " +
      report.windowStart.slice(0, 10) +
      " to " +
      report.generatedAt.slice(0, 10) +
      " (" +
      report.windowDays +
      " days); a film counts once it is " +
      report.minFilmAgeDays +
      " days old",
  );
  lines.push("views: " + report.platform + ", never summed across platforms");
  lines.push("");
  lines.push("COVERAGE");
  lines.push("  published films in the window      " + coverage.publishedFilms);
  lines.push("  with a render attribution          " + coverage.attributedFilms);
  lines.push("  without one                        " + coverage.unattributedFilms);
  lines.push("  measured and old enough to compare " + coverage.measuredFilms);
  lines.push("  old enough but unmeasured          " + coverage.unmeasuredFilms);
  lines.push("  too young to compare               " + coverage.tooYoungFilms);
  if (coverage.unavailableFilms > 0) {
    lines.push("  not publicly playable              " + coverage.unavailableFilms);
  }
  lines.push("");
  lines.push("VERDICT");
  lines.push("  " + report.verdict);
  lines.push("");
  lines.push("FAMILY  (ranked only at " + report.minFilmsToRank + " measured films)");
  lines.push("  store holds: " + (report.storeFamilies.length ? report.storeFamilies.join(", ") : "no family recorded in the store"));
  lines.push(...groupLines(report.families, report.minFilmsToRank));
  lines.push("");
  lines.push("TOPIC");
  lines.push(...groupLines(report.topics, report.minFilmsToRank));
  lines.push("");
  lines.push("SCENE  (views per film that used the scene, not a share of them)");
  if (report.scenes.length === 0) lines.push("  (no attributed film used a scene the store still holds)");
  for (const scene of report.scenes) {
    const verdict = scene.rankable ? "" : "too small to act on (" + scene.measuredFilms + " of " + report.minFilmsToRank + ")";
    lines.push(
      "  " +
        column(scene.key, 30) +
        column(scene.films + " films", 12) +
        column(scene.measuredFilms + " measured", 14) +
        column("total " + scene.totalViews, 14) +
        column("median " + scene.medianViews, 14) +
        column(scene.kind ?? "?", 8) +
        column(scene.origin, 8) +
        verdict,
    );
  }
  lines.push("");
  lines.push("ORIGIN  (recipe-built scenes against committed files)");
  if (report.origins.length === 0) lines.push("  (no attributed film to compare)");
  else lines.push(...groupLines(report.origins, report.minFilmsToRank));
  return lines.join("\n");
}

async function main(): Promise<void> {
  const platform = argValue("platform") || DEFAULT_VIEW_PLATFORM;
  const windowDays = numericArg("window-days", DEFAULT_WINDOW_DAYS);
  const minAgeDays = numericArg("min-age-days", 3);
  const minFilmsToRank = numericArg("min-films", 5);
  const now = new Date();
  const windowStart = new Date(now.getTime() - windowDays * 24 * 60 * 60 * 1000).toISOString();

  const fixturePath = argValue("from-json");
  const source = fixturePath
    ? (JSON.parse(readFileSync(path.resolve(fixturePath), "utf8")) as {
        requests: AttributionRequestRow[];
        queue: AttributionQueueRow[];
        insights: AttributionInsightRow[];
        store?: AttributionStore | null;
      })
    : await readFromDatabase(windowStart, platform);

  const report = buildAttributionReport({
    requests: source.requests ?? [],
    queue: source.queue ?? [],
    insights: source.insights ?? [],
    store: "store" in source ? (source.store ?? null) : loadStore(),
    now,
    platform,
    windowDays,
    minAgeDays,
    minFilmsToRank,
  });

  if (process.argv.includes("--json")) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }

  const text = formatReport(report);
  console.log(text);
  const summaryPath = process.env.GITHUB_STEP_SUMMARY;
  if (summaryPath) {
    // The job summary is where a scheduled report is actually read; stdout is only the log.
    const fenced = ["```", text, "```", ""].join("\n");
    try {
      const { appendFileSync } = await import("node:fs");
      appendFileSync(summaryPath, fenced, "utf8");
    } catch (error) {
      console.warn("report-film-attribution: could not write the job summary (" + (error instanceof Error ? error.message : String(error)) + ")");
    }
  }
}

main().catch((error) => {
  console.error("film attribution report failed: " + (error instanceof Error ? error.message : String(error)));
  process.exitCode = 1;
});
