#!/usr/bin/env python3
"""Run one read-only SQL statement against production through the Supabase
Management API's read-only query endpoint and print the rows in `psql -At -F '|'` shape.

The release gate used to reach production only through psql on
db.<ref>.supabase.co, which resolves to IPv6 only; GitHub runners have no IPv6
route, so that step failed with "Network is unreachable" no matter the
credentials. The Management API is IPv4 and uses the access token, so the same
assertions can run without the database password.
"""
import json
import os
import subprocess
import sys
import urllib.error
import urllib.request

PROJECT_REF = os.environ.get("EXPECTED_PROJECT_REF", "").strip()
TOKEN = os.environ.get("SUPABASE_ACCESS_TOKEN", "").strip()
DB_URL = os.environ.get("SUPABASE_DB_URL", "").strip()


def fail(message: str) -> "None":
    print(message, file=sys.stderr)
    sys.exit(1)


def run_sql(sql: str):
    if not PROJECT_REF:
        fail("EXPECTED_PROJECT_REF is required for the Management API path.")
    if not TOKEN:
        fail("SUPABASE_ACCESS_TOKEN is required for the Management API path.")
    payload = json.dumps({"query": sql}).encode("utf-8")
    request = urllib.request.Request(
        f"https://api.supabase.com/v1/projects/{PROJECT_REF}/database/query/read-only",
        data=payload,
        headers={
            "Authorization": f"Bearer {TOKEN}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            return json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as error:
        body = error.read().decode("utf-8", "replace")
        fail(f"MANAGEMENT_API_ERROR: HTTP {error.code}: {body[:400]}")
    except Exception as error:  # noqa: BLE001 - surfaced verbatim to the gate log
        fail(f"MANAGEMENT_API_ERROR: {error}")


def run_sql_over_psql(sql: str):
    """Run the statement over a real connection when one is configured.

    The Management API path exists because db.<ref>.supabase.co is IPv6-only and a
    GitHub runner has no IPv6 route. The IPv4 session pooler answers psql from the
    same runner, so when SUPABASE_DB_URL is set the statement goes over the database
    itself and the release does not depend on an access token that can lose its
    database permission. Rows print in the same shape as the API path.
    """
    result = subprocess.run(
        ["psql", DB_URL, "-X", "-q", "-v", "ON_ERROR_STOP=1", "-A", "-t", "-F", "|", "-c", sql],
        capture_output=True,
        text=True,
    )
    if result.returncode != 0:
        fail(f"PSQL_ERROR: {result.stderr.strip()[:400]}")
    return [line.split("|") for line in result.stdout.splitlines() if line.strip()]


def main() -> None:
    sql = sys.argv[1] if len(sys.argv) > 1 else sys.stdin.read()
    if not sql.strip():
        fail("MANAGEMENT_API_ERROR: empty SQL statement.")
    rows = run_sql_over_psql(sql) if DB_URL else run_sql(sql)
    if isinstance(rows, dict):
        message = rows.get("message")
        if isinstance(message, str):
            fail(f"MANAGEMENT_API_ERROR: {message}")
        rows = message or []
    for row in rows or []:
        if isinstance(row, dict):
            values = ["" if value is None else str(value) for value in row.values()]
        else:
            values = ["" if value is None else str(value) for value in row]
        print("|".join(values))


if __name__ == "__main__":
    main()
