#!/usr/bin/env bash
# finishchar.sh <slug> [--publish]
#
# Takes a character whose six block PNGs already exist in
# /workspace/stage/public/video/shows/characters/<slug>/ and does the whole shared
# tail in one command, refusing at the first failure:
#
#   1. gate all six blocks with verify_blocks.py and print one line per block;
#   2. write <slug>-STATE.md recording which blocks exist and what each measured;
#   3. --publish: copy the character into the repo clone, run
#      scripts/build-image-variants.mjs (no --prune, so no entry is ever dropped
#      for a file the scan could not see), then stage/push.sh, which opens or
#      finds the pull request and exits non-zero unless the PR is confirmed open
#      on the commit it pushed.
#
# What this does NOT do, deliberately: draw, cut, or measure an anchor.
# The drawing is `tools image edit` with a prompt per block, the cutting is
# per-kind because the four angles, the 2x3 expressions grid, the five poses and
# the three blink states have different layouts, and the iris row and blink
# anchor are measured and recorded by a person, per the canon.
set -euo pipefail
BUILD=$(cd "$(dirname "$0")" && pwd)
STAGE=${STAGE:-/workspace/stage}
CHARS=$STAGE/public/video/shows/characters
REPO=${REPO:-/tmp/Zikr}

SLUG=${1:-}
PUBLISH=0
for a in "$@"; do [ "$a" = "--publish" ] && PUBLISH=1; done
if [ -z "$SLUG" ]; then echo "usage: finishchar.sh <slug> [--publish]" >&2; exit 2; fi
DIR=$CHARS/$SLUG
if [ ! -d "$DIR" ]; then echo "FATAL: no character directory $DIR" >&2; exit 2; fi

echo "== $SLUG =="
set +e
python3 "$BUILD/finishchar_gate.py" "$SLUG" "$DIR"
GATE=$?
set -e
if [ $GATE -ne 0 ]; then
  echo "REFUSED: at least one block is missing or failed its check. Nothing published."
  exit 1
fi

if [ $PUBLISH -eq 1 ]; then
  if [ ! -d "$REPO/scripts" ]; then echo "FATAL: no repo clone at $REPO (set REPO=)" >&2; exit 2; fi
  echo "== copying $SLUG into $REPO =="
  mkdir -p "$REPO/public/video/shows/characters/$SLUG"
  cp -f "$DIR"/*.png "$REPO/public/video/shows/characters/$SLUG"/
  BEFORE=$(python3 - "$REPO/src/lib/images/variant-manifest.json" <<'PY'
import json,sys
print(len(json.load(open(sys.argv[1]))))
PY
)
  ( cd "$REPO" && node scripts/build-image-variants.mjs >/tmp/finishchar-variants.log 2>&1 ) || {
    echo "REFUSED: the variant builder failed, see /tmp/finishchar-variants.log"; exit 1; }
  AFTER=$(python3 - "$REPO/src/lib/images/variant-manifest.json" <<'PY'
import json,sys
print(len(json.load(open(sys.argv[1]))))
PY
)
  echo "manifest keys: $BEFORE -> $AFTER"
  if [ "$AFTER" -lt "$BEFORE" ]; then echo "REFUSED: the manifest lost keys. Nothing published."; exit 1; fi
  echo "== publishing =="
  SRC="$STAGE" "$STAGE/push.sh"
fi
