#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
CONTAINER_NAME="zikr-recitation-guard-trigger-${GITHUB_RUN_ID:-local}-${GITHUB_RUN_ATTEMPT:-1}"
trap 'docker rm -f "$CONTAINER_NAME" >/dev/null 2>&1 || true' EXIT

docker run --detach \
  --name "$CONTAINER_NAME" \
  --env POSTGRES_PASSWORD=postgres \
  --env POSTGRES_DB=zikr_recitation_trigger_test \
  --volume "$ROOT_DIR:/workspace:ro" \
  postgres:17 >/dev/null

ready=0
for _ in $(seq 1 40); do
  if docker exec "$CONTAINER_NAME" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d zikr_recitation_trigger_test -c "SELECT 1" >/dev/null 2>&1; then
    ready=1
    break
  fi
  sleep 1
done
if [[ "$ready" != "1" ]]; then
  docker logs "$CONTAINER_NAME"
  echo "PostgreSQL recitation-trigger test container did not become ready." >&2
  exit 1
fi

psql=(docker exec -i "$CONTAINER_NAME" psql -X -v ON_ERROR_STOP=1 -U postgres -d zikr_recitation_trigger_test)

"${psql[@]}" -f /workspace/scripts/tests/video-request-recitation-guard.integration-setup.sql
"${psql[@]}" -f /workspace/supabase/migrations/20261222170000_video_request_states_its_recitation.sql
"${psql[@]}" -f /workspace/supabase/migrations/20261222180000_video_request_recitation_guard.sql
"${psql[@]}" -f /workspace/scripts/tests/video-request-recitation-guard.integration.sql

echo "Recitation creation-time guard passed: exempt doors open, declared rows accepted, undeclared rows refused before they exist."
