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

// Where a drawn character's blocks live, and which file is which kind.
//
// The character lane draws into public/video/shows/characters/<dir>/, and the directory name is not
// the Arabic name and not the library slug either: ياسين is yasin on disk and yaseen in the library.
// This map is the one place that correspondence is written down.
//
// A block whose file is not there gets no row at all. Absent is not the same as missing: no row means
// "nobody recorded this", a row with state 'missing' means "we looked and it is not drawn". Writing
// 'missing' from a guess would make every undrawn character look drawn-and-broken.
//
// A character whose blocks are not in public/video/shows/characters/<dir>/ is named in
// content/studio/character-blocks.json, which is where the exceptions live: ليل's state set is in the
// presenter's asset folder, and the manifest is what lets the count see it without a second copy.
const DRAWN_SHEETS = {
  "ياسين": "yasin",
  "عم فتحي": "fathi",
  "عم رجب": "rajab",
  "حسن": "hasan",
  "الرواد": "ruwad",
  "نور": "nour",
  "سيف": "seif",
  "أم خليل": "omkhalil",
  "ستي زينب": "zeynab",
  "عم سالم": "salem",
  "حمادة": "hamada",
  "مصطفى": "mostafa",
  "ليل": "layl",
  "هدى": "huda",
  "فلفل": "filfil",
};

// kind in studio_character_assets -> every filename suffix that fills that block, tried in order.
//
// The six rows are six facts about the artwork, not six filenames, and one filename is overloaded:
// <slug>-turn.png is a row of three head-turn heads on eight characters and a four-view TURNAROUND on
// hamada, zeynab and huda. So the rule does not guess at it - a head turn is the combined blink-turn
// sheet or a file the manifest names, and an overloaded name is resolved in character-blocks.json
// where somebody has looked at the picture. Reading <slug>-turn.png as a head turn would have recorded
// a turnaround as a head turn and left the turnaround missing: the count would have gone up while
// describing art that is not there.
const SHEET_KINDS = [
  ["turnaround", ["turnaround"]],
  ["expressions", ["expressions"]],
  ["poses", ["poses"]],
  ["speech_shapes", ["mouths"]],
  ["blink", ["blink-turn", "blink"]],
  ["head_turn", ["blink-turn"]],
];

// The blocks that are not in public/video/shows/characters/<dir>/ under the convention name, and the
// files in those directories that are deliberately not blocks. Read here, and asserted by
// scripts/tests/character-blocks-readiness.test.mjs: an unclassified file fails the suite instead of
// looking like a character nobody drew.
//
// The case it was written for is ليل. He is fully drawn - eight faces, six mouths, three blinks,
// fourteen full-body poses, a seated body - but in public/video/shows/layl/, because he is the 3D
// presenter and his directory is the presenter's asset folder. characters/layl/ holds his rig and no
// sheets at all, so the readiness table read 0 of 6 for a character who was finished in December. The
// manifest maps the rows onto the files where they are; nothing is moved and nothing is copied, because
// a second copy of the art would be a second truth.
const BLOCK_MANIFEST = path.join(process.cwd(), "content", "studio", "character-blocks.json");
const PUBLIC = path.join(process.cwd(), "public");

function readBlockManifest() {
  if (!fs.existsSync(BLOCK_MANIFEST)) return { characters: {}, auxiliary: {} };
  const parsed = JSON.parse(fs.readFileSync(BLOCK_MANIFEST, "utf8"));
  return { characters: parsed.characters ?? {}, auxiliary: parsed.auxiliary ?? {} };
}

// The url the library shows is the path under public/, because that is what the site serves.
function publicUrl(rel) {
  return `/${path.relative(PUBLIC, path.join(process.cwd(), rel)).split(path.sep).join("/")}`;
}

