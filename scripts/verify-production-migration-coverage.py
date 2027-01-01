#!/usr/bin/env python3
"""Fail the release unless production records every migration the release ships.

Scope: when RELEASE_BASELINE_SHA is set to the commit production is actually serving,
the check covers the migrations this release adds or changes since that commit, which is
what "the release ships" means. Without it the check keeps its old whole-repository
behaviour, so a missing baseline can never silently shrink the gate to nothing.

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
BASELINE = os.environ.get("RELEASE_BASELINE_SHA", "").strip()
FULL_SWEEP = os.environ.get("MIGRATION_COVERAGE_FULL_SWEEP", "").strip() == "1"
# On a pull request the files that matter are the ones already on the branch it merges into: the
# pull request's own new migration is expected to be unapplied until it lands, and a check that
# failed for it would be red on every migration anyone ever writes.
FILES_FROM = os.environ.get("MIGRATION_FILES_FROM", "").strip()


def shipped_versions() -> "list[str] | None":
    """Versions of the migration files this release adds or changes.

    Returns None when there is no usable baseline, which means the caller keeps the
    whole-repository check. A baseline that is not an ancestor of HEAD is unusable and
    is reported rather than trusted.
    """
    if not BASELINE or FULL_SWEEP:
        return None
    if not re.fullmatch(r"[0-9a-f]{40}", BASELINE):
        print(f"::warning title=Unusable migration baseline::RELEASE_BASELINE_SHA is not a full SHA: {BASELINE!r}. Checking every migration instead.", file=sys.stderr)
        return None
    ancestor = subprocess.run(["git", "merge-base", "--is-ancestor", BASELINE, "HEAD"], capture_output=True)
    if ancestor.returncode != 0:
        print(f"::warning title=Unusable migration baseline::{BASELINE} is not an ancestor of HEAD. Checking every migration instead.", file=sys.stderr)
        return None
    changed = subprocess.run(
        ["git", "diff", "--name-only", f"{BASELINE}..HEAD", "--", "supabase/migrations"],
        check=True, capture_output=True, text=True,
    )
    versions = set()
    for line in changed.stdout.splitlines():
        match = re.match(r"^(\d{14})_", os.path.basename(line.strip()))
        if match:
            versions.add(match.group(1))
    return sorted(versions)


def local_versions() -> "dict[str, list[str]]":
    paths = glob.glob(MIGRATIONS)
    if FILES_FROM:
        listed = subprocess.run(
            ["git", "ls-tree", "--name-only", FILES_FROM, "supabase/migrations/"],
            capture_output=True,
            text=True,
        )
        if listed.returncode != 0:
            raise RuntimeError(
                f"could not list supabase/migrations at {FILES_FROM}, so nothing was compared: "
                + (listed.stderr or listed.stdout or "no output").strip()[:300]
            )
        paths = [line.strip() for line in listed.stdout.splitlines() if line.strip().endswith(".sql")]
    versions = {}
    for path in paths:
        match = re.match(r"^(\d{14})_", os.path.basename(path))
        if match:
            versions.setdefault(match.group(1), []).append(os.path.basename(path))
    return dict(sorted(versions.items()))


def applied_versions() -> "set[str]":
    """Production's recorded versions, or a refusal that says the question was not answered.

    A query that fails is not an empty history. The two used to arrive here as the same thing -
    an empty set, and therefore every migration "missing" - so a Management API outage read as
    a database that had never been migrated. This raises instead, and the caller says which.
    """
    result = subprocess.run(
        [
            sys.executable,
            "scripts/supabase-management-sql.py",
            "SELECT version FROM supabase_migrations.schema_migrations ORDER BY version",
        ],
        capture_output=True,
        text=True,
    )
    if result.returncode != 0:
        raise RuntimeError(
            "could not read supabase_migrations.schema_migrations, so nothing was compared: "
            + (result.stderr or result.stdout or "no output").strip()[:500]
        )
    versions = {line.strip() for line in result.stdout.splitlines() if line.strip()}
    if not versions:
        raise RuntimeError(
            "supabase_migrations.schema_migrations came back empty; production has applied migrations, "
            "so this is a failed read rather than a database with no history"
        )
    return versions


def ledger_report(
    everything: "dict[str, list[str]]",
    checked: "dict[str, list[str]]",
    applied: "set[str]",
    scope: str,
) -> "tuple[list[str], int]":
    """The ledger: four numbers, two lists, and the exit code those lists earn.

    Both lists are printed every run. A report that shows only the missing migrations cannot be told
    from a report that found none, and the list in the other direction - a version the database
    records with no file behind it - is history, not a failure: it is printed and it does not fail the
    run. Only a file the repository ships that production never recorded fails, because that is the
    shape of the failure this repository spent 2026-12-31 discovering.
    """
    missing = [version for version in checked if version not in applied]
    unrecorded = sorted(version for version in applied if version not in everything)
    lines = [
        f"migration ledger ({scope}): {len(everything)} version(s) in the repository, "
        f"{len(checked)} checked, {len(applied)} recorded in supabase_migrations.schema_migrations",
        f"  repository files with NO recorded version: {len(missing)}",
    ]
    for version in missing:
        lines.append("    " + ", ".join(sorted(checked[version])))
    lines.append(f"  recorded versions with NO repository file: {len(unrecorded)}")
    for version in unrecorded:
        lines.append("    " + version)
    return lines, (1 if missing else 0)


def main() -> int:
    everything = local_versions()
    shipped = shipped_versions()
    scope = "whole repository"
    checked = everything
    if shipped is not None:
        wanted = set(shipped)
        checked = {version: files for version, files in everything.items() if version in wanted}
        scope = f"migrations changed since {BASELINE[:12]}"
        if not checked:
            print(f"PASS: this release ships no migration changes since {BASELINE[:12]}; nothing to prove.")
            return 0
    if not everything:
        print(f"::error title=No local migrations::No {MIGRATIONS} files were found to verify.", file=sys.stderr)
        return 1
    try:
        applied = applied_versions()
    except RuntimeError as error:
        print(f"::error title=Migration coverage could not be measured::{error}", file=sys.stderr)
        return 1
    lines, code = ledger_report(everything, checked, applied, scope)
    print("\n".join(lines))
    if code != 0:
        missing = [version for version in checked if version not in applied]
        print(
            "::error title=Production is missing migrations this release ships::"
            + ", ".join(name for version in missing for name in sorted(checked[version]))
            + " - the Supabase GitHub integration has not applied them yet. Re-run the release once it has, or apply them deliberately.",
            file=sys.stderr,
        )
        return 1
    print(f"PASS: production records all {len(checked)} checked migrations ({scope}); {len(applied)} versions are recorded in production.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
