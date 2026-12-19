-- A hold that exists as a row, not as a message.
--
-- 19 Dec 2026: everyone was told to leave queue row 772dee31 alone until the motion threshold was
-- settled. The row was `failed`, and a failed row is unclaimable, so the hold held - until something
-- set the row back to `pending`, at which point the next worker tick could claim it and the hold was
-- gone. An instruction that lives in a message is not a hold: it depends on everyone remembering it
-- and on nobody writing to the row.
--
-- So the table gets a state that nothing claims: `held`. It is not a synonym for `failed` (a failure
-- is an outcome, a hold is a decision), and it is not `cancelled` (nobody stopped it, it is parked).
--
-- WHY NOTHING NEEDS TO CHANGE TO RESPECT IT: every query in this repository that selects
-- video_generation_requests by status uses an explicit allow-list - eq.completed, eq.processing,
-- eq.pending, eq.retry_wait, in.(processing,retry_wait) - so a value that appears in none of them is
-- excluded by construction rather than by remembering to exclude it. scripts/tests/video-queue-held-
-- state.test.ts asserts that: it reads the tree, finds every status filter on this table, and fails
-- if one is a denylist or if one names `held`. That test is what keeps this true after tonight.
--
-- hold_reason is required by the API that sets it, not by the column: a row can be held with no
-- reason only if someone writes SQL by hand, and the point of the reason is the person who finds the
-- row later. held_at records when the hold was placed, because "why is this stopped" is usually
-- answered by "since when".

DO $$
DECLARE
  constraint_name text;
BEGIN
  -- The existing status check is found by its definition rather than by a guessed name, so this
  -- migration does not depend on what the constraint happens to be called.
  SELECT conname INTO constraint_name
  FROM pg_constraint
  WHERE conrelid = 'public.video_generation_requests'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%pending%'
    AND pg_get_constraintdef(oid) LIKE '%status%';

  IF constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.video_generation_requests DROP CONSTRAINT %I', constraint_name);
  END IF;

  ALTER TABLE public.video_generation_requests
    ADD CONSTRAINT video_generation_requests_status_held_check
    CHECK (status = ANY (ARRAY[
      'pending'::text, 'processing'::text, 'completed'::text, 'failed'::text,
      'retry_wait'::text, 'cancelled'::text, 'needs_source'::text, 'held'::text
    ]));

  ALTER TABLE public.video_generation_requests ADD COLUMN IF NOT EXISTS hold_reason text;
  ALTER TABLE public.video_generation_requests ADD COLUMN IF NOT EXISTS held_at timestamptz;
END $$;
