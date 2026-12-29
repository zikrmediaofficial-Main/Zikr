-- migration: concurrent
--
-- The skip table says what kind of thing stopped a film, not only that something did.
--
-- video_branch_skips was created for one distinction: a slot empty because its pool had nothing
-- usable, against a slot empty because the dispatch never fired. By 2026-12-23 it also carried a
-- third kind that is neither - the seeder asking a second time for a slot it had already filled -
-- and on a measured day that kind was twelve of fourteen rows. The two rows that mattered (two films
-- refused by the media gate, one at 10.0s and one at 12.3s) were indistinguishable from the noise
-- without reading Arabic prose, and a log where the signal is two in fourteen is a log nobody reads.
--
-- The cause is declared by the call site rather than derived from the sentence afterwards, because
-- the same-key sentence was written from eight places at the time of this migration, and a
-- classifier that matches text classifies whichever copy happened to be written.
--
--   no-content  the pool could not supply a subject
--   refused     content existed and a rule refused it
--   duplicate   nothing is missing: a request or a film already exists
--   fault       the slot was not prepared at all
--
-- Nullable on purpose. Rows written before this column have no cause and the view treats null as
-- signal: a real skip that reads as a signal for a while costs nothing, and backfilling by matching
-- sentences risks reclassifying a real skip as a re-run, which costs the thing the table exists for.
-- The seeder's writer now takes the cause as a required argument, so a new call site cannot record a
-- skip without saying which kind it is; the column becomes not null once every writer passes it.
--
-- Not applied by the lane that wrote it: migrations wait for the apply window.

alter table public.video_branch_skips
  add column if not exists cause text;

alter table public.video_branch_skips
  drop constraint if exists video_branch_skips_cause_check;

alter table public.video_branch_skips
  add constraint video_branch_skips_cause_check
  check (cause is null or cause in ('no-content', 'refused', 'duplicate', 'fault'));

comment on column public.video_branch_skips.cause is
  'Why the slot produced no film: no-content (the pool had nothing), refused (a rule refused it), duplicate (a request or film already exists), fault (the slot was never prepared). Null on rows written before 2026-12-23.';

create index if not exists video_branch_skips_cause_recent_idx
  on public.video_branch_skips (cause, created_at desc);

-- The reader's surface. The raw table keeps every row, because "the worker ran and found the slot
-- already filled" is real information and is how three ticks a day are seen; the view is what the
-- daily check and the control centre read, so a re-run is never counted as a shortage.
--
-- security_invoker so the view does not become a way around the table's row level security.
create or replace view public.video_branch_skips_signal
with (security_invoker = true) as
select
  id,
  branch,
  automation_key,
  cause,
  reason_ar,
  refused_ids,
  publish_slot_id,
  created_at
from public.video_branch_skips
where cause is distinct from 'duplicate';

comment on view public.video_branch_skips_signal is
  'Every recorded skip except the re-run case: what stopped films, by cause. Read this rather than video_branch_skips when counting shortages.';
