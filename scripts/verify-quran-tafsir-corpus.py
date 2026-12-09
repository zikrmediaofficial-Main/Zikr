#!/usr/bin/env python3
"""Assert the source-verified Quran tafsir corpus is complete in production.

Runs through the IPv4 Management API for the same reason as the migration check: the
release no longer holds a working database password.

The corpus is the canonical "التفسير الميسر" edition, one row per ayah. Coverage is
asserted on that edition alone, so an additional edition of the same ayahs (the Quran
Foundation feed publishes quran.com editions under a different author label) cannot
fail a release, while a missing, duplicated or empty canonical ayah still does.
"""
import os
import subprocess
import sys

EXPECTED = int(os.environ.get("TAFSIR_EXPECTED_COUNT", "6236"))
CANONICAL_AUTHOR = "التفسير الميسر"

QUERY = f"""
SELECT
  (SELECT count(*) FROM public.quran_tafsir WHERE author = '{CANONICAL_AUTHOR}') AS canonical_rows,
  (SELECT count(DISTINCT (surah_id, ayah_number)) FROM public.quran_tafsir WHERE author = '{CANONICAL_AUTHOR}') AS canonical_ayahs,
  (SELECT count(*) FROM public.quran_tafsir WHERE author = '{CANONICAL_AUTHOR}' AND (tafsir_ar IS NULL OR length(trim(tafsir_ar)) = 0)) AS empty_canonical_rows,
  (SELECT count(*) FROM public.quran_tafsir) AS total_rows
"""


def main() -> int:
    result = subprocess.run(
        [sys.executable, "scripts/supabase-management-sql.py", QUERY],
        check=True,
        capture_output=True,
        text=True,
    )
    raw = result.stdout.strip().splitlines()[-1].strip() if result.stdout.strip() else ""
    try:
        canonical_rows, canonical_ayahs, empty_rows, total_rows = (int(part) for part in raw.split("|"))
    except ValueError:
        print(
            f"::error title=Unreadable tafsir counts::Expected 'canonical_rows|canonical_ayahs|empty|total', got {raw!r}.",
            file=sys.stderr,
        )
        return 1

    if canonical_rows != EXPECTED:
        print(
            f"::error title=Quran tafsir corpus incomplete::Production holds {canonical_rows} {CANONICAL_AUTHOR} rows; the source-verified corpus is {EXPECTED}.",
            file=sys.stderr,
        )
        return 1
    if canonical_ayahs != canonical_rows:
        print(
            f"::error title=Quran tafsir corpus has duplicate ayahs::{canonical_rows} {CANONICAL_AUTHOR} rows cover only {canonical_ayahs} distinct ayahs.",
            file=sys.stderr,
        )
        return 1
    if empty_rows:
        print(
            f"::error title=Quran tafsir corpus has empty rows::{empty_rows} {CANONICAL_AUTHOR} rows have no tafsir text.",
            file=sys.stderr,
        )
        return 1

    extra = total_rows - canonical_rows
    print(
        f"PASS: production holds all {EXPECTED} source-verified Quran tafsir rows, one per ayah"
        + (f" ({extra} additional edition rows present, not counted against coverage)." if extra else ".")
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
