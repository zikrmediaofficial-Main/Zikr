#!/usr/bin/env bash
# Full project snapshot, independent of GitHub.
#
#   scripts/backup/snapshot.sh "<phase label>" [output dir]
#
# Produces one .tar.gz holding: a git bundle of every branch, the working tree
# (no node_modules, no .next, no .git, no secret files), the content and data
# directories, the env var NAMES only, and a manifest with the phase, the commit
# and a sha256 for every part. Nothing in it is public; it is meant for a
# private storage bucket.
set -euo pipefail

PHASE="${1:?usage: snapshot.sh \"<phase label>\" [output dir]}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT="${2:-$ROOT/.backups}"
WORK="$OUT/snapshot-$STAMP"
mkdir -p "$WORK"

echo "[backup] repo: $ROOT"
echo "[backup] phase: $PHASE"
echo "[backup] stamp: $STAMP"

git -C "$ROOT" bundle create "$WORK/repo.bundle" --all >/dev/null
git -C "$ROOT" rev-parse HEAD > "$WORK/head.txt"
git -C "$ROOT" branch -a > "$WORK/branches.txt"
git -C "$ROOT" log --oneline -50 > "$WORK/recent-commits.txt"

# Working tree without the heavy or secret paths. .env* is excluded on purpose;
# only the variable names are kept, in env-names.txt.
# Tracked history lives in repo.bundle, so the worktree part only carries what
# the bundle cannot: uncommitted and untracked files.
{
  git -C "$ROOT" diff --name-only HEAD || true
  git -C "$ROOT" ls-files -o --exclude-standard || true
} | sort -u | grep -vE '^(\.env|node_modules/|\.next/|\.backups/)' > "$WORK/worktree-files.txt" || true
if [ -s "$WORK/worktree-files.txt" ]; then
  tar -czf "$WORK/worktree.tar.gz" -C "$ROOT" -T "$WORK/worktree-files.txt"
fi

# Content and data directories, kept separately so they can be restored alone.
for dir in content public/offline-content public/mushaf supabase/migrations; do
  if [ -d "$ROOT/$dir" ]; then
    name="$(echo "$dir" | tr '/' '-')"
    tar -czf "$WORK/$name.tar.gz" -C "$ROOT" "$dir"
  fi
done

# Env var names only, never values.
{
  find "$ROOT" -maxdepth 1 -name '.env*' -printf '%f\n' | sort
} > "$WORK/env-files.txt"
grep -hoE '^[A-Za-z_][A-Za-z0-9_]*=' "$ROOT"/.env* 2>/dev/null | tr -d '=' | sort -u > "$WORK/env-names.txt" || true
if [ ! -s "$WORK/env-names.txt" ] && [ -f "$ROOT/.env.example" ]; then
  grep -hoE '^[A-Za-z_][A-Za-z0-9_]*=' "$ROOT/.env.example" | tr -d '=' | sort -u > "$WORK/env-names.txt"
fi

python3 - "$WORK" "$PHASE" "$STAMP" "$ROOT" <<'PY'
import hashlib, json, os, subprocess, sys
work, phase, stamp, root = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4]
parts = []
for name in sorted(os.listdir(work)):
    path = os.path.join(work, name)
    if not os.path.isfile(path) or name == "manifest.json":
        continue
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    parts.append({"file": name, "bytes": os.path.getsize(path), "sha256": digest.hexdigest()})
def git(*args):
    try:
        return subprocess.check_output(["git", "-C", root, *args], text=True).strip()
    except Exception:
        return ""
manifest = {
    "phase": phase,
    "stamp": stamp,
    "commit": git("rev-parse", "HEAD"),
    "branch": git("rev-parse", "--abbrev-ref", "HEAD"),
    "branches": git("branch", "--format=%(refname:short)").splitlines(),
    "parts": parts,
}
with open(os.path.join(work, "manifest.json"), "w", encoding="utf-8") as handle:
    json.dump(manifest, handle, ensure_ascii=False, indent=2)
print(json.dumps({"parts": len(parts), "commit": manifest["commit"]}, ensure_ascii=False))
PY

echo "[backup] parts ready in $WORK"
echo "[backup] total bytes: $(du -sb "$WORK" | cut -f1)"
echo "$WORK"
