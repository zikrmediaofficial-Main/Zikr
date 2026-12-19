-- Every UPDATE of a queue row leaves a timestamp.
--
-- 19 Dec 2026: queue row 772dee31-30c7-4a45-a752-ed9fb5c17d98 moved from `failed` back to
-- `pending` with nobody able to say who did it. The only reason it was visible at all is that
-- `updated_at` had NOT moved - so the write had bypassed the application. That is an instrument
-- that worked by luck: had the writer set the timestamp, the change would have looked exactly like
-- an application write and nothing would ever have been noticed.
--
-- video_generation_requests had no updated_at trigger. Neither did the other queue tables. The only
-- trigger on the table was a BEFORE INSERT source guard, so a direct SQL write could change status
-- and leave the row's version untouched - and the row's version is what every optimistic-concurrency
-- filter in the app compares against.
--
-- With this in place, an unaudited write is a thing that can be queried for: a row whose updated_at
-- moved with no admin_audit_events row naming it and no application path that could have written it.
-- That is a control; "the writer forgot the timestamp" is not.
--
-- Scope: the queue tables. Other tables that carry updated_at without a trigger are content and
-- admin tables, and widening this to all of them is a separate decision - a trigger on every table
-- changes the version of rows that some guards deliberately hold still (see the QA revalidation
-- path, which does not bump updated_at on purpose so a concurrent pass keeps its guard). The queue
-- is where a silent write costs a film, so the queue is where this starts.
--
-- The function already exists and is used by battles, hadiths and others; this migration reuses it
-- rather than defining a second one. Idempotent: re-running drops and recreates each trigger.

DO $$
DECLARE
  target text;
  trigger_name text;
BEGIN
  FOREACH target IN ARRAY ARRAY[
    'video_generation_requests',
    'content_publish_queue',
    'social_publish_queue',
    'content_agent_queue'
  ]
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = target AND column_name = 'updated_at'
    ) THEN
      RAISE NOTICE 'skipping %: it has no updated_at column', target;
      CONTINUE;
    END IF;

    trigger_name := target || '_touch_updated_at';
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.%I', trigger_name, target);
    EXECUTE format(
      'CREATE TRIGGER %I BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION update_updated_at_column()',
      trigger_name, target
    );
    RAISE NOTICE 'installed % on %', trigger_name, target;
  END LOOP;
END $$;