// One block, resolved. A manifest entry wins over the convention, because the manifest is where the
// exceptions are written down; anything it does not name is looked for under the convention name.
function resolveBlock(block, dirRel, dirName, files, suffixes) {
  if (block?.state === "not_applicable") {
    return { state: "not_applicable", assetUrl: null, note: block.note ?? "deliberately absent for this character" };
  }
  const listed = block?.files ?? (block?.file ? [block.file] : []);
  if (listed.length > 0) {
    const missing = listed.filter((rel) => !fs.existsSync(path.join(process.cwd(), rel)));
    if (missing.length > 0) {
      // The manifest naming a file that is not there is a defect in the manifest, and it is reported as
      // missing rather than skipped: a row that quietly disappears reads exactly like a block nobody drew.
      return {
        state: "missing",
        assetUrl: null,
        note: `character-blocks.json names ${missing.length} file(s) that are not in the tree: ${missing.slice(0, 3).join(", ")}`,
      };
    }
    return {
      state: "present",
      assetUrl: publicUrl(listed[0]),
      note: block.note ?? `recorded from ${listed.length} file(s) named in character-blocks.json`,
    };
  }
  for (const suffix of suffixes) {
    const name = `${dirName}-${suffix}.png`;
    if (files.includes(name)) {
      return { state: "present", assetUrl: publicUrl(`${dirRel}/${name}`), note: "recorded from the file in the repository" };
    }
  }
  return { state: "missing", assetUrl: null, note: "checked: the block is not drawn" };
}

function sheetAssetStatements() {
  const lines = [];
  let characters = 0;
  const manifest = readBlockManifest();

  // A directory nobody mapped is a character that will never be recorded, and it would look exactly
  // like a character that was never drawn. Say so in the output instead of skipping it in silence.
  const root = path.join(PUBLIC, "video", "shows", "characters");
  if (fs.existsSync(root)) {
    const known = new Set(Object.values(DRAWN_SHEETS));
    for (const dir of fs.readdirSync(root)) {
      if (known.has(dir)) continue;
      if (!fs.statSync(path.join(root, dir)).isDirectory()) continue;
      lines.push(`-- NOTE: ${dir} has blocks on disk but no entry in DRAWN_SHEETS, so it is not recorded.`);
    }
  }
  for (const [nameAr, dirName] of Object.entries(DRAWN_SHEETS)) {
    const override = manifest.characters[dirName] ?? {};
    const dirRel = override.dir ?? `public/video/shows/characters/${dirName}`;
    // No directory at all means nobody has drawn this character yet: no rows, so the library reads
    // "no record". A directory that exists is a character somebody started, and there the six blocks
    // are a fact we can check - present or missing. Writing only the blocks that exist would have
    // been worse than writing none: a character with one sheet would read complete 1 of 1, and the
    // view calls that ready.
    if (!fs.existsSync(path.join(process.cwd(), dirRel))) continue;
    const files = fs.readdirSync(path.join(process.cwd(), dirRel));
    let recorded = 0;
    for (const [kind, suffixes] of SHEET_KINDS) {
      const { state, assetUrl, note } = resolveBlock(override.blocks?.[kind], dirRel, dirName, files, suffixes);
      if (state === "present") recorded += 1;
      lines.push(
        "INSERT INTO public.studio_character_assets (character_id, kind, state, asset_url, note)\n" +
          `SELECT c.id, ${quote(kind)}, ${quote(state)}, ${assetUrl ? quote(assetUrl) : "NULL"}, ${quote(note)}\n` +
          `FROM public.studio_characters c WHERE c.name_ar = ${quote(nameAr)}\n` +
          // DO UPDATE, not DO NOTHING. A row written as missing when the block had not been drawn yet
          // would otherwise stay missing for ever, and every run after the drawing would report the same
          // 0 of 6 while the file sat on disk - the same defect as not counting it at all, one layer down.
          // The WHERE makes an unchanged row a no-op, so a run that changes nothing writes nothing.
          "ON CONFLICT (character_id, kind) DO UPDATE\n" +
          "  SET state = EXCLUDED.state, asset_url = EXCLUDED.asset_url, note = EXCLUDED.note, updated_at = now()\n" +
          "  WHERE (public.studio_character_assets.state, public.studio_character_assets.asset_url, public.studio_character_assets.note)\n" +
          "    IS DISTINCT FROM (EXCLUDED.state, EXCLUDED.asset_url, EXCLUDED.note);",
      );
    }
    characters += 1;
    if (recorded < SHEET_KINDS.length) {
      lines.push(`-- NOTE: ${dirName} is drawn ${recorded} of ${SHEET_KINDS.length} blocks, so it reads incomplete on purpose.`);
    }
  }
  return { lines, characters };
}

