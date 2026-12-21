#!/usr/bin/env node
/**
 * Put the written episodes into the studio library.
 *
 * The scripts live as files under content/studio/series/, one per episode, because a 13-minute script
 * is something a person reads and edits in a document, not in a textarea. The library is the database,
 * because that is what the generate button and the publish queue read. This script is the one step
 * between them, and it is the only writer: nothing else in the repository inserts a series, a
 * scenario or an episode row.
 *
 * It is deliberately conservative, because the tables are in production and other lanes have rows in
 * them:
 *   - a series that already exists by slug is left exactly as it is (no update, no overwrite);
 *   - a character that already exists by its Arabic name is reused, never duplicated;
 *   - a scenario that already exists for the same part and episode is left alone and reported;
 *   - an episode row that exists is only completed (scenario_id and cast) when they are empty.
 *
 * Dry run by default: it prints what it would write and writes nothing. `--apply` writes.
 *
 *   node scripts/studio/seed-series-library.mjs
 *   node scripts/studio/seed-series-library.mjs --apply
 *
 * Needs SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY in the environment.
 */

import fs from "node:fs";
import path from "node:path";

const ROOT = path.join(process.cwd(), "content", "studio", "series");
const APPLY = process.argv.includes("--apply");

const URL_BASE = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/+$/, "");
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";

// The cast, spelled once. A character row is addressed by its Arabic name because that is what the
// character lane wrote and what a human reads; the slug is only for the URL.
const CHARACTER_SLUGS = {
  "نور": "nour", "فلفل": "filfil", "هدى": "hoda", "ستي زينب": "sitti-zeinab", "ياسين": "yaseen",
  "سيف": "seeif", "عم رجب": "am-ragab", "حسن": "hasan",
  "مريم": "maryam", "يوسف": "youssef", "سلمى": "salma", "كريم": "karim", "عم سيد": "am-sayed",
  "عم سالم": "am-salem", "حمادة": "hamada", "أم خليل": "om-khalil", "الحاج سليمان": "el-hag-suleiman",
  "مصطفى": "mostafa", "ليل": "layl",
};

function parseFile(file) {
  const raw = fs.readFileSync(file, "utf8");
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/u.exec(raw);
  if (!match) throw new Error(`${file}: no front matter block`);
  const meta = {};
  for (const line of match[1].split(/\r?\n/u)) {
    const at = line.indexOf(":");
    if (at === -1) continue;
    meta[line.slice(0, at).trim()] = line.slice(at + 1).trim();
  }
  for (const required of ["series_slug", "series_name_ar", "type_slug", "part_number", "episode_number", "title", "status"]) {
    if (!meta[required]) throw new Error(`${file}: missing ${required}`);
  }
  return {
    file: path.relative(process.cwd(), file),
    meta,
    body: match[2].trim(),
    characters: (meta.characters ?? "").split(",").map((name) => name.trim()).filter(Boolean),
  };
}

