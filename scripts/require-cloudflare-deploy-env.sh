#!/usr/bin/env bash
# Check presence only. Never print a secret or contact Cloudflare from this check.
set -euo pipefail
missing=0
for name in CLOUDFLARE_API_TOKEN CLOUDFLARE_ACCOUNT_ID; do
  if [[ -z "${!name:-}" ]]; then
    echo "::error::$name is not configured. No Worker was deployed."
    missing=1
  fi
done
exit "$missing"