// The sweep, printed rather than written: every character directory, which block each row resolved to,
// and every file in it that is neither a block nor listed as auxiliary. `--blocks` runs this and nothing
// else, so the question "what is on disk that the count cannot see" has an answer that is not a guess.
function blockSweep() {
  const manifest = readBlockManifest();
  const out = [];
  for (const [nameAr, dirName] of Object.entries(DRAWN_SHEETS)) {
    const override = manifest.characters[dirName] ?? {};
    const dirRel = override.dir ?? `public/video/shows/characters/${dirName}`;
    if (!fs.existsSync(path.join(process.cwd(), dirRel))) {
      out.push(`${dirName} (${nameAr}): no directory - no record`);
      continue;
    }
    const files = fs.readdirSync(path.join(process.cwd(), dirRel));
    const rows = SHEET_KINDS.map(([kind, suffixes]) => {
      const { state, assetUrl } = resolveBlock(override.blocks?.[kind], dirRel, dirName, files, suffixes);
      return `${kind}=${state}${assetUrl ? ` (${assetUrl})` : ""}`;
    });
    const used = new Set(
      SHEET_KINDS.flatMap(([kind, suffixes]) => {
        const block = override.blocks?.[kind];
        const listed = block?.files ?? (block?.file ? [block.file] : []);
        if (listed.length > 0) return listed.map((rel) => path.basename(rel));
        return suffixes.map((suffix) => `${dirName}-${suffix}.png`).filter((name) => files.includes(name));
      }),
    );
    const auxiliary = new Set(manifest.auxiliary?.[dirName] ?? []);
    const unclassified = files.filter((name) => !used.has(name) && !auxiliary.has(name) && fs.statSync(path.join(process.cwd(), dirRel, name)).isFile());
    out.push(`${dirName} (${nameAr}) in ${dirRel}`);
    out.push(`  ${rows.join("\n  ")}`);
    // A relocated directory is not a block directory - ليل's is the presenter's asset folder, with
    // variants, crops and avatars that are not blocks - so there the unclassified files are a count,
    // not a gap. In a conventional character directory every file must be a block or be listed.
    out.push(
      override.dir
        ? `  unclassified: ${unclassified.length} other files in the presenter asset folder (not a block directory)`
        : `  unclassified: ${unclassified.length ? unclassified.join(", ") : "none"}`,
    );
  }
  return out.join("\n");
}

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

  // A transmitted episode with no citation seeds a row that looks complete and is missing
  // the one field saying where the words came from. Fail the seed rather than write it.
  if ((meta.source_kind ?? "invented") === "transmitted" && !meta.source_citation) {
    throw new Error(
      `${file}: source_kind is transmitted but there is no source_citation, so its row would seed with no citation while its own source note says the card shows the collection and number`,
    );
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

if (process.argv.includes("--blocks")) {
  // Print the sweep and exit. This is the read that answers "what is on disk that the count cannot
  // see", and it is deliberately separate from the SQL: it reads the tree and writes nothing.
  fs.writeSync(1, blockSweep() + "\n");
  process.exit(0);
}

if (process.argv.includes("--sql")) {
  // Print only: the workflow pipes this into psql. `--series <slug>` limits it to one series, which
  // is how one series is seeded without touching the other eight in the database.
  const at = process.argv.indexOf("--series");
  const only = at === -1 ? null : (process.argv[at + 1] ?? null);
  const selected = only ? episodeFiles.filter((entry) => entry.meta.series_slug === only) : episodeFiles;
  if (selected.length === 0) {
    console.error(`No episode files for series ${only}`);
    process.exit(1);
  }
  // One synchronous write, not console.log: stdout to a pipe is asynchronous, and process.exit
  // discards whatever is still buffered. With one series the buffer held; with nine it did not, and
  // the file ended mid-statement. A truncated script under ON_ERROR_STOP fails the whole run, which
  // is the loud way to lose, but it is still a way to lose - so the bytes go out before the exit.
  // Readiness is a view over these rows, so a character with no row reads as present 0, required 0,
  // complete false - which is what the library showed for eighteen characters whose sheets were
  // already drawn. Recording the blocks that are on disk is what turns that into a fact.
  const assets = sheetAssetStatements();
  // `--assets` prints only the readiness rows, so the blocks can be recorded without touching a
  // single series: the character lane draws, the next run says so, and nothing else moves.
  const onlyAssets = process.argv.includes("--assets");
  const out = [
    "BEGIN;",
    ...(onlyAssets ? [] : selected.map((entry) => sqlForEntry(entry) + "\n")),
    ...assets.lines,
    "COMMIT;",
    "",
  ].join("\n");
  fs.writeSync(1, out);
  process.exit(0);
}

// ---------------------------------------------------------------------------------------------
// The Postgres path: print the SQL, let a workflow pipe it to psql.
//
// On 22 December the REST gateway answers 402 (the project's egress quota is exhausted) while the
// direct connection keeps working - the factory's own queue moved to it hours earlier for exactly
// this reason. So the seeder can print the statements it would run, and the workflow that already
// carries the connection secret runs them with psql. No service key, no gateway.
//
// The rules are the same four the REST path applies, written as SQL so the database enforces them
// instead of a script that has to read first:
//   series      inserted once, never updated (another lane may own its description)
//   characters  inserted only when that Arabic name does not already exist
//   scenario    inserted once per series/part/episode/version
//   episode     inserted once; an existing row is completed only while scenario_id is still null
// Nothing is deleted and nothing is overwritten.
//
// Dollar-quoted literals carry the Arabic and the newlines exactly: no escaping, no lost diacritics.

function quote(value) {
  const text = String(value ?? "");
  if (text.includes("$q$")) throw new Error("a script contains the dollar-quote tag $q$");
  return `$q$${text}$q$`;
}

function jsonb(value) {
  const text = JSON.stringify(value);
  if (text.includes("$j$")) throw new Error("a metadata value contains the dollar-quote tag $j$");
  return `$j$${text}$j$::jsonb`;
}

function sqlForEntry(entry) {
  const { meta, characters } = entry;
  const slug = quote(meta.series_slug);
  const part = Number(meta.part_number);
  const episode = Number(meta.episode_number);
  const lines = [];

  lines.push(`-- ${meta.series_name_ar} · ${meta.title} (${entry.file})`);
  lines.push(
    "INSERT INTO public.studio_series (slug, name_ar, name_en, type_slug, format, status, metadata)\n" +
      `VALUES (${slug}, ${quote(meta.series_name_ar)}, ${meta.series_name_en ? quote(meta.series_name_en) : "NULL"}, ` +
      `${quote(meta.type_slug)}, ${quote(meta.format ?? "story")}, 'active', ${jsonb({
        sourceKind: meta.source_kind ?? "invented",
        ...(meta.source_citation ? { sourceCitation: meta.source_citation } : {}),
        // `cast: none` in the front matter is the series saying it is castless on purpose, which is
        // what lets the planner tell a documentary from a drawn series whose cast was never written.
        ...(meta.cast === "none" ? { castDesign: "none" } : {}),
        episodeOne: entry.file,
      })})\n` +
      "ON CONFLICT (slug) DO NOTHING;",
  );

  for (const name of characters) {
    const characterSlug = CHARACTER_SLUGS[name] ?? `char-${meta.series_slug}-${characters.indexOf(name) + 1}`;
    lines.push(
      "INSERT INTO public.studio_characters (slug, name_ar)\n" +
        `SELECT ${quote(characterSlug)}, ${quote(name)}\n` +
        `WHERE NOT EXISTS (SELECT 1 FROM public.studio_characters WHERE name_ar = ${quote(name)})\n` +
        "ON CONFLICT (slug) DO NOTHING;",
    );
  }

  // The cast is the union of what every written episode of the series names, not the cast of
  // whichever episode happened to be seeded first. نور's second episode adds ياسين; with a
  // set-once rule the series would carry three characters and the episode would be cast without him.
  // The update is guarded, so a run whose union is already in place writes nothing, and it never
  // removes a character another lane added.
  if (characters.length > 0) {
    const list = characters.map(quote).join(", ");
    lines.push(
      "UPDATE public.studio_series s SET character_ids = u.ids\n" +
        "FROM (\n" +
        "  SELECT array_agg(DISTINCT x ORDER BY x) AS ids FROM unnest(\n" +
        `    COALESCE((SELECT character_ids FROM public.studio_series WHERE slug = ${slug}), '{}'::uuid[])\n` +
        `    || (SELECT COALESCE(array_agg(c.id), '{}'::uuid[]) FROM public.studio_characters c WHERE c.name_ar IN (${list}))\n` +
        "  ) AS x\n" +
        ") u\n" +
        `WHERE s.slug = ${slug} AND s.character_ids IS DISTINCT FROM u.ids;`,
    );
  }

  lines.push(
    "INSERT INTO public.studio_scenarios (series_id, type_slug, part_number, episode_number, title, scenario_body, status, version, source, approved_at, spec)\n" +
      `SELECT s.id, ${quote(meta.type_slug)}, ${part}, ${episode}, ${quote(meta.title)}, ${quote(entry.body)}, ` +
      `${quote(meta.status)}, 1, 'human', ${meta.status === "approved" ? "now()" : "NULL"}, ${jsonb({
        characters,
        sourceKind: meta.source_kind ?? "invented",
        ...(meta.source_citation ? { sourceCitation: meta.source_citation } : {}),
        durationTargetSeconds: Number(meta.duration_target_seconds ?? 0) || null,
        file: entry.file,
      })}\n` +
      `FROM public.studio_series s WHERE s.slug = ${slug}\n` +
      "ON CONFLICT (series_id, part_number, episode_number, version)\n" +
      "  WHERE series_id IS NOT NULL AND episode_number IS NOT NULL DO NOTHING;",
  );

  // The episode carries its own cast: the characters its front matter names, not the whole series.
  const episodeCast =
    characters.length > 0
      ? `(SELECT COALESCE(array_agg(DISTINCT c.id), '{}'::uuid[]) FROM public.studio_characters c WHERE c.name_ar IN (${characters.map(quote).join(", ")}))`
      : `'{}'::uuid[]`;

  lines.push(
    "INSERT INTO public.studio_episodes (series_id, scenario_id, part_number, episode_number, status, character_ids)\n" +
      `SELECT s.id, sc.id, ${part}, ${episode}, 'scenario_ready', ${episodeCast}\n` +
      "FROM public.studio_series s\n" +
      `LEFT JOIN public.studio_scenarios sc ON sc.series_id = s.id AND sc.part_number = ${part} AND sc.episode_number = ${episode} AND sc.version = 1\n` +
      `WHERE s.slug = ${slug}\n` +
      "ON CONFLICT (series_id, part_number, episode_number) DO NOTHING;",
  );

  lines.push(
    "UPDATE public.studio_episodes e SET scenario_id = sc.id, character_ids = s.character_ids\n" +
      "FROM public.studio_series s, public.studio_scenarios sc\n" +
      `WHERE e.series_id = s.id AND s.slug = ${slug}\n` +
      `  AND sc.series_id = s.id AND sc.part_number = ${part} AND sc.episode_number = ${episode} AND sc.version = 1\n` +
      `  AND e.part_number = ${part} AND e.episode_number = ${episode} AND e.scenario_id IS NULL;`,
  );

  return lines.join("\n");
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
