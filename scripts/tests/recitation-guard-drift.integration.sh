#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
CONTAINER_NAME="zikr-recitation-guard-${GITHUB_RUN_ID:-local}-${GITHUB_RUN_ATTEMPT:-1}"
FIXTURES_CSV="$(mktemp)"
trap 'docker rm -f "$CONTAINER_NAME" >/dev/null 2>&1 || true; rm -f "$FIXTURES_CSV"' EXIT

# The TypeScript side writes the expectations. It is the definition; SQL is the restatement, and
# this test exists to hold the restatement to it.
cd "$ROOT_DIR"
node --import tsx scripts/tests/recitation-guard-fixtures.ts --csv > "$FIXTURES_CSV"
if [ "$(wc -l < "$FIXTURES_CSV")" -lt 5 ]; then
  echo "the fixture list did not generate: $(cat "$FIXTURES_CSV")" >&2
  exit 1
fi

docker run --detach \
  --name "$CONTAINER_NAME" \
  --env POSTGRES_PASSWORD=postgres \
  --env POSTGRES_DB=zikr_recitation_guard_test \
  --volume "$ROOT_DIR:/workspace:ro" \
  postgres:17 >/dev/null

ready=0
for _ in $(seq 1 40); do
  if docker exec "$CONTAINER_NAME" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d zikr_recitation_guard_test -c "SELECT 1" >/dev/null 2>&1; then
    ready=1
    break
  fi
  sleep 1
done
if [[ "$ready" != "1" ]]; then
  docker logs "$CONTAINER_NAME"
  echo "PostgreSQL recitation-guard test container did not become ready." >&2
  exit 1
fi

psql=(docker exec -i "$CONTAINER_NAME" psql -X -v ON_ERROR_STOP=1 -U postgres -d zikr_recitation_guard_test)

"${psql[@]}" -c "create table recitation_guard_fixtures (id text primary key, content jsonb not null, ts_states boolean not null, why text not null);"
docker cp "$FIXTURES_CSV" "$CONTAINER_NAME:/tmp/fixtures.csv"
docker exec "$CONTAINER_NAME" psql -X -v ON_ERROR_STOP=1 -U postgres -d zikr_recitation_guard_test \
  -c "\copy recitation_guard_fixtures (id, content, ts_states, why) from '/tmp/fixtures.csv' with (format csv, header true)"
"${psql[@]}" -f /workspace/supabase/migrations/20261222170000_video_request_states_its_recitation.sql
"${psql[@]}" -f /workspace/scripts/tests/recitation-guard-drift.integration.sql

echo "Recitation declaration drift test passed: the TypeScript definition and the SQL restatement agree."
