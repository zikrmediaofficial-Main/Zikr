#!/usr/bin/env python3
"""Write the narrative corpus JSON into the tables the site reads.

The corpus lives in content/narrative-corpus/{companions,battles,prophets}/*.json and is checked by
verify-corpus-quotes.mjs, verify-corpus-citations.mjs and validate-narrative-corpus.mjs. None of
that puts a row in the database: the reader gets its stations from public.companion_stories,
public.battle_events and public.prophet_sections over the REST calls in
src/features/{prophets,companions,battles}/services, so a corpus entry that is only a JSON file is
invisible to the reader.

This writes one migration that loads all three corpora. It is generated, not hand-written, because
the stations are the checked text: retyping them into SQL is how the two copies drift apart.

What the generated file does, and why each part is there:

  1. It refuses to run when a parent row is missing. An update by slug that matches nothing, then
     an insert keyed on the same slug, writes no stations and reports success; the guard names
     every missing slug and aborts instead.
  2. It updates the parents by slug and replaces their stations. Ids are derived from
     (kind, slug, order), so a second run leaves the same rows with the same ids.
  3. It then reads the stations back the way the page reads them: the same columns, the same
     parent, ordered by order_num. The ordered list of titles must equal the corpus file's, so a
     dropped station, a doubled order_num or a lost row fails the migration instead of the page.
  4. Rows it does not own are named, not deleted: a battle, companion or prophet with stations in
     the table and no corpus file is raised as a notice so the report can list it.

Usage: python3 scripts/generate-narrative-corpus-load.py [--check]
"""

from __future__ import annotations

import argparse
import hashlib
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
CORPUS = ROOT / "content" / "narrative-corpus"
OUTS = {
    "battles": ROOT / "supabase" / "migrations" / "20261229190000_narrative_corpus_load_battles.sql",
    "companions": ROOT / "supabase" / "migrations" / "20261229190001_narrative_corpus_load_companions.sql",
    "prophets": ROOT / "supabase" / "migrations" / "20261229190002_narrative_corpus_load_prophets.sql",
}

NARRATIVE_KEYS = (
    "covers",
    "contested",
    "weak_reports",
    "not_recorded",
    "sources",
    "quranic",
    "israiliyyat",
    "span",
    "span_note",
    "reviewed_against_range",
    "editorial_notes",
    "page_refs",
)

# prophet_sections.section_type carries a CHECK widened twice —
# 20261215990000_prophet_sections_section_type_widen.sql (israiliyyat, events) and
# 20261229180000_prophet_sections_section_type_lessons.sql (lessons) — and every value here has a
# label in src/features/prophets/section-type-labels.json. A value the page cannot label renders a
# station with no tag, so the loader refuses to write one.
PROPHET_SECTION_TYPES = {
    "biography",
    "miracles",
    "teachings",
    "stories",
    "legacy",
    "death",
    "virtues",
    "weak_reports",
    "contested",
    "israiliyyat",
    "events",
    "lessons",
}


def q(text: str) -> str:
    """Dollar-quote a string with a tag its own text cannot close.

    An empty string is written as '' and not as two dollar-quoted empties. `$tag$$tag$` is two
    adjacent delimiters and PGlite reads it as a syntax error, so a station with no title turned
    the whole load file into SQL that would not parse. The empty-field path is exercised by
    scripts/tests/narrative-load-generator-empty-field.test.mjs.
    """
    if text == "":
        return "''"
    tag = "q" + hashlib.md5(text.encode()).hexdigest()[:10]
    while tag in text:
        tag += "x"
    return f"${tag}${text}${tag}$"


def uid(kind: str, slug: str, order: int) -> str:
    """A uuid that depends only on what the row is, so a re-run rewrites instead of duplicating."""
    h = hashlib.md5(f"{kind}:{slug}:{order}".encode()).hexdigest()
    return f"{h[0:8]}-{h[8:12]}-5{h[13:16]}-a{h[17:20]}-{h[20:32]}"


# The corpus file is named for the page; the row is keyed by the slug the database already uses.
# abu-hurayrah's row has been `abu-huraira` since that companion was first loaded, and a load that
# addresses it as `abu-hurayrah` matches nothing. The chain replay caught it: the guard stopped the
# migration on an empty database, where the difference is visible instead of silent.
DB_SLUG = {"companions": {"abu-hurayrah": "abu-huraira"}}


