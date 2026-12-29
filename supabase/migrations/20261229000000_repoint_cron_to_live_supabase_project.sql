-- Repoint every active pg_cron job at the live Supabase project.
--
-- The project was replaced on 2026-12-29 and the old host no longer resolves, so every job
-- that still posts to it fails silently at its schedule. Earlier repoints named two jobs; this
-- one covers every active job, because the URL is the same fact for all of them and a job
-- added later would otherwise be missed again.
--
-- Only the host is replaced. Schedules, headers, bodies and the private bearer values are the
-- job's own and are left exactly as they were.

DO $migration$
DECLARE
  v_job record;
  v_changed integer := 0;
BEGIN
  -- A database without pg_cron has no cron.job at all. A database with a cron.job that has no
  -- command column is a replay stub, not a scheduler: there is nothing to repoint and the loop
  -- below would fail on the missing column rather than on anything real.
  IF to_regclass('cron.job') IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'cron' AND table_name = 'job' AND column_name = 'command'
     )
  THEN
    FOR v_job IN
      SELECT jobid, command
      FROM cron.job
      WHERE command LIKE '%https://zqtssvlvmkzeeyqghqfk.supabase.co%'
    LOOP
      PERFORM cron.alter_job(
        job_id := v_job.jobid,
        command := replace(
          v_job.command,
          'https://zqtssvlvmkzeeyqghqfk.supabase.co',
          'https://ntflviervzcsrxndbpuk.supabase.co'
        )
      );
      v_changed := v_changed + 1;
    END LOOP;
  END IF;
  RAISE NOTICE 'cron jobs repointed to the live project: %', v_changed;
END;
$migration$;
