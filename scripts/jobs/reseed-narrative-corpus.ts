/**
 * Write the narrative corpus JSON into the tables the reader actually reads.
 *
 * WHY THIS EXISTS. The corpus is checked in content/narrative-corpus/{battles,companions,prophets}
 * and is verified by the corpus checkers, and none of that puts a row in the database. The reader
 * gets its stations from public.battle_events, public.companion_stories and public.prophet_sections
 * over REST (src/features/{battles,companions,prophets}/services), so a corpus entry that is only a
 * JSON file is invisible. On 2026-12-31 every row in those tables carried updated_at 2026-12-29
 * 18:37:17Z: nothing had been seeded since, and the corpus work merged after that date - the lessons
 * retyping, the verse marks, the seven span fixes - was not live. /prophets/nuh still rendered the
 * truncated span from the 29th while the repository held the fixed one.
 *
 * HOW IT WRITES. The SQL is generated, never typed here: scripts/generate-narrative-corpus-load.py
 * reads the corpus and emits one migration per kind, with the parent-existence guard, the station
 * replace, the read-back and the unowned-row notices inside it. This runner executes those files over
 * a direct Postgres connection, because the management query endpoint has refused this project and
 * the REST gateway has answered 402 exceed_egress_quota under load - the same reason the publisher
 * runs on the direct connection.
 *
 * WHAT IT WILL NOT DO. It never edits content. Within a slug that has a corpus file it replaces the
 * stations, so a station edited in the database rather than in the repository is overwritten - which
 * is why the dry run lists every parent row with stations that no corpus file backs, before a write.
 *
 * Dry run by default. `--apply` needs the confirmation string the dry run prints.
 *
 *   pnpm exec tsx scripts/jobs/reseed-narrative-corpus.ts
 *   pnpm exec tsx scripts/jobs/reseed-narrative-corpus.ts --apply --confirmation "RESEED_NARRATIVE_CORPUS 1234 ntflviervzcsrxndbpuk"
 */

import { readFileSync, readdirSync } from "node:fs";
import { pathToFileURL } from "node:url";
import path from "node:path";
import pg from "pg";
import type { Client as PgClient } from "pg";

const PROJECT_REF = "ntflviervzcsrxndbpuk";

type KindSpec = {
  kind: "battles" | "companions" | "prophets";
  parent: string;
  child: string;
  key: string;
  label: string;
  migration: string;
};

const KINDS: KindSpec[] = [
  {
    kind: "battles",
    parent: "battles",
    child: "battle_events",
    key: "battle_id",
    label: "battle",
    migration: "supabase/migrations/20261231180000_narrative_corpus_reseed_battles.sql",
  },
  {
    kind: "companions",
    parent: "companions",
    child: "companion_stories",
    key: "companion_id",
    label: "companion",
    migration: "supabase/migrations/20261231180001_narrative_corpus_reseed_companions.sql",
  },
  {
    kind: "prophets",
    parent: "prophets",
    child: "prophet_sections",
    key: "prophet_id",
    label: "prophet",
    migration: "supabase/migrations/20261231180002_narrative_corpus_reseed_prophets.sql",
  },
];

// The read-back is about a change, not a count: each of these rows was wrong in the database on
// 2026-12-31 and right in the corpus, and each one names the text that proves which copy it is.
const READ_BACK = [
  {
    what: "nuh station 3 carries the restored span",
    slug: "nuh",
    orderNum: 3,
    sql: `select content_ar from public.prophet_sections s join public.prophets p on p.id = s.prophet_id where p.slug = $1 and s.order_num = $2`,
    check: (body: string) => body.includes("فَجَعَلُوا") && !body.includes("فَجَ»"),
    detail: "must contain فَجَعَلُوا and must not contain the truncated فَجَ»",
  },
  {
    what: "ishaq station 11 is typed lessons with its verse marks",
    slug: "ishaq",
    orderNum: 11,
    sql: `select content_ar || ' ' || coalesce(section_type, '') from public.prophet_sections s join public.prophets p on p.id = s.prophet_id where p.slug = $1 and s.order_num = $2`,
    check: (row: string) => row.includes("lessons") && row.includes("﴿أَتَعْجَبِينَ مِنْ أَمْرِ اللَّهِ﴾"),
    detail: "section_type must be lessons and the body must carry ﴿أَتَعْجَبِينَ مِنْ أَمْرِ اللَّهِ﴾",
  },
  {
    what: "harun station 10 is typed lessons with its lesson block",
    slug: "harun",
    orderNum: 10,
    sql: `select content_ar || ' ' || coalesce(section_type, '') from public.prophet_sections s join public.prophets p on p.id = s.prophet_id where p.slug = $1 and s.order_num = $2`,
    check: (row: string) => row.includes("lessons") && row.includes("﴿إِنَّمَا فُتِنتُم"),
    detail: "section_type must be lessons and the body must carry ﴿إِنَّمَا فُتِنتُم بِهِ",
  },
];