def load(folder: str) -> list[tuple[str, dict]]:
    return [
        (DB_SLUG.get(folder, {}).get(p.stem, p.stem), json.loads(p.read_text()))
        for p in sorted((CORPUS / folder).glob("*.json"))
    ]


def narrative(entry: dict) -> str:
    """The part of the entry the page shows beside the stations, kept as the corpus wrote it."""
    payload = {
        k: entry[k]
        for k in NARRATIVE_KEYS
        if k in entry and entry[k] not in ([], {}, None, "")
    }
    return json.dumps(payload, ensure_ascii=False)


def values_block(rows: list[str], indent: str = "    ") -> str:
    return ",\n".join(indent + r for r in rows)


def build(kinds: set[str] | None = None) -> str:
    """The load for one kind, or for all three when kinds is None.

    One file per kind, because the repository refuses a migration over 1 MiB (the Supabase Preview
    payload budget in scripts/validate-migrations.mjs) and the three corpora together are past it.
    Each file carries its own guards, its own read-back and its own notice, so a failure names the
    kind it failed on.
    """
    companions = load("companions") if kinds is None or "companions" in kinds else []
    battles = load("battles") if kinds is None or "battles" in kinds else []
    prophets = load("prophets") if kinds is None or "prophets" in kinds else []
    if not companions and not battles and not prophets:
        raise SystemExit("no corpus files found: nothing to load")

    for slug, entry in prophets:
        for s in entry["stations"]:
            if s.get("section_type") not in PROPHET_SECTION_TYPES:
                raise SystemExit(
                    f"prophets/{slug}: station {s.get('order')} has section_type "
                    f"{s.get('section_type')!r}, which the table's CHECK rejects"
                )

    n_battle_st = sum(len(e["stations"]) for _, e in battles)
    n_comp_st = sum(len(e["stations"]) for _, e in companions)
    n_prop_st = sum(len(e["stations"]) for _, e in prophets)

    out: list[str] = []
    add = out.append

    add("-- narrative corpus load: " + ", ".join(k for k, v in (("battles", battles), ("companions", companions), ("prophets", prophets)) if v) + ", from JSON to the tables the")
    add("-- site reads. The reader gets its stations from public.companion_stories,")
    add("-- public.battle_events and public.prophet_sections over REST, so a corpus entry that is only")
    add("-- a JSON file never reaches the reader. This writes all of them.")
    add("--")
    add("-- Generated by scripts/generate-narrative-corpus-load.py. Do not edit by hand: the stations")
    add("-- here are the checked text, and a second copy typed by hand is a second copy to check.")
    add("--")
    add("-- Re-runnable. Parents are updated by slug, stations are replaced with ids derived from")
    add("-- (kind, slug, order), and the rows are read back in page order before commit.")
    add("--")
    add("-- This replaces the per-entry corpus migrations (20261213*, 20261214*, 20261216*, 20261221*)")
    add("-- as the loader: those files stay as history, and whichever of them the database has already")
    add("-- seen, the state after this file is the corpus as it stands in the repository today.")
    add("--")
    add(f"-- Loads {len(battles)} battles ({n_battle_st} stations), {len(companions)} companions")
    add(f"-- ({n_comp_st} stations) and {len(prophets)} prophets ({n_prop_st} stations).")
    add("--")
    # Each file declares a floor for the table it actually writes. The old line named
    # prophet_sections in all three files, so the battles and companions loads declared ">= 0" —
    # a line that exists to satisfy the parser and proves nothing.
    if prophets:
        add("-- proof: public.prophet_sections >= " + str(n_prop_st))
    elif battles:
        add("-- proof: public.battle_events >= " + str(n_battle_st))
    elif companions:
        add("-- proof: public.companion_stories >= " + str(n_comp_st))
    add("")
    add("begin;")
    add("")

    # ---- guards -------------------------------------------------------------
    add("-- A load that updates nothing and inserts children under a null parent reports success and")
    add("-- writes nothing. Fail before that happens instead.")
    add("do $$")
    add("declare missing text;")
    add("begin")
    for label, entries, table, alias in (
        ("battles", battles, "battles", "b"),
        ("companions", companions, "companions", "c"),
        ("prophets", prophets, "prophets", "p"),
    ):
        if not entries:
            continue
        add("  select string_agg(v.slug, ', ' order by v.slug) into missing")
        add("  from (values")
        add(values_block([f"({q(slug)})" for slug, _ in entries], indent="      "))
        add("  ) as v(slug)")
        add(f"  where not exists (select 1 from public.{table} {alias} where {alias}.slug = v.slug);")
        add("  if missing is not null then")
        add(f"    raise exception '{label} rows missing, corpus not loaded: %', missing;")
        add("  end if;")
        add("")
    add("end $$;")
    add("")

    if battles:
        # ---- battles ------------------------------------------------------------
        add("-- The battle row keeps its identity: name, date and place come from the corpus file, and the")
        add("-- lists that have no column (covers, contested, weak_reports, not_recorded, sources) go into")
        add("-- metadata.narrative. order_num is left alone: it orders the series on the page and is checked")
        add("-- separately, so a corpus file cannot silently reorder the timeline.")
        add("update public.battles b set")
        add("  name_ar = v.name_ar,")
        add("  date_hijri = v.period,")
        add("  location_ar = v.place,")
        add("  metadata = coalesce(b.metadata, '{}'::jsonb) || jsonb_build_object('narrative', v.narrative::jsonb),")
        add("  updated_at = now()")
        add("from (values")
        add(values_block([
            "(" + ", ".join([q(slug), q(e.get("title", "")), q(e.get("period", "") or ""),
                             q(e.get("place", "") or ""), q(narrative(e))]) + ")"
            for slug, e in battles
        ]))
        add(") as v(slug, name_ar, period, place, narrative)")
        add("where b.slug = v.slug;")
        add("")
        add("delete from public.battle_events e")
        add("using public.battles b")
        add("where e.battle_id = b.id")
        add("  and b.slug in (" + ", ".join(q(slug) for slug, _ in battles) + ");")
        add("")
        add("insert into public.battle_events (id, battle_id, title_ar, title_en, content_ar, content_en, event_type, order_num)")
        add("select v.id::uuid, b.id, v.title_ar, v.title_ar, v.content_ar, null, v.event_type, v.order_num")
        add("from (values")
        add(values_block([
            "('%s'::uuid, %s, %d, %s, %s, %s)"
            % (uid("battle", slug, s["order"]), q(slug), s["order"],
               q(s.get("section_type") or "events"), q(s["title"]), q(s["body"]))
            for slug, e in battles for s in e["stations"]
        ]))
        add(") as v(id, slug, order_num, event_type, title_ar, content_ar)")
        add("join public.battles b on b.slug = v.slug;")
        add("")

    if companions:
        # ---- companions ---------------------------------------------------------
        add("-- The companion row is updated the same way. name_ar and name_en are left as the catalogue")
        add("-- wrote them: the corpus file's name carries the prayer formula, which belongs in the prose and")
        add("-- not in the heading the list page prints.")
        add("update public.companions c set")
        add("  bio_ar = v.bio_ar,")
        add("  metadata = coalesce(c.metadata, '{}'::jsonb) || jsonb_build_object('narrative', v.narrative::jsonb),")
        add("  updated_at = now()")
        add("from (values")
        add(values_block([
            "(" + ", ".join([q(slug),
                             q(e.get("bio_ar") or (e["stations"][0]["body"] if e.get("stations") else "")),
                             q(narrative(e))]) + ")"
            for slug, e in companions
        ]))
        add(") as v(slug, bio_ar, narrative)")
        add("where c.slug = v.slug;")
        add("")
        add("delete from public.companion_stories s")
        add("using public.companions c")
        add("where s.companion_id = c.id")
        add("  and c.slug in (" + ", ".join(q(slug) for slug, _ in companions) + ");")
        add("")
        add("insert into public.companion_stories (id, companion_id, title_ar, title_en, content_ar, content_en, story_type, order_num)")
        add("select v.id::uuid, c.id, v.title_ar, v.title_en, v.content_ar, v.content_en, v.story_type, v.order_num")
        add("from (values")
        add(values_block([
            "('%s'::uuid, %s, %d, %s, %s, %s, %s, %s)"
            % (uid("companion", slug, s["order"]), q(slug), s["order"],
               q(s.get("event_type") or "narration"), q(s["title"]),
               q(s.get("title_en") or s["title"]), q(s["body"]),
               q(s["en"]) if s.get("en") else "null")
            for slug, e in companions for s in e["stations"]
        ]))
        add(") as v(id, slug, order_num, story_type, title_ar, title_en, content_ar, content_en)")
        add("join public.companions c on c.slug = v.slug;")
        add("")

    if prophets:
        # ---- prophets -----------------------------------------------------------
        add("-- Prophets carry their lists in prophets.metadata.narrative and their stations in")
        add("-- prophet_sections, whose section_type CHECK is the nine values the page has labels for.")
        add("update public.prophets p set")
        add("  metadata = coalesce(p.metadata, '{}'::jsonb) || jsonb_build_object('narrative', v.narrative::jsonb),")
        add("  updated_at = now()")
        add("from (values")
        add(values_block([ "(" + ", ".join([q(slug), q(narrative(e))]) + ")" for slug, e in prophets ]))
        add(") as v(slug, narrative)")
        add("where p.slug = v.slug;")
        add("")
        add("delete from public.prophet_sections s")
        add("using public.prophets p")
        add("where s.prophet_id = p.id")
        add("  and p.slug in (" + ", ".join(q(slug) for slug, _ in prophets) + ");")
        add("")
        add("insert into public.prophet_sections (id, prophet_id, title_ar, title_en, content_ar, content_en, section_type, order_num)")
        add("select v.id::uuid, p.id, v.title_ar, v.title_ar, v.content_ar, null, v.section_type, v.order_num")
        add("from (values")
        add(values_block([
            "('%s'::uuid, %s, %d, %s, %s, %s)"
            % (uid("prophet", slug, s["order"]), q(slug), s["order"],
               q(s["section_type"]), q(s["title"]), q(s["body"]))
            for slug, e in prophets for s in e["stations"]
        ]))
        add(") as v(id, slug, order_num, section_type, title_ar, content_ar)")
        add("join public.prophets p on p.slug = v.slug;")
        add("")

    # ---- verification, read the way the page reads --------------------------
    def readback(kind: str, entries, table: str, parent: str, child: str, key: str):
        """The page's own read: same columns, same parent, ordered by order_num."""
        if not entries:
            return
        add(f"  -- {kind}: the page reads {table} for one {parent} row, ordered by order_num.")
        add("  select string_agg(x.slug || ' [' || x.seen || ']', '; ' order by x.slug) into bad")
        add("  from (")
        add("    select v.slug, string_agg(v.title, ' | ' order by v.order_num) as seen")
        add("    from (values")
        add(values_block([
            "(%s, %d, %s)" % (q(slug), s["order"], q(s["title"]))
            for slug, e in entries for s in e["stations"]
        ], indent="      "))
        add("    ) as v(slug, order_num, title)")
        add("    group by v.slug")
        add("  ) x")
        add("  left join (")
        add(f"    select p.slug, string_agg(s.title_ar, ' | ' order by s.order_num) as stored")
        add(f"    from public.{child} s")
        add(f"    join public.{parent} p on p.id = s.{key}")
        add(f"    where p.slug in (" + ", ".join(q(slug) for slug, _ in entries) + ")")
        add("    group by p.slug")
        add("  ) y on y.slug = x.slug")
        add("  where y.stored is distinct from x.seen;")
        add("  if bad is not null then")
        add(f"    raise exception '{kind} stations read back differently from the corpus: %', bad;")
        add("  end if;")
        add("")

    add("-- The load checks itself the way the page reads. Each parent's stations are read back")
    add("-- ordered by order_num, and the ordered titles must equal the corpus file's: a dropped")
    add("-- station, a doubled order_num or a lost row fails here rather than on the page.")
    add("do $$")
    add("declare")
    add("  bad text;")
    add("  n_expected int;")
    add("  n_actual int;")
    add("begin")
    readback("battles", battles, "battles", "battles", "battle_events", "battle_id")
    readback("companions", companions, "companions", "companions", "companion_stories", "companion_id")
    readback("prophets", prophets, "prophets", "prophets", "prophet_sections", "prophet_id")
    add("  -- and the parents themselves: every corpus file must have its row, or be named above as")
    add("  -- skipped.")
    for kind, entries, table in (("battles", battles, "battles"), ("companions", companions, "companions"),
                                 ("prophets", prophets, "prophets")):
        if not entries:
            continue
        add(f"  select count(*) into n_expected from (values")
        add(values_block([f"({q(slug)})" for slug, _ in entries], indent="      "))
        add("  ) as v(slug);")
        add(f"  select count(*) into n_actual from public.{table} t where t.slug in ("
            + ", ".join(q(slug) for slug, _ in entries) + ");")
        add("  if n_actual <> n_expected then")
        add(f"    raise exception '{kind}: % corpus entries, % rows after the load', n_expected, n_actual;")
        add("  end if;")
        add("")
    add("end $$;")
    add("")

    # ---- rows this file does not own ---------------------------------------
    add("-- Rows this file does not own are named, not deleted: a battle, companion or prophet with")
    add("-- stations in the table and no corpus file behind it is left exactly as it was, and the")
    add("-- report lists it.")
    add("do $$")
    add("declare r record;")
    add("begin")
    for label, parent, child, key in (
        ("battle", "battles", "battle_events", "battle_id"),
        ("companion", "companions", "companion_stories", "companion_id"),
        ("prophet", "prophets", "prophet_sections", "prophet_id"),
    ):
        entries = {"battles": battles, "companions": companions, "prophets": prophets}[parent]
        if not entries:
            continue
        add("  for r in")
        add(f"    select p.slug, count(s.id) as stations")
        add(f"    from public.{parent} p")
        add(f"    left join public.{child} s on s.{key} = p.id")
        add("    where p.slug not in (" + ", ".join(q(slug) for slug, _ in entries) + ")")
        add("    group by p.slug having count(s.id) > 0 order by p.slug")
        add("  loop")
        add(f"    raise notice '{label} outside the corpus, left untouched: % (% stations)', r.slug, r.stations;")
        add("  end loop;")
        add("")
    add("end $$;")
    add("")
    add("commit;")
    add("")
    return "\n".join(out)


