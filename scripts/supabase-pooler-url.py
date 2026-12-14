#!/usr/bin/env python3
"""Print the IPv4 pooler form of the production database URL.

GitHub runners have no IPv6 route, so a direct db.<ref>.supabase.co URL fails with
ECONNREFUSED on the AAAA address no matter the credentials. The Supabase pooler is
IPv4. The pooler requires the project-qualified user (postgres.<ref>) and its session
port, so the URL is rebuilt rather than patched in place.
"""
import os
import sys
from urllib.parse import quote, unquote, urlsplit, urlunsplit

PROJECT_REF = os.environ.get("EXPECTED_PROJECT_REF", "").strip()
REGION = os.environ.get("SUPABASE_REGION", "eu-west-2").strip()
PORT = os.environ.get("SUPABASE_POOLER_PORT", "5432").strip()


def main() -> int:
    raw = os.environ.get("SUPABASE_DB_URL", "").strip()
    if not raw:
        print("SUPABASE_DB_URL is required.", file=sys.stderr)
        return 1
    if not PROJECT_REF:
        print("EXPECTED_PROJECT_REF is required.", file=sys.stderr)
        return 1
    parts = urlsplit(raw)
    host = (parts.hostname or "").lower()
    direct = f"db.{PROJECT_REF}.supabase.co"
    pooler = f"aws-0-{REGION}.pooler.supabase.com"
    if host == pooler and (parts.username or "").startswith("postgres."):
        print(raw)
        return 0
    if host != direct:
        print(f"Unexpected database host {host!r}; refusing to rewrite.", file=sys.stderr)
        return 1
    user = f"postgres.{PROJECT_REF}"
    password = unquote(parts.password or "")
    netloc = f"{user}:{quote(password, safe='')}@{pooler}:{PORT}"
    print(urlunsplit((parts.scheme or "postgresql", netloc, parts.path or "/postgres", parts.query, "")))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
