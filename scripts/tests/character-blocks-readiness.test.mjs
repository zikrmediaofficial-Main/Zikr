import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

// The readiness count has to describe the artwork, not the filenames somebody happened to choose.
//
// Three defects, all found on 22 December by comparing the tree against the database instead of
// trusting either one:
//
//   1. ليل read 0 of 6 while fully drawn. His state set - eight faces, six mouths, three blinks,
//      fourteen full-body poses - lives in public/video/shows/layl/, because he is the 3D presenter
//      and that is the presenter's asset folder. characters/layl/ holds his rig and no sheets at all,
//      so the seeder found nothing and the library said a finished character was undrawn.
//   2. حمادة and ستي زينب read 0 of 6 with a drawn block on disk each (hamada-turn.png,
//      zeynab-turn.png), because the seeder only knew the combined blink-turn sheet. A count that
//      cannot see drawn work sends somebody back to draw it again.
//   3. Every row was written ON CONFLICT DO NOTHING, so a row recorded as missing before the block
//      was drawn could never become present. The fix would have been a no-op on exactly the rows it
//      was written for, and the second run would have reported the same 0 of 6.
//
// These assertions read the SQL the seeder prints, because that SQL is what reaches production. A
// count that is right in the script and wrong in the database is the defect, not the fix.

const sql = execFileSync(process.execPath, ["scripts/studio/seed-series-library.mjs", "--sql", "--assets"], {
  encoding: "utf8",
  maxBuffer: 64 * 1024 * 1024,
});

// INSERT ... SELECT c.id, $q$kind$q$, $q$state$q$, $q$url$q$|NULL, $q$note$q$
//   FROM public.studio_characters c WHERE c.name_ar = $q$name$q$
const ROW =
  /SELECT c\.id, \$q\$([a-z_]+)\$q\$, \$q\$([a-z_]+)\$q\$, (?:\$q\$([^$]*)\$q\$|NULL), \$q\$([^$]*)\$q\$\nFROM public\.studio_characters c WHERE c\.name_ar = \$q\$(.+?)\$q\$/gu;

const rows = new Map();
for (const match of sql.matchAll(ROW)) {
  const [, kind, state, url, note, name] = match;
  if (!rows.has(name)) rows.set(name, new Map());
  rows.get(name).set(kind, { state, url: url ?? null, note: note ?? "" });
}

const KINDS = ["turnaround", "expressions", "poses", "speech_shapes", "blink", "head_turn"];
const of = (name) => rows.get(name);
const stateOf = (name, kind) => of(name)?.get(kind)?.state;
const counts = (name) => {
  const map = of(name) ?? new Map();
  const values = [...map.values()];
  return {
    present: values.filter((entry) => entry.state === "present").length,
    required: values.filter((entry) => entry.state !== "not_applicable").length,
    complete: values.length > 0 && values.every((entry) => entry.state !== "missing"),
  };
};

// Fourteen characters have a directory, and a character with no directory gets no rows on purpose:
// absent is not the same as missing, and writing 'missing' from a guess makes an undrawn character
// look drawn-and-broken. The seven with no record are the ones this count must not invent.
assert.ok(rows.size >= 14, `expected asset rows for the fourteen drawn characters, got ${rows.size}`);

// ---------------------------------------------------------------------------------------------
// 1. ليل is complete, and the proof is that the rows point at the files where they already are.

for (const kind of ["expressions", "poses", "speech_shapes", "blink"]) {
  assert.equal(stateOf("ليل", kind), "present", `ليل's ${kind} block is drawn in public/video/shows/layl/ and must read present`);
  assert.match(
    of("ليل").get(kind).url,
    /^\/video\/shows\/layl\//u,
    `ليل's ${kind} url must be where the file is, not a copy under characters/layl/`,
  );
}
for (const kind of ["turnaround", "head_turn"]) {
  assert.equal(
    stateOf("ليل", kind),
    "not_applicable",
    `ليل's ${kind} is a rig state on a 3D model, not a sheet; missing would send somebody to draw one`,
  );
}
assert.deepEqual(counts("ليل"), { present: 4, required: 4, complete: true }, "ليل must read complete, 4 of 4 required");

// No file may have been copied into the block directory to make that true.
assert.equal(
  existsSync("public/video/shows/characters/layl/layl-expressions.png"),
  false,
  "the fix must not copy ليل's sheets into characters/layl/: a second copy is a second truth",
);

// ---------------------------------------------------------------------------------------------
// 2. An overloaded filename is resolved by the manifest, not by a rule.
//
// <slug>-turn.png is a row of three head-turn heads on the eight characters that have a combined
// blink-turn sheet, and it is a FOUR-VIEW TURNAROUND on حمادة, ستي زينب and هدى. A rule that read the
// suffix as a head turn would have recorded a turnaround as a head turn and left the turnaround
// missing - the count going up while describing art that is not there, which is the exact failure this
// suite exists for. So the suffix is not in SHEET_KINDS at all, and these three are named in the
// manifest with the picture checked.
//
// ستي زينب (PR #1932) and حمادة (PR #1930) have since been completed - expressions, poses, mouths
// and the combined blink-turn sheet drawn on 2026-12-23 - so both move out of the one-of-six group
// below: their head turns now come from their own blink-turn sheets like the eight older
// characters, and هدى remains the one whose -turn.png is a turnaround with the other five blocks
// still missing.