def committed_loads(kind: str) -> list[pathlib.Path]:
    """Every committed migration that loads this kind, newest name last."""
    return sorted((ROOT / "supabase" / "migrations").glob("*_narrative_corpus_*_" + kind + ".sql"))


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true", help="fail if no committed load migration matches the corpus")
    parser.add_argument(
        "--stamp",
        help="write NEW migrations named <stamp>_narrative_corpus_reseed_<kind>.sql instead of rewriting the "
        "canonical load files. This is the re-seed path: a load file already recorded in schema_migrations must "
        "stay as the record of what ran then, so the re-seed gets its own version.",
    )
    args = parser.parse_args()
    if args.check and args.stamp:
        parser.error("--check and --stamp are different questions; ask one at a time")

    if args.check:
        stale: list[str] = []
        for kind in OUTS:
            sql = build({kind})
            match = next((p for p in reversed(committed_loads(kind)) if p.read_text() == sql), None)
            if match is None:
                stale.append(kind)
            else:
                print(f"{kind}: corpus matches {match.relative_to(ROOT)}")
        if stale:
            print(
                "no committed load migration matches the corpus for: "
                + ", ".join(stale)
                + " - run scripts/generate-narrative-corpus-load.py --stamp <yyyymmddhhmm> and commit the result",
                file=sys.stderr,
            )
            return 1
        print(f"all {len(OUTS)} kinds have a committed load migration that matches the corpus")
        return 0

    if args.stamp:
        if not args.stamp.isdigit() or len(args.stamp) != 14:
            parser.error("--stamp must be 14 digits, yyyymmddhhmmss")
        # A migration version has to be unique across the repository, and three files written from one
        # stamp share it. The gate says so: "Supabase migration version prefixes must be unique across
        # the entire repository". So the stamp names the moment and each kind takes the next second.
        targets = {}
        for index, kind in enumerate(OUTS):
            version = str(int(args.stamp) + index)
            targets[kind] = ROOT / "supabase" / "migrations" / f"{version}_narrative_corpus_reseed_{kind}.sql"
    else:
        targets = dict(OUTS)

    for kind, path in targets.items():
        if args.stamp and path.exists():
            parser.error(f"refusing to overwrite an existing migration: {path.relative_to(ROOT)}")
        sql = build({kind})
        path.write_text(sql)
        print(f"wrote {path.relative_to(ROOT)}: {len(sql.encode()):,} bytes")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
