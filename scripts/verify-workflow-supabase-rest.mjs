#!/usr/bin/env node
/**
 * Every Supabase REST path mentioned in a workflow must be an explicit, reasoned exception.
 *
 * The workflow guard checks the YAML text, including comments and JSON payloads. That keeps a
 * direct URL from slipping into a shell block, but it also means explanatory comments and a
 * PostgREST-shaped request sent to the internal queue gateway need their own allowlist entries.
 * Each exception is pinned to one file and one exact path and must match exactly once.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const DEFAULT_WORKFLOW_DIR = ".github/workflows";
const REST_PATH = /\/rest\/v1(?:\/[^\s"'`\\]*)?/g;

const ALLOWLIST = [
  {
    file: "deploy-cloudflare.yml",
    path: "/rest/v1/video_generation_requests?select=id&limit=1",
    reason:
      "This is a PostgREST-shaped path carried as data to the internal /api/internal/queue auth probe; the request itself is not sent to Supabase.",
  },
  {
    file: "generate-ai-video.yml",
    path: "/rest/v1",
    reason:
      "This is explanatory text about the retired gateway probe; the workflow's database check now uses psql.",
  },
  {
    file: "publish-stall-guard.yml",
    path: "/rest/v1",
    reason:
      "This is explanatory text about the retired gateway path; the queue read now uses the configured Postgres backend.",
  },
  {
    file: "video-publish-scheduler.yml",
    path: "/rest/v1",
    reason:
      "This is explanatory text about the retired gateway path; the queue read now uses QUEUE_BACKEND=postgres over SUPABASE_DB_URL, and the literal names the failure the switch avoids.",
  },
  {
    file: "translate-generated-article-drafts.yml",
    path: "/rest/v1/articles?select=id&published=eq.false&metadata->>automation=eq.written-content-v2&category_id=not.is.null&or=(title_en.is.null,title_en.eq.,summary_en.is.null,summary_en.eq.,content_en.is.null,content_en.eq.,content_en.eq.Original%20Arabic%20editorial%20article%20prepared%20for%20Zikr.)&limit=1",
    reason:
      "Bounded hourly preflight with the service-role key that only asks whether one classified, categorised, unpublished written-content-v2 draft still needs English before the translation batch starts; no row content is read or published by this probe.",
  },
];

function inspect(workflowDir) {
  if (!existsSync(workflowDir)) {
    return { errors: [`${workflowDir} does not exist, so this guard verified nothing`], checked: 0, approved: 0 };
  }

  const files = readdirSync(workflowDir)
    .filter((name) => /\.ya?ml$/i.test(name))
    .sort();
  if (files.length === 0) {
    return { errors: [`${workflowDir} has no workflow files, so this guard verified nothing`], checked: 0, approved: 0 };
  }

  const hits = [];
  const contentByFile = new Map();
  for (const file of files) {
    const text = readFileSync(join(workflowDir, file), "utf8");
    contentByFile.set(file, text);
    for (const match of text.matchAll(REST_PATH)) {
      hits.push({
        file,
        path: match[0],
        line: text.slice(0, match.index).split(/\r?\n/).length,
      });
    }
  }

  const errors = [];
  const used = new Set();
  const keys = new Set();
  for (const entry of ALLOWLIST) {
    const key = `${entry.file}\0${entry.path}`;
    if (keys.has(key)) errors.push(`duplicate allowlist entry for ${entry.file} ${entry.path}`);
    keys.add(key);

    if (!entry.reason || !entry.reason.trim()) {
      errors.push(`allowlist entry for ${entry.file} ${entry.path} has no reason`);
    }

    const text = contentByFile.get(entry.file);
    if (text === undefined) {
      errors.push(`allowlist entry names missing workflow ${entry.file}`);
      continue;
    }
    const matched = hits.filter((hit) => hit.file === entry.file && hit.path === entry.path);
    if (matched.length !== 1) {
      errors.push(
        `allowlist entry ${entry.file} ${entry.path} matched ${matched.length} workflow occurrences; expected exactly one`,
      );
      continue;
    }
    used.add(key);
  }

  for (const hit of hits) {
    const key = `${hit.file}\0${hit.path}`;
    const entry = ALLOWLIST.find((candidate) => candidate.file === hit.file && candidate.path === hit.path);
    if (!entry) {
      errors.push(`${hit.file}:${hit.line}: unallowlisted Supabase REST path ${hit.path}`);
      continue;
    }
    if (!used.has(key)) {
      errors.push(`${hit.file}:${hit.line}: allowlist entry did not validate this REST path`);
    }
  }

  return { errors, checked: files.length, approved: used.size };
}

const result = inspect(process.argv[2] ?? DEFAULT_WORKFLOW_DIR);
console.log(
  `workflow Supabase REST guard: inspected ${result.checked} workflow files; ` +
    `${result.approved} reasoned exception(s) matched`,
);
for (const error of result.errors) console.error(`  ${error}`);
if (result.errors.length > 0) {
  console.error(`workflow Supabase REST guard FAILED: ${result.errors.length} issue(s).`);
  process.exit(1);
}
console.log("workflow Supabase REST guard passed.");

export { inspect };
