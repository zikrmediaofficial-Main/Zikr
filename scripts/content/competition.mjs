#!/usr/bin/env node
/**
 * Admin CLI for competitions stored as files.
 *
 *   node scripts/content/competition.mjs list
 *   node scripts/content/competition.mjs new --title "..." --starts 2026-12-10T09:00:00Z [--ends ...]
 *   node scripts/content/competition.mjs publish <slug>
 *   node scripts/content/competition.mjs unpublish <slug>
 *   node scripts/content/competition.mjs schedule <slug> --starts ... [--ends ...]
 *
 * A competition is invisible until `publish` runs, and invisible again outside
 * its start/end window.
 */
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const DIR = process.env.COMPETITIONS_DIR
  ? path.resolve(process.env.COMPETITIONS_DIR)
  : path.join(process.cwd(), "content", "competitions");

function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith("--")) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith("--")) {
        out[key] = next;
        i += 1;
      } else {
        out[key] = true;
      }
    } else {
      out._.push(arg);
    }
  }
  return out;
}

function iso(value, field) {
  if (value === undefined) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error(`${field} is not a valid date: ${value}`);
  return date.toISOString();
}

function slugify(title) {
  return title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60) || `competition-${Date.now()}`;
}

async function loadAll() {
  await mkdir(DIR, { recursive: true });
  const entries = await readdir(DIR, { withFileTypes: true, recursive: true });
  const files = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
    .map((entry) => path.relative(DIR, path.join(entry.parentPath ?? entry.path, entry.name)))
    // data/ holds inputs (such as the seerah stage list), not competitions.
    .filter((file) => !file.startsWith("data" + path.sep));
  const rows = [];
  for (const file of files) {
    const raw = JSON.parse(await readFile(path.join(DIR, file), "utf8"));
    if (Array.isArray(raw)) {
      raw.forEach((data, index) => {
        if (data && typeof data.slug === "string") rows.push({ file, raw, index, data });
      });
    } else if (raw && typeof raw.slug === "string") {
      rows.push({ file, raw, index: null, data: raw });
    }
  }
  return rows;
}

async function findOne(slug) {
  const rows = await loadAll();
  const hit = rows.find((row) => row.data.slug === slug);
  if (!hit) throw new Error(`no competition with slug "${slug}" in ${DIR}`);
  return hit;
}

async function save(hit) {
  if (hit.index === null) {
    await writeFile(path.join(DIR, hit.file), `${JSON.stringify(hit.data, null, 2)}\n`, "utf8");
    return;
  }
  hit.raw[hit.index] = hit.data;
  await writeFile(path.join(DIR, hit.file), `${JSON.stringify(hit.raw, null, 2)}\n`, "utf8");
}

function status(row, now = new Date()) {
  const { data } = row;
  if (data.published !== true) return "draft";
  const start = data.starts_at ? new Date(data.starts_at) : null;
  const end = data.ends_at ? new Date(data.ends_at) : null;
  if (start && now < start) return "scheduled";
  if (end && now >= end) return "ended";
  return "live";
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const command = args._[0];

  if (command === "list") {
    const rows = await loadAll();
    if (!rows.length) {
      console.log(`No competitions in ${DIR}`);
      return;
    }
    for (const row of rows) {
      console.log(`${status(row).padEnd(9)} ${row.data.slug.padEnd(32)} ${row.data.starts_at ?? "-"} -> ${row.data.ends_at ?? "-"}`);
    }
    const counts = rows.reduce((acc, row) => {
      acc[status(row)] = (acc[status(row)] ?? 0) + 1;
      return acc;
    }, {});
    console.log(`\ntotal ${rows.length} · ${Object.entries(counts).map(([key, value]) => `${key} ${value}`).join(" · ")}`);
    return;
  }

  if (command === "new") {
    if (!args.title) throw new Error("--title is required");
    const starts = iso(args.starts, "--starts");
    const ends = iso(args.ends, "--ends");
    if (starts && ends && new Date(ends) <= new Date(starts)) throw new Error("--ends must be after --starts");
    const slug = args.slug || slugify(args.title);
    await mkdir(DIR, { recursive: true });
    const record = {
      id: args.id || `comp-${slug}`,
      slug,
      title: args.title,
      description: args.description || null,
      prize: args.prize || null,
      rules: args.rules || null,
      imageUrl: args.image || null,
      starts_at: starts,
      ends_at: ends,
      published: false,
    };
    await writeFile(path.join(DIR, `${slug}.json`), `${JSON.stringify(record, null, 2)}\n`, "utf8");
    console.log(`created draft ${slug} (hidden until published)`);
    return;
  }

  if (command === "publish" || command === "unpublish") {
    const slug = args._[1];
    if (!slug) throw new Error("slug is required");
    const hit = await findOne(slug);
    hit.data.published = command === "publish";
    await save(hit);
    console.log(`${slug} is now ${hit.data.published ? status(hit) : "draft"}`);
    return;
  }

  if (command === "schedule") {
    const slug = args._[1];
    if (!slug) throw new Error("slug is required");
    const hit = await findOne(slug);
    const starts = iso(args.starts, "--starts");
    const ends = iso(args.ends, "--ends");
    if (starts) hit.data.starts_at = starts;
    if (ends) hit.data.ends_at = ends;
    if (hit.data.starts_at && hit.data.ends_at && new Date(hit.data.ends_at) <= new Date(hit.data.starts_at)) {
      throw new Error("end date must be after the start date");
    }
    await save(hit);
    console.log(`${slug} window: ${hit.data.starts_at ?? "-"} -> ${hit.data.ends_at ?? "-"} (${status(hit)})`);
    return;
  }

  console.log("usage: competition.mjs list | new | publish <slug> | unpublish <slug> | schedule <slug> --starts --ends");
  process.exitCode = 1;
}

main().catch((error) => {
  console.error(`error: ${error.message}`);
  process.exitCode = 1;
});