async function rest(pathname, init = {}) {
  if (!APPLY) return { skipped: true };
  const response = await fetch(`${URL_BASE}/rest/v1/${pathname}`, {
    ...init,
    headers: {
      apikey: KEY,
      Authorization: `Bearer ${KEY}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${init.method ?? "GET"} ${pathname} → ${response.status} ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}

const episodeFiles = fs.existsSync(ROOT)
  ? fs.readdirSync(ROOT).filter((name) => name.endsWith(".md")).sort().map((name) => parseFile(path.join(ROOT, name)))
  : [];

if (episodeFiles.length === 0) {
  console.error(`No episode files under ${path.relative(process.cwd(), ROOT)}`);
  process.exit(1);
}

if (APPLY && (!URL_BASE || !KEY)) {
  console.error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required with --apply.");
  process.exit(1);
}

console.log(`${APPLY ? "APPLY" : "DRY RUN"} — ${episodeFiles.length} episode file(s)\n`);

const seriesIds = new Map();

for (const entry of episodeFiles) {
  const { meta, characters } = entry;
  console.log(`— ${meta.series_name_ar} · ${meta.title} (${entry.file})`);

  // 1. The series. Existing rows are left alone: another lane may own the description.
  const existingSeries = await rest(
    `studio_series?slug=eq.${encodeURIComponent(meta.series_slug)}&select=id,name_ar,character_ids`,
  );
  let series = Array.isArray(existingSeries) ? existingSeries[0] : null;
  if (series) {
    console.log(`  series exists: ${series.name_ar} (${series.id}) — left as is`);
  } else {
    const created = await rest("studio_series?select=id", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({
        slug: meta.series_slug,
        name_ar: meta.series_name_ar,
        name_en: meta.series_name_en ?? null,
        type_slug: meta.type_slug,
        format: meta.format ?? "story",
        status: "active",
        metadata: {
          sourceKind: meta.source_kind ?? "invented",
          ...(meta.source_citation ? { sourceCitation: meta.source_citation } : {}),
          episodeOne: entry.file,
        },
      }),
    });
    series = Array.isArray(created) ? created[0] : null;
    console.log(`  series ${APPLY ? "created" : "would be created"}: ${meta.series_name_ar}`);
  }
  if (series?.id) seriesIds.set(meta.series_slug, series.id);
  const seriesId = series?.id ?? `(${meta.series_slug} id unknown in dry run)`;

  // 2. The cast, by Arabic name. A name that already has a row is reused.
  const found = [];
  for (const name of characters) {
    const rows = await rest(`studio_characters?name_ar=eq.${encodeURIComponent(name)}&select=id,name_ar`);
    const row = Array.isArray(rows) ? rows[0] : null;
    if (row) {
      found.push(row);
      continue;
    }
    const slug = CHARACTER_SLUGS[name] ?? `char-${meta.series_slug}-${found.length + 1}`;
    const created = await rest("studio_characters?select=id,name_ar", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ slug, name_ar: name }),
    });
    const made = Array.isArray(created) ? created[0] : { id: `(${slug} id unknown in dry run)`, name_ar: name };
    found.push(made);
    console.log(`  character ${APPLY ? "created" : "would be created"}: ${name} (${slug}) — no asset rows, so readiness reads incomplete until the drawings land`);
  }
  const characterIds = found.map((row) => row.id).filter((id) => !String(id).startsWith("("));

  if (series && Array.isArray(series.character_ids) && series.character_ids.length > 0) {
    console.log(`  series already declares ${series.character_ids.length} character(s) — left as is`);
  } else if (series && characterIds.length > 0) {
    await rest(`studio_series?id=eq.${series.id}`, {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ character_ids: characterIds }),
    });
    console.log(`  series cast ${APPLY ? "linked" : "would be linked"}: ${characters.join("، ")}`);
  }

  // 3. The scenario: the script itself, version 1, with the status the file declares.
  const existingScenario = await rest(
    `studio_scenarios?series_id=eq.${seriesId}&part_number=eq.${meta.part_number}&episode_number=eq.${meta.episode_number}&version=eq.1&select=id,status`,
  );
  let scenario = Array.isArray(existingScenario) ? existingScenario[0] : null;
  if (scenario) {
    console.log(`  scenario exists (${scenario.status}) — left as is`);
  } else {
    const created = await rest("studio_scenarios?select=id", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({
        series_id: seriesId,
        type_slug: meta.type_slug,
        part_number: Number(meta.part_number),
        episode_number: Number(meta.episode_number),
        title: meta.title,
        scenario_body: entry.body,
        status: meta.status,
        version: 1,
        source: "human",
        ...(meta.status === "approved" ? { approved_at: new Date().toISOString() } : {}),
        spec: {
          characters,
          sourceKind: meta.source_kind ?? "invented",
          ...(meta.source_citation ? { sourceCitation: meta.source_citation } : {}),
          durationTargetSeconds: Number(meta.duration_target_seconds ?? 0) || null,
          file: entry.file,
        },
      }),
    });
    scenario = Array.isArray(created) ? created[0] : null;
    console.log(`  scenario ${APPLY ? "written" : "would be written"}: «${meta.title}» (${meta.status})`);
  }

  // 4. The episode row: the registry entry that says this episode exists, its part, its script, its cast.
  const existingEpisode = await rest(
    `studio_episodes?series_id=eq.${seriesId}&part_number=eq.${meta.part_number}&episode_number=eq.${meta.episode_number}&select=id,status,scenario_id`,
  );
  const registered = Array.isArray(existingEpisode) ? existingEpisode[0] : null;
  if (registered) {
    if (!registered.scenario_id && scenario?.id) {
      await rest(`studio_episodes?id=eq.${registered.id}`, {
        method: "PATCH",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ scenario_id: scenario.id, character_ids: characterIds }),
      });
      console.log(`  episode exists (${registered.status}) — scenario and cast ${APPLY ? "completed" : "would be completed"}`);
    } else {
      console.log(`  episode exists (${registered.status}) — left as is`);
    }
  } else {
    await rest("studio_episodes?select=id", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({
        series_id: seriesId,
        scenario_id: scenario?.id ?? null,
        part_number: Number(meta.part_number),
        episode_number: Number(meta.episode_number),
        status: "scenario_ready",
        character_ids: characterIds,
      }),
    });
    console.log(`  episode ${APPLY ? "registered" : "would be registered"}: part ${meta.part_number}, episode ${meta.episode_number}`);
  }
  console.log("");
}

console.log(APPLY ? "Done." : "Nothing written. Re-run with --apply to write.");
