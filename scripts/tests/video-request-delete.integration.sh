#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
CONTAINER_NAME="zikr-video-request-delete-${GITHUB_RUN_ID:-local}-${GITHUB_RUN_ATTEMPT:-1}"

# A failure used to say only what psql said, so a container that died mid-run reported "the database
# system is shutting down" and nothing about why. Print the container's own record on any failure:
# how it exited, whether the kernel killed it for memory, and its last log lines.
diagnose() {
  local status=$?
  if [[ "$status" -ne 0 ]]; then
    {
      echo "::group::PostgreSQL container diagnostics (exit $status)"
      docker inspect --format 'state={{.State.Status}} oom_killed={{.State.OOMKilled}} exit_code={{.State.ExitCode}} error={{.State.Error}} restarts={{.RestartCount}}' "$CONTAINER_NAME" 2>&1 || true
      echo '--- docker logs (last 200 lines) ---'
      docker logs --tail 200 "$CONTAINER_NAME" 2>&1 || true
      echo '--- host memory ---'
      free -m 2>&1 || true
      echo "::endgroup::"
    } >&2
  fi
  return "$status"
}
cleanup() { docker rm -f "$CONTAINER_NAME" >/dev/null 2>&1 || true; }
trap diagnose ERR
trap cleanup EXIT

docker run --detach \
  --name "$CONTAINER_NAME" \
  --env POSTGRES_PASSWORD=postgres \
  --env POSTGRES_DB=zikr_video_delete_test \
  --volume "$ROOT_DIR:/workspace:ro" \
  postgres:17 >/dev/null

# The postgres image starts a temporary server while it initialises the cluster, answers queries
# against it, and then shuts it down before starting the real one. A wait that accepts the first
# successful `SELECT 1` therefore accepts a server that is about to stop, which is exactly the
# "database system is shutting down" this step has failed with: the readiness check passed during
# initialisation and the migrations ran against the temporary server.
#
# Readiness here is the same postmaster answering twice, two seconds apart. A server that is about
# to shut down cannot do that, and one that was restarted reports a different start time.
postmaster_start() {
  docker exec "$CONTAINER_NAME" psql -X -q -t -A -v ON_ERROR_STOP=1 -U postgres -d zikr_video_delete_test \
    -c "SELECT pg_postmaster_start_time()" 2>/dev/null | tr -d '[:space:]'
}
# The image logs this once for the temporary server and once for the real one, so two lines means the
# real server is the one that is up. The count is read from the container, not inferred from a query.
ready_line_count() {
  docker logs "$CONTAINER_NAME" 2>&1 | grep -c "database system is ready to accept connections" || true
}
ready=0
for attempt in $(seq 1 40); do
  if [[ "$(ready_line_count)" -lt 2 ]]; then
    sleep 1
    continue
  fi
  first_start="$(postmaster_start || true)"
  if [[ -n "$first_start" ]]; then
    sleep 2
    second_start="$(postmaster_start || true)"
    if [[ -n "$second_start" && "$first_start" == "$second_start" ]]; then
      ready=1
      break
    fi
  fi
  sleep 1
done
if [[ "$ready" != "1" ]]; then
  echo "PostgreSQL video-request delete test container did not become ready: no postmaster answered twice two seconds apart." >&2
  false # lets the ERR trap print the container's own record before the script stops
fi

psql=(docker exec "$CONTAINER_NAME" psql -X -v ON_ERROR_STOP=1 -U postgres -d zikr_video_delete_test)
"${psql[@]}" -f /workspace/scripts/tests/video-request-delete.integration-setup.sql
"${psql[@]}" -f /workspace/supabase/migrations/20261116090000_admin_delete_unreferenced_video_generation_request.sql
"${psql[@]}" -f /workspace/supabase/migrations/20261120170000_preserve_video_request_media_references.sql
"${psql[@]}" -f /workspace/supabase/migrations/20261121080000_enable_safe_qa_failed_video_asset_deletion.sql
"${psql[@]}" -f /workspace/supabase/migrations/20261121095418_allow_safe_unapproved_review_video_deletion.sql
"${psql[@]}" -f /workspace/scripts/tests/video-request-delete.integration.sql

# A queue reference that commits first must make the waiting deletion fail.
"${psql[@]}" -c "INSERT INTO public.video_generation_requests (id, updated_at, status) VALUES ('10000000-0000-4000-8000-000000000009', '2026-11-01T00:00:00Z', 'failed')"
"${psql[@]}" > /tmp/zikr-video-reference-first.log 2>&1 <<'SQL' &
BEGIN;
INSERT INTO public.social_publish_queue (content_id)
VALUES ('10000000-0000-4000-8000-000000000009');
SELECT pg_sleep(2);
COMMIT;
SQL
reference_pid=$!
sleep 0.25
"${psql[@]}" <<'SQL'
DO $$
BEGIN
  BEGIN
    PERFORM * FROM public.admin_delete_unreferenced_video_generation_request(
      '10000000-0000-4000-8000-000000000009', '2026-11-01T00:00:00Z'
    );
    RAISE EXCEPTION 'delete unexpectedly passed a concurrent committed reference';
  EXCEPTION WHEN foreign_key_violation THEN
    NULL;
  END;
END;
$$;
SQL
wait "$reference_pid"

# A deletion that obtains the advisory lock first must make the waiting
# reference insert fail after the request is committed as deleted.
"${psql[@]}" -c "INSERT INTO public.video_generation_requests (id, updated_at, status) VALUES ('10000000-0000-4000-8000-000000000010', '2026-11-01T00:00:00Z', 'failed')"
"${psql[@]}" > /tmp/zikr-video-delete-first.log 2>&1 <<'SQL' &
BEGIN;
SELECT pg_catalog.pg_advisory_xact_lock(
  pg_catalog.hashtextextended('10000000-0000-4000-8000-000000000010', 741953)
);
SELECT * FROM public.admin_delete_unreferenced_video_generation_request(
  '10000000-0000-4000-8000-000000000010', '2026-11-01T00:00:00Z'
);
SELECT pg_sleep(2);
COMMIT;
SQL
delete_pid=$!
sleep 0.25
"${psql[@]}" <<'SQL'
DO $$
BEGIN
  BEGIN
    INSERT INTO public.social_publish_queue (content_id)
    VALUES ('10000000-0000-4000-8000-000000000010');
    RAISE EXCEPTION 'reference unexpectedly passed a concurrent committed deletion';
  EXCEPTION WHEN foreign_key_violation THEN
    NULL;
  END;
END;
$$;
SQL
wait "$delete_pid"
echo "VIDEO_REQUEST_REFERENCE_RACE_INTEGRATION_PASSED"