for (const [name, dir] of [
  ["هدى", "huda"],
]) {
  assert.equal(stateOf(name, "turnaround"), "present", `${name} has a drawn four-view turnaround on disk`);
  assert.equal(
    of(name).get("turnaround").url,
    `/video/shows/characters/${dir}/${dir}-turn.png`,
    `${name}'s turnaround is the file this directory calls -turn.png`,
  );
  assert.equal(
    stateOf(name, "head_turn"),
    "missing",
    `${name}'s -turn.png is a turnaround; recording it as a head turn would describe art that is not there`,
  );
  assert.deepEqual(
    counts(name),
    { present: 1, required: 6, complete: false },
    `${name} is one block drawn and five missing, and must say so rather than reading zero`,
  );
}

// The ten that do have a head-turn row inside their combined sheet still read both rows present.
for (const name of ["ياسين", "حسن", "سيف", "عم رجب", "نور", "أم خليل", "عم فتحي", "الرواد", "ستي زينب", "حمادة"]) {
  assert.equal(stateOf(name, "head_turn"), "present", `${name} reads present inside their combined sheet`);
  assert.match(of(name).get("head_turn").url, /-blink-turn\.png$/u, `${name}'s head turn is the combined sheet`);
}

// ---------------------------------------------------------------------------------------------
// 3. The six that were already complete still are, and the combined sheet still fills both rows.

for (const name of ["ياسين", "حسن", "سيف", "عم رجب", "نور", "أم خليل", "ستي زينب", "حمادة"]) {
  assert.deepEqual(counts(name), { present: 6, required: 6, complete: true }, `${name} must stay 6 of 6`);
}

// ---------------------------------------------------------------------------------------------
// 3b. not_applicable is a design decision, never a way to make a count go up.
//
// The schema gives the state two jobs: a 3D model has no drawn turnaround, and a cat does not speak.
// Both are true and both belong in the table. But a row marked not_applicable leaves required_count, so
// it is also the cheapest way to turn a 4 of 6 into a 4 of 4 - which is why it has to carry a reason in
// its own words, and why a character may only use it once nothing else is missing.

for (const [name, map] of rows) {
  const entries = [...map.entries()];
  const absent = entries.filter(([, entry]) => entry.state === "not_applicable");
  for (const [kind, entry] of absent) {
    assert.ok(
      entry.note.trim().length >= 40,
      `${name} ${kind} is not_applicable with no reason in the row: ${JSON.stringify(entry.note)}`,
    );
  }
  if (absent.length > 0) {
    const missing = entries.filter(([, entry]) => entry.state === "missing").map(([kind]) => kind);
    assert.deepEqual(
      missing,
      [],
      `${name} uses not_applicable for ${absent.map(([kind]) => kind).join(", ")} while still missing ${missing.join(", ")}: that is a count being moved, not a decision`,
    );
  }
}

// فلفل does not speak, so his speech row is a deliberate absence and the view reports never_speaks.
const filfil = JSON.parse(readFileSync("content/studio/character-blocks.json", "utf8")).characters.filfil;
assert.equal(
  filfil?.blocks?.speech_shapes?.state,
  "not_applicable",
  "فلفل is a cat: he has no shape set, and the row must say so rather than leave him 5 of 6 for ever",
);
assert.ok(
  (filfil.blocks.speech_shapes.note ?? "").length > 40,
  "فلفل's absent speech row must carry the reason, because the next reader sees a number, not a decision",
);

// ---------------------------------------------------------------------------------------------
// 4. Every url the database would hold is a file that exists.

for (const [name, map] of rows) {
  for (const [kind, entry] of map) {
    if (entry.state !== "present") continue;
    assert.ok(entry.url, `${name} ${kind} is present with no asset_url`);
    assert.ok(
      existsSync(join("public", entry.url)),
      `${name} ${kind} points at ${entry.url}, which is not in the tree`,
    );
  }
}

// ---------------------------------------------------------------------------------------------
// 5. Every file in a character directory is either a block or deliberately not one.
//
// This is the sweep as an assertion. hamada-turn.png was neither, and it spent a day invisible.

const manifest = JSON.parse(readFileSync("content/studio/character-blocks.json", "utf8"));
const blockRoot = join("public", "video", "shows", "characters");
for (const dir of readdirSync(blockRoot)) {
  if (!statSync(join(blockRoot, dir)).isDirectory()) continue;
  const files = readdirSync(join(blockRoot, dir)).filter((name) => statSync(join(blockRoot, dir, name)).isFile());
  const used = new Set();
  for (const map of rows.values()) {
    for (const entry of map.values()) {
      if (entry.state !== "present" || !entry.url) continue;
      if (entry.url.includes(`/characters/${dir}/`)) used.add(entry.url.split("/").pop());
    }
  }
  const auxiliary = new Set(manifest.auxiliary?.[dir] ?? []);
  const unclassified = files.filter((name) => !used.has(name) && !auxiliary.has(name));
  assert.deepEqual(
    unclassified,
    [],
    `${dir}: ${unclassified.join(", ")} is neither a block the seeder reads nor listed in character-blocks.json auxiliary`,
  );
  for (const name of auxiliary) {
    assert.ok(
      existsSync(join(blockRoot, dir, name)),
      `${dir}: character-blocks.json lists ${name} as auxiliary, and it is not in the tree`,
    );
  }
}

// ---------------------------------------------------------------------------------------------
// 6. A row recorded as missing can become present.

assert.match(sql, /ON CONFLICT \(character_id, kind\) DO UPDATE/u, "an asset row must be correctable, or tonight's fix is a no-op");
assert.doesNotMatch(
  sql,
  /ON CONFLICT \(character_id, kind\) DO NOTHING/u,
  "DO NOTHING leaves a row that was written as missing when the block was undrawn missing for ever",
);

console.log(`character blocks: ${rows.size} characters, ليل ${counts("ليل").present}/${counts("ليل").required}, حمادة وستي زينب complete, هدى 1 of 6 from a turnaround named -turn.png, every file classified`);
