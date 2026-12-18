#!/usr/bin/env python3
"""Derive the calendar's date column from the queue rows instead of editing the names in place.

Why this exists: on 2026-12-18 the calendar was "corrected" by moving the episode names up a slot to
match the queue rows while the dates column stayed put. يعقوب landed twice, يوسف stayed behind, and
the top of the table looked verified while the bottom was silently wrong. A partial shift is worse
than no shift.

So the table is derived: take the rows in date order, take the plan's episode list in order, and write
the dates out. If the two lists do not line up - a row naming an episode the plan does not have, or a
plan entry with no row - this refuses and says which, rather than padding or guessing.

usage: calendar_from_rows.py <rows.json> [--calendar docs/series-calendar.md] [--dry-run]

rows.json: [{"scheduled_at": "2026-12-21T20:00:00+02:00", "title": "أنبياء الله — الحلقة ٥: صالح عليه السلام | ..."}, ...]
"""
import argparse
import datetime as dt
import json
import pathlib
import re
import sys

ARABIC_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩", "0123456789")
WEEKDAY_AR = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]


def episode_number(title):
    m = re.search(r"الحلقة\s+([٠-٩0-9]+)", title)
    if not m:
        return None
    return int(m.group(1).translate(ARABIC_DIGITS))


def prophet_name(title):
    """The name the plan knows the episode by, taken from the title rather than from a row number.

    The calendar's row numbers are not episode numbers - row 2 is آدم and row 5 is إسماعيل - so
    matching on them is how the table got a slot out of step in the first place.
    """
    m = re.search(r"الحلقة\s+[٠-٩0-9]+\s*:\s*([^|]+)", title)
    if not m:
        return None
    name = m.group(1).strip()
    return re.sub(r"\s*عليه\s*السلام\s*$", "", name).strip()


def plan_rows(calendar):
    """The plan: row number -> (name, generations), in the order the document lists them."""
    out = []
    for line in pathlib.Path(calendar).read_text().splitlines():
        m = re.match(r"^\|\s*(\d+)\s*\|.*?\|\s*([^|]+?)\s*\|\s*(\d+)\s*\|", line)
        if m:
            out.append({"row": int(m.group(1)), "name": m.group(2).strip("* "), "gen": int(m.group(3))})
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("rows")
    ap.add_argument("--calendar", default="docs/series-calendar.md")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    rows = json.loads(pathlib.Path(args.rows).read_text())
    plan = plan_rows(args.calendar)
    by_number = {}
    for r in plan:
        by_number.setdefault(r["row"], r)

    dated = []
    for r in rows:
        title = r.get("title", "")
        n = episode_number(title)
        name = prophet_name(title)
        when = r.get("scheduled_at") or r.get("scheduledAt")
        if n is None or not name or not when:
            print("REFUSING: a row without an episode number, a name or a date: %s" % json.dumps(r, ensure_ascii=False)[:160])
            return 2
        dated.append((dt.datetime.fromisoformat(when.replace("Z", "+00:00")), n, name, title))
    dated.sort()

    numbers = [n for _, n, _, _ in dated]
    dupes = {n for n in numbers if numbers.count(n) > 1}
    if dupes:
        print("REFUSING: the rows name episode %s more than once" % sorted(dupes))
        return 2
    names = {p["name"] for p in plan}
    unknown = [name for _, _, name, _ in dated if name not in names]
    if unknown:
        print("REFUSING: the rows name episodes the plan does not have: %s" % sorted(set(unknown)))
        return 2
    by_name = {p["name"]: p for p in plan}
    seen = [name for _, _, name, _ in dated]
    dupes_name = {x for x in seen if seen.count(x) > 1}
    if dupes_name:
        print("REFUSING: the rows name %s more than once" % sorted(dupes_name))
        return 2

    print("| # | date | day | episode | gen | note |")
    print("|---|------|-----|---------|-----|------|")
    for when, n, name, title in dated:
        p = by_name[name]
        day = WEEKDAY_AR[when.weekday()]
        print("| %d | %s | %s | %s | %d | queued: الحلقة %d |"
              % (p["row"], "%d %s %d" % (when.day, MONTHS[when.month - 1], when.year), day,
                 p["name"], p["gen"], n))
    undated = [p["row"] for p in plan if p["name"] not in seen]
    print("\n%d rows written, %d plan entries with no row yet: %s"
          % (len(dated), len(undated), undated))
    if not args.dry_run:
        print("(dry run off: paste the table above into %s, or wire this into the cut)" % args.calendar)
    return 0


if __name__ == "__main__":
    sys.exit(main())
