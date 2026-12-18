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
# The conflict-marker scan reads the whole tracked tree, not the workflow directory.
#
# It was scoped to .github/workflows because that is where the 2026-12-15 break happened: main
# carried preview-contrast.yml with three committed markers, and a workflow that cannot be parsed
# fails at creation with no jobs, which reads as a failed run. But a marker in src/ or scripts/ is
# just as committable and nothing else in the repo looks for one, so a scan that covers only the
# directory where the last break happened is a scan that is right until it is wrong somewhere else.
#
# A real conflict block always carries an opening or closing marker, so those two are what the
# tree-wide pass looks for. A bare ======= line is also a marker inside a workflow, where it cannot
# be anything else, so that case keeps its own scoped pass below.
if git grep -n -I -E '^[[:blank:]]*(<{7}|>{7})([[:blank:]]|$)' -- .; then
  echo '::error::Unresolved merge conflict marker in a tracked file.'
  failed=1
else
  grep_status=$?
  if [ "$grep_status" -ne 1 ]; then exit "$grep_status"; fi
fi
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
