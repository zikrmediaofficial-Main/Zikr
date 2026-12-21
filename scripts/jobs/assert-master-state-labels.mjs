#!/usr/bin/env node
/**
 * Every row that points at Cloudinary says whether the master is still there.
 *
 * On 2026-12-21 the history tables were labelled: every distinct Cloudinary URL was probed, 202 of
 * 432 returned 404, and 270 rows got masterState "gone" or "alive" with a timestamp. That was true
 * when it was written and it can stop being true without anyone touching it - the retention job
 * deletes masters nightly, and any pipeline that rewrites metadata or content wholesale drops the
 * keys.
 *
 * A flag that thins out silently is worse than no flag, because a count built on it looks stable.
 * So this asserts the label exists on every row that needs one and fails naming the rows that do
 * not, rather than reporting a number.
 *
 * It reads the rows and filters here rather than asking the database to filter on a jsonb path: the
 * check has to be right more than it has to be clever, and a query-syntax difference that turned
 * this red every night would train everyone to ignore it.
 *
 * Runs in the nightly master-retention workflow, after the purge, so a row that lost its label is
 * found the night it happens.
 */
/**
 * The filter, as a function, so its failing branch can be exercised with a fixture instead of
 * waiting for a real unlabelled row to appear in production. A check whose failure has never been
 * seen is a check nobody knows the behaviour of.
 */
export function findUnlabelled(rows) {
  return rows.filter((row) => !row || typeof row.masterState !== "string" || row.masterState.trim() === "");
}

export const TARGETS = [
  { table: "social_publish_queue", column: "video_url", statePath: "metadata" },
  { table: "social_publish_queue", column: "image_url", statePath: "metadata" },
  { table: "video_generation_requests", column: "video_url", statePath: "content" },
  { table: "video_generation_requests", column: "thumbnail_url", statePath: "content" },
];

async function rowsPointingAtCloudinary(table, column, statePath, supaUrl, key) {
  const pageSize = 1000;
  const collected = [];
  for (let offset = 0; ; offset += pageSize) {
    const query = new URLSearchParams();
    query.set("select", `id,${statePath}->>masterState`);
    query.set(column, "ilike.*res.cloudinary.com*");
    query.set("order", "id");
    const response = await fetch(`${supaUrl}/rest/v1/${table}?${query.toString()}`, {
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        Range: `${offset}-${offset + pageSize - 1}`,
        "Range-Unit": "items",
      },
    });
    if (!response.ok) {
      throw new Error(`${table}.${column}: the read answered HTTP ${response.status} ${await response.text()}`);
    }
    const page = await response.json();
    collected.push(...page);
    if (page.length < pageSize) break;
  }
  return collected;
}

export async function main(env = process.env, log = console) {
  const supaUrl = (env.SUPABASE_URL ?? "").replace(/\/$/, "");
  const key = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SERVICE_KEY || "";
  if (!supaUrl || !key) {
    log.error("::error::assert-master-state-labels: SUPABASE_URL and a service key are required; this check cannot run, which is not the same as passing");
    return 1;
  }

  let problems = 0;
for (const target of TARGETS) {
  try {
    const rows = await rowsPointingAtCloudinary(target.table, target.column, target.statePath, supaUrl, key);
    const unlabelled = findUnlabelled(rows);
    if (unlabelled.length > 0) {
      problems += unlabelled.length;
      log.error(`::error::${target.table}.${target.column}: ${unlabelled.length} of ${rows.length} row(s) point at Cloudinary and carry no ${target.statePath}.masterState`);
      log.error(`  ids: ${unlabelled.slice(0, 25).map((row) => row.id).join(", ")}`);
    } else {
      log.log(`${target.table}.${target.column}: ${rows.length} Cloudinary pointer(s), every one labelled`);
    }
  } catch (error) {
    problems += 1;
    log.error(`::error::${error instanceof Error ? error.message : String(error)}`);
  }
}

  if (problems > 0) {
    log.error(`assert-master-state-labels: ${problems} row(s) or read(s) failed. A pointer with no state is a pointer nobody has checked.`);
    return 1;
  }
  log.log("assert-master-state-labels: every Cloudinary pointer in the history tables says whether its master is still there");
  return 0;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  process.exitCode = await main();
}
