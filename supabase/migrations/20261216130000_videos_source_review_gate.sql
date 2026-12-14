-- A row that says it needs source review cannot be promoted to published.
--
-- On 2026-12-14 nine published videos on /videos turned out to point at YouTube ids that no
-- longer exist. Their rows had carried, since 2026-11-06, everything needed to stop them:
--
--   metadata->>'needs_source_review'          = 'true'
--   metadata->>'source_verification_status'   = 'pending'
--   metadata->>'source_note'                  = 'verify channel ownership before editorial promotion'
--   metadata->>'editorial_status'             = 'published_external_unverified'
--
-- Nothing read the flag. The rows were inserted with published = true and stayed there, and the
-- site offered readers nine links to content it had never verified. The dead videos are the
-- symptom; the defect is a condition meaning "do not promote this yet" that no writer honours.
--
-- So the database refuses the promotion itself, not the application that happens to write today.
-- A row may be created, it may sit, and it may carry any metadata it likes. What it may not do is
-- become published while its own metadata says the source is unreviewed. Clearing it is a
-- deliberate act by a person: set source_verification_status to 'verified' and name who did it
-- and when, in source_reviewed_by and source_reviewed_at. Then the promotion goes through.
--
-- The gate is on promotion, not on the row's existence: an update that leaves published true
-- untouched (a title fix, a thumbnail refresh, a purge marking) is not blocked, so this cannot
-- wedge a cleanup path on a row that was published before the gate existed.
--
-- One function holds the reason and the trigger uses it, so the message a writer sees and the
-- explanation an admin surface shows cannot drift apart.

begin;

create or replace function public.video_source_review_block_reason(row_metadata jsonb)
returns text
language sql
immutable
as $$
  with m as (select coalesce(row_metadata, '{}'::jsonb) as v)
  select case
    when coalesce((m.v->>'needs_source_review')::boolean, false) is not true
     and coalesce(m.v->>'source_verification_status', '') <> 'pending'
      then null
    when coalesce(m.v->>'source_verification_status', '') = 'verified'
     and coalesce(btrim(m.v->>'source_reviewed_by'), '') <> ''
     and coalesce(btrim(m.v->>'source_reviewed_at'), '') <> ''
      then null
    else format(
      'source review is outstanding (needs_source_review=%s, source_verification_status=%s): '
      'set source_verification_status to ''verified'' with source_reviewed_by and source_reviewed_at before publishing',
      coalesce(m.v->>'needs_source_review', 'unset'),
      coalesce(m.v->>'source_verification_status', 'unset')
    )
  end
  from m;
$$;

comment on function public.video_source_review_block_reason(jsonb) is
  'Null when a video row may be published, otherwise the reason it may not. Read by the promotion trigger and by admin surfaces so both say the same thing.';

create or replace function public.videos_refuse_unreviewed_promotion()
returns trigger
language plpgsql
as $$
declare
  reason text;
begin
  if new.published is not true then
    return new;
  end if;
  if tg_op = 'UPDATE' and coalesce(old.published, false) is true then
    -- Already published before this update: not a promotion, and blocking it would stop
    -- ordinary edits and cleanups on rows that predate the gate.
    return new;
  end if;

  reason := public.video_source_review_block_reason(new.metadata);
  if reason is not null then
    raise exception 'videos: refusing to publish "%": %', coalesce(new.slug, new.id::text), reason
      using errcode = 'check_violation',
            hint = 'Leave published false until a person clears the flag.';
  end if;
  return new;
end;
$$;

drop trigger if exists videos_refuse_unreviewed_promotion on public.videos;
create trigger videos_refuse_unreviewed_promotion
  before insert or update of published, metadata on public.videos
  for each row
  execute function public.videos_refuse_unreviewed_promotion();

-- The nine rows that exposed this stay exactly as they are: published, flagged, and visible to
-- whoever decides what to do with them. Changing them here would delete the evidence and take a
-- decision that belongs to the owner.

-- Assert the gate behaves in both directions, in this transaction. A trigger that fires on
-- everything, or on nothing, would pass a test written the obvious way; these two cases differ
-- in the one field that decides it.
do $$
declare
  blocked text;
  allowed text;
begin
  blocked := public.video_source_review_block_reason(
    '{"needs_source_review": true, "source_verification_status": "pending"}'::jsonb);
  if blocked is null then
    raise exception 'source review gate: a pending row was allowed to publish';
  end if;

  allowed := public.video_source_review_block_reason(
    '{"needs_source_review": true, "source_verification_status": "verified", "source_reviewed_by": "owner", "source_reviewed_at": "2026-12-14T00:00:00Z"}'::jsonb);
  if allowed is not null then
    raise exception 'source review gate: a cleared row was still blocked: %', allowed;
  end if;

  allowed := public.video_source_review_block_reason('{}'::jsonb);
  if allowed is not null then
    raise exception 'source review gate: a row with no flags was blocked: %', allowed;
  end if;

  -- A cleared status with no name on it is not a review, it is a shrug: the flag is still
  -- raised, so the row still cannot go out.
  blocked := public.video_source_review_block_reason(
    '{"needs_source_review": true, "source_verification_status": "verified"}'::jsonb);
  if blocked is null then
    raise exception 'source review gate: a clearance with no reviewer and no date was accepted';
  end if;

  -- And a row that never asked for review is not held up by the gate.
  allowed := public.video_source_review_block_reason(
    '{"source_verification_status": "verified"}'::jsonb);
  if allowed is not null then
    raise exception 'source review gate: a row that never needed review was blocked: %', allowed;
  end if;
end $$;

commit;