/**
 * Run the read-back against the database as it stands now.
 *
 * The same checks answer two different questions: before a write, which of them are still wrong
 * (so the dry run can show the failing values beside the check that will catch them); after a write,
 * whether they are now right. One function, so the two answers cannot be about different things.
 */
type ReadBackRow = { what: string; detail: string; ok: boolean; value: string };

async function readBackNow(
  client: PgClient,
  corpus: Map<string, CorpusEntry[]>,
  selected: KindSpec[],
): Promise<ReadBackRow[]> {
  const results: ReadBackRow[] = [];
  for (const check of READ_BACK) {
    const { rows } = await client.query<Record<string, string>>(check.sql, [check.slug, check.orderNum]);
    const value = rows[0] ? String(Object.values(rows[0])[0] ?? "") : "";
    results.push({ what: check.what, detail: check.detail, ok: rows.length > 0 && check.check(value), value });
  }

  // The two checks the apply printed and the read-back did not. Both were asked for after the
  // 2026-12-31 read-back passed 3 of 3: the three rows above each name one hand-picked station, so a
  // run could pass them while every other slug was short, and nothing compared the count of rows typed
  // lessons to the corpus at all - the one number the lessons retyping moved without changing a total.
  if (corpus.has("prophets")) {
    const expected = (corpus.get("prophets") ?? []).reduce((sum, entry) => sum + entry.lessons, 0);
    const actual = await lessonsCount(client);
    results.push({
      what: "prophet_sections rows typed lessons match the corpus",
      detail: `corpus ${expected}, database ${actual}`,
      ok: actual === expected,
      value: `${actual}`,
    });
  }

  for (const spec of selected) {
    const entries = corpus.get(spec.kind) ?? [];
    const db = await stationCounts(client, spec);
    const drifting = entries.filter((entry) => (db.get(entry.slug) ?? 0) !== entry.stations);
    // Every drifting slug is named. A list that stops at twelve without saying so is the defect this
    // repository keeps finding: a count that disagrees with the list it is printed beside.
    results.push({
      what: `${spec.kind}: every corpus slug has the corpus station count in the database`,
      detail:
        `${entries.length} corpus slug(s), ${drifting.length} differ` +
        (drifting.length > 0
          ? " - " + drifting.map((entry) => `${entry.slug} db=${db.get(entry.slug) ?? 0} corpus=${entry.stations}`).join(", ")
          : ""),
      ok: drifting.length === 0,
      value: `${[...db.values()].reduce((sum, n) => sum + n, 0)} stations across ${db.size} parent(s)`,
    });
  }
  return results;
}

type CorpusEntry = { slug: string; stations: number; lessons: number };

function readCorpus(kind: string): CorpusEntry[] {
  const dir = path.join("content", "narrative-corpus", kind);
  const entries: CorpusEntry[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith(".json")) continue;
    const parsed = JSON.parse(readFileSync(path.join(dir, entry.name), "utf8")) as {
      slug?: string;
      stations?: Array<{ section_type?: string }>;
    };
    const slug = typeof parsed.slug === "string" && parsed.slug ? parsed.slug : entry.name.replace(/\.json$/, "");
    const stations = Array.isArray(parsed.stations) ? parsed.stations.length : 0;
    // The lessons count is read from the same files the loader writes, so the read-back compares the
    // database to the corpus rather than to a number someone remembered.
    const lessons = Array.isArray(parsed.stations)
      ? parsed.stations.filter((station) => station?.section_type === "lessons").length
      : 0;
    entries.push({ slug, stations, lessons });
  }
  entries.sort((a, b) => a.slug.localeCompare(b.slug));
  return entries;
}

function connectionString(): string {
  const url = (process.env.SUPABASE_DB_URL ?? "").trim();
  if (!url) throw new Error("SUPABASE_DB_URL is not set: this runner reads and writes over the database, not REST.");
  return url;
}

function argValue(argv: string[], flag: string): string | null {
  const index = argv.indexOf(flag);
  return index === -1 ? null : (argv[index + 1] ?? null);
}

async function stationCounts(client: PgClient, spec: KindSpec): Promise<Map<string, number>> {
  const { rows } = await client.query<{ slug: string; stations: string }>(
    `select p.slug, count(s.id) as stations from public.${spec.parent} p ` +
      `left join public.${spec.child} s on s.${spec.key} = p.id group by p.slug`,
  );
  return new Map(rows.map((row) => [row.slug, Number(row.stations)]));
}

