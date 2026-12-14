#!/usr/bin/env python3
"""Fail the release unless production records every migration the release ships.

The release used to push pending migrations with the database password. That password no
longer authenticates and the direct endpoint is IPv6-only, so the push can never run from a
GitHub runner. The Supabase GitHub integration applies migrations when they land on main;
this check is the gate that proves it, through the IPv4 Management API.
"""
import glob
import os
import re
import subprocess
import sys

MIGRATIONS = "supabase/migrations/*.sql"


def local_versions() -> "dict[str, list[str]]":
    versions = {}
    for path in glob.glob(MIGRATIONS):
        match = re.match(r"^(\d{14})_", os.path.basename(path))
        if match:
            versions.setdefault(match.group(1), []).append(os.path.basename(path))
    return dict(sorted(versions.items()))


def applied_versions() -> "set[str]":
    result = subprocess.run(
        [
            sys.executable,
            "scripts/supabase-management-sql.py",
            "SELECT version FROM supabase_migrations.schema_migrations ORDER BY version",
        ],
        check=True,
        capture_output=True,
        text=True,
    )
    return {line.strip() for line in result.stdout.splitlines() if line.strip()}


def main() -> int:
    local = local_versions()
    if not local:
        print(f"::error title=No local migrations::No {MIGRATIONS} files were found to verify.", file=sys.stderr)
        return 1
    applied = applied_versions()
    missing = [version for version in local if version not in applied]
    if missing:
        print(
            "::error title=Production is missing migrations this release ships::"
            + ", ".join(name for version in missing for name in sorted(local[version]))
            + " — the Supabase GitHub integration has not applied them yet. Re-run the release once it has, or apply them deliberately.",
            file=sys.stderr,
        )
        return 1
    print(f"PASS: production records all {len(local)} migrations this release ships.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
