-- How many clips publish in a day, enforced where the publishing happens.
--
-- A film yields a clip per verse; one film is eleven clips. Publishing them as they finish puts eleven
-- Shorts on the channel in a morning, which reads as spam to a person and to the platform. The owner's
-- number is three a day. A number that lives in a run's memory is not a limit: the publisher runs from a
-- cron, from a workflow dispatch and from an admin button, and any two of those can overlap. So the count
-- lives here, and a slot is taken by one statement that cannot hand out more than the cap.
--
-- The day is the Cairo day, because that is the day the channel publishes in: a slot reserved for the
-- evening in Cairo is the same day's slot, not the next UTC day's.

create table if not exists public.video_clip_publish_day (
  day date primary key,
  claimed integer not null default 0 check (claimed >= 0),
  updated_at timestamptz not null default now()
);

comment on table public.video_clip_publish_day is
  'Clips claimed for publishing per Cairo day. A row is the day''s counter; the cap is checked in claim_video_clip_publish_slot.';

alter table public.video_clip_publish_day enable row level security;
revoke all on table public.video_clip_publish_day from public, anon, authenticated;
grant select, insert, update on table public.video_clip_publish_day to service_role;

-- Takes one of today's slots, or returns nothing when the day is spent.
--
-- The advisory lock is what makes the read and the increment one decision: without it two publishers that
-- both read 2 would both write 3 and the day would publish four.
create or replace function public.claim_video_clip_publish_slot(p_daily_cap integer default 3)
returns table (claimed integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_day date := (now() at time zone 'Africa/Cairo')::date;
  v_cap integer := greatest(0, coalesce(p_daily_cap, 3));
  v_claimed integer;
begin
  perform pg_advisory_xact_lock(hashtext('video_clip_publish_day'));
  insert into public.video_clip_publish_day (day, claimed)
    values (v_day, 0)
    on conflict (day) do nothing;
  update public.video_clip_publish_day
     set claimed = claimed + 1,
         updated_at = now()
   where day = v_day
     and claimed < v_cap
  returning claimed into v_claimed;
  if v_claimed is null then
    return;
  end if;
  return query select v_claimed;
end;
$$;

-- Gives a slot back when the claim it was taken for did not happen (the queue row was already taken by a
-- concurrent run). Never below zero: a released slot cannot create one.
create or replace function public.release_video_clip_publish_slot()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_day date := (now() at time zone 'Africa/Cairo')::date;
begin
  perform pg_advisory_xact_lock(hashtext('video_clip_publish_day'));
  update public.video_clip_publish_day
     set claimed = greatest(0, claimed - 1),
         updated_at = now()
   where day = v_day;
end;
$$;

revoke all on function public.claim_video_clip_publish_slot(integer) from public, anon, authenticated;
revoke all on function public.release_video_clip_publish_slot() from public, anon, authenticated;
grant execute on function public.claim_video_clip_publish_slot(integer) to service_role;
grant execute on function public.release_video_clip_publish_slot() to service_role;