async function lessonsCount(client: PgClient): Promise<number> {
  const { rows } = await client.query<{ n: string }>(
    "select count(*) as n from public.prophet_sections where section_type = 'lessons'",
  );
  return Number(rows[0]?.n ?? 0);
}

async function unownedRows(client: PgClient, spec: KindSpec, corpusSlugs: Set<string>) {
  const counts = await stationCounts(client, spec);
  const unowned: Array<{ slug: string; stations: number }> = [];
  for (const [slug, stations] of counts) {
    if (stations > 0 && !corpusSlugs.has(slug)) unowned.push({ slug, stations });
  }
  unowned.sort((a, b) => a.slug.localeCompare(b.slug));
  return unowned;
}

export type RunOptions = {
  apply: boolean;
  confirmation: string | null;
  only: string[];
  readback: boolean;
  /** NOTICEs the generated SQL raises; the caller attaches the listener and passes the buffer. */
  notices?: string[];
};

export async function run(client: PgClient, options: RunOptions): Promise<number> {
  const { apply, confirmation, only, readback } = options;
  const notices = options.notices ?? [];

  const selected = only.length > 0 ? KINDS.filter((spec) => only.includes(spec.kind)) : KINDS;
  if (selected.length === 0) throw new Error("--only named no known kind: " + only.join(", "));

  const corpus = new Map(selected.map((spec) => [spec.kind, readCorpus(spec.kind)]));
  const totalStations = [...corpus.values()].reduce(
    (sum, entries) => sum + entries.reduce((inner, entry) => inner + entry.stations, 0),
    0,
  );
  const expectedConfirmation = `RESEED_NARRATIVE_CORPUS ${totalStations} ${PROJECT_REF}`;

  try {
    // STRUCTURAL, not a discipline. A run that is not applying puts its own connection in read-only
    // mode before it issues a single statement, so a write from a path that should not write fails
    // with "cannot execute ... in a read-only transaction" instead of depending on a flag being read
    // in the right place. On 2026-12-31 a dry run reported "nothing written" while the tables were
    // rewritten underneath it; this is the guard that makes that impossible to repeat by accident.
    if (!apply) await client.query("SET default_transaction_read_only = on");

    console.log(`mode=${apply ? "apply" : readback ? "readback" : "dry-run"} kinds=${selected.map((spec) => spec.kind).join(",")}`);
    console.log(`corpus: ${totalStations} stations across ${selected.reduce((n, s) => n + (corpus.get(s.kind)?.length ?? 0), 0)} entries`);
    console.log(`confirmation for a write: ${expectedConfirmation}`);

    if (readback) {
      // Reads only, and the connection is already read-only. Prints the same checks the apply is
      // judged on, with the value each one is reading, and fails when any of them is wrong.
      const rows = await readBackNow(client, corpus, selected);
      for (const row of rows) {
        console.log(
          `${row.ok ? "PASS" : "FAIL"} ${row.what} (${row.detail})` + (row.value ? `; now: ${row.value.slice(0, 200)}` : "; now: absent"),
        );
      }
      const wrong = rows.filter((row) => !row.ok).length;
      console.log(`readback: ${rows.length - wrong} of ${rows.length} checks pass; nothing written`);
      return wrong === 0 ? 0 : 1;
    }

    const lessonsBefore = await lessonsCount(client);

    // BEFORE: what is in the database, what the corpus says, and which rows nothing in the corpus owns.
    const plan = new Map<string, { corpus: CorpusEntry[]; db: Map<string, number>; unowned: Array<{ slug: string; stations: number }> }>();
    for (const spec of selected) {
      const entries = corpus.get(spec.kind) ?? [];
      const db = await stationCounts(client, spec);
      const unowned = await unownedRows(client, spec, new Set(entries.map((entry) => entry.slug)));
      plan.set(spec.kind, { corpus: entries, db, unowned });
      const dbTotal = [...db.values()].reduce((sum, n) => sum + n, 0);
      const corpusTotal = entries.reduce((sum, entry) => sum + entry.stations, 0);
      console.log(
        `${spec.kind}: corpus ${entries.length} entries / ${corpusTotal} stations; database ${db.size} parents / ${dbTotal} stations`,
      );
      if (unowned.length === 0) {
        console.log(`  ${spec.kind}: no parent row outside the corpus (nothing will be left untouched)`);
      } else {
        console.log(
          `  ${spec.kind}: ${unowned.length} parent row(s) with stations and NO corpus file - the load names these and does not delete them:`,
        );
        for (const row of unowned) console.log(`    ${spec.label} ${row.slug}: ${row.stations} station(s)`);
      }
      const drifting = entries
        .map((entry) => ({ slug: entry.slug, corpus: entry.stations, db: db.get(entry.slug) ?? 0 }))
        .filter((row) => row.corpus !== row.db);
      console.log(
        `  ${spec.kind}: ${drifting.length} of ${entries.length} corpus slugs differ from the database in station count` +
          (drifting.length > 0
            ? " - " + drifting.slice(0, 12).map((row) => `${row.slug} ${row.db}->${row.corpus}`).join(", ") +
              (drifting.length > 12 ? ` (${drifting.length - 12} more not shown)` : "")
            : ""),
      );
    }
    console.log(`stations typed lessons before: ${lessonsBefore}`);

    if (!apply) {
      // The read-back, run read-only, BEFORE any write: the values the apply will be judged on, as they
      // are now. A dry run that only counted rows would call this database healthy - the counts agree,
      // the text does not.
      const before = await readBackNow(client, corpus, selected);
      for (const row of before) {
        console.log(
          `before: ${row.what} - ${row.ok ? "already true" : "still wrong"} (${row.detail})` +
            (row.value ? `; now: ${row.value.slice(0, 160)}` : "; now: absent"),
        );
      }
      console.log(`before: ${before.filter((row) => !row.ok).length} of ${before.length} read-back checks are still wrong`);
      console.log("dry run: nothing written. Re-run with --apply --confirmation \"" + expectedConfirmation + "\"");
      return 0;
    }

    if (confirmation !== expectedConfirmation) {
      console.error(
        `refusing to write: confirmation must be exactly "${expectedConfirmation}" and was ${JSON.stringify(confirmation ?? "")}`,
      );
      return 2;
    }

    // APPLY: the generated migration per kind, inside one transaction each.
    for (const spec of selected) {
      const sql = readFileSync(spec.migration, "utf8");
      notices.length = 0;
      process.stdout.write(`applying ${spec.migration} ... `);
      await client.query(sql);
      console.log("ok");
      for (const message of notices) console.log(`  notice: ${message}`);
    }

    // AFTER: prove a change, not a count.
    let failures = 0;
    const lessonsAfter = await lessonsCount(client);
    for (const row of await readBackNow(client, corpus, selected)) {
      console.log(`${row.ok ? "PASS" : "FAIL"} ${row.what} (${row.detail})`);
      if (!row.ok) {
        failures += 1;
        console.log(`  row: ${row.value ? row.value.slice(0, 200) : "absent"}`);
      }
    }
    console.log(`stations typed lessons: ${lessonsBefore} -> ${lessonsAfter}`);

    for (const spec of selected) {
      const expected = plan.get(spec.kind);
      if (!expected) continue;
      const db = await stationCounts(client, spec);
      const mismatched = expected.corpus.filter((entry) => (db.get(entry.slug) ?? 0) !== entry.stations);
      const dbTotal = [...db.values()].reduce((sum, n) => sum + n, 0);
      console.log(
        `${mismatched.length === 0 ? "PASS" : "FAIL"} ${spec.kind}: every corpus slug has the corpus station count in the database` +
          (mismatched.length > 0
            ? " - " + mismatched.slice(0, 12).map((entry) => `${entry.slug} db=${db.get(entry.slug) ?? 0} corpus=${entry.stations}`).join(", ") +
              (mismatched.length > 12 ? ` (${mismatched.length - 12} more not shown)` : "")
            : "") +
          ` (database now ${dbTotal} stations across ${db.size} parents)`,
      );
      if (mismatched.length > 0) failures += 1;
    }

    return failures === 0 ? 0 : 1;
  } finally {
    // nothing to tear down here: the caller owns the connection
  }
}

async function main(): Promise<number> {
  const argv = process.argv.slice(2);
  const notices: string[] = [];
  const client = new pg.Client({ connectionString: connectionString(), ssl: { rejectUnauthorized: false } });
  client.on("notice", (notice) => {
    if (notice.message) notices.push(notice.message);
  });
  await client.connect();
  try {
    return await run(client, {
      apply: argv.includes("--apply"),
      confirmation: argValue(argv, "--confirmation"),
      only: (argValue(argv, "--only") ?? "")
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean),
      readback: argv.includes("--readback"),
      notices,
    });
  } finally {
    await client.end().catch(() => undefined);
  }
}

// Only run when this file is the entry point. The suite imports `run` to prove the dry path cannot
// write; a module that opens a connection and exits the process on import cannot be tested that way,
// and a test that cannot import the thing it tests tests nothing.
const invokedDirectly = process.argv[1] ? import.meta.url === pathToFileURL(process.argv[1]).href : false;
if (invokedDirectly) {
  main()
    .then((code) => process.exit(code))
    .catch((error: unknown) => {
      console.error(error instanceof Error ? error.message : String(error));
      process.exit(1);
    });
}
