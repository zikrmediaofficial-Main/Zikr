#!/usr/bin/env bash
set -euo pipefail

cd "$(git rev-parse --show-toplevel)"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
archive="$work/actionlint.tar.gz"
# Fixed upstream release and independently pinned digest. CI runs on Ubuntu x64.
curl --proto '=https' --fail --silent --show-error --location --retry 2 --max-time 60 \
  'https://github.com/rhysd/actionlint/releases/download/v1.7.12/actionlint_1.7.12_linux_amd64.tar.gz' -o "$archive"
printf '%s  %s\n' '8aca8db96f1b94770f1b0d72b6dddcb1ebb8123cb3712530b08cc387b349a3d8' "$archive" | sha256sum --check --status
tar -xzf "$archive" -C "$work" actionlint
# The check owns workflow syntax and Actions expressions, including context and input names.
# Host-installed shellcheck and pyflakes are not part of this gate.
failed=0
if git grep -n -E '^[[:blank:]]*(<{7}|={7}|>{7})([[:blank:]]|$)' -- '.github/workflows/*.yml' '.github/workflows/*.yaml'; then
  echo '::error::Unresolved merge conflict marker in a workflow.'
  failed=1
else
  grep_status=$?
  if [ "$grep_status" -ne 1 ]; then exit "$grep_status"; fi
fi
if ! "$work/actionlint" -color=false -shellcheck= -pyflakes=; then
  failed=1
fi
exit "$failed"
