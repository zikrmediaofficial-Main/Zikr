-- A daily counter for the free ZeroGPU budget the public Hugging Face Spaces run on.
--
-- The free quota is per account per day, and it is the only thing between a scheduled run and a
-- stream of calls that reserve quota and return nothing. The count cannot live in the worker: every
-- run is a fresh process, and two runs that overlap would each believe it had the whole day. A row
-- keyed by the day is the one place the number can be shared, and the reservation is a single
-- statement so there is no read-then-write window for it to drift through.

create table if not exists public.video_free_gpu_budget (
  budget_day date primary key,
  seconds_reserved integer not null default 0 check (seconds_reserved >= 0),
  updated_at timestamptz not null default now()
);

comment on table public.video_free_gpu_budget is
  'Seconds of free ZeroGPU quota reserved per UTC day. Written only by reserve_video_free_gpu_seconds.';

alter table public.video_free_gpu_budget enable row level security;
revoke all on table public.video_free_gpu_budget from public, anon, authenticated;
grant select, insert, update on table public.video_free_gpu_budget to service_role;

create or replace function public.reserve_video_free_gpu_seconds(
  p_seconds integer,
  p_budget_seconds integer,
  p_now timestamptz default now()
)
returns table (
  allowed boolean,
  seconds_reserved integer,
  budget_seconds integer,
  resets_at timestamptz
)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_day date := (p_now at time zone 'UTC')::date;
  v_reserved integer;
begin
  if p_seconds is null or p_seconds <= 0 then
    raise exception 'reserve_video_free_gpu_seconds needs a positive number of seconds'
      using errcode = '22023';
  end if;
  if p_budget_seconds is null or p_budget_seconds <= 0 then
    raise exception 'reserve_video_free_gpu_seconds needs a positive daily budget'
      using errcode = '22023';
  end if;

  -- Reserve and read back in one statement. The conditional upsert is what makes the number
  -- authoritative: a second caller racing this one either takes the next slice or matches nothing.
  -- The insert carries its own guard so the first call of a day cannot overshoot either.
  with attempt as (
    insert into public.video_free_gpu_budget as b (budget_day, seconds_reserved)
    select v_day, p_seconds
    where p_seconds <= p_budget_seconds
    on conflict (budget_day) do update
      set seconds_reserved = b.seconds_reserved + excluded.seconds_reserved,
          updated_at = now()
      where b.seconds_reserved + excluded.seconds_reserved <= p_budget_seconds
    returning b.seconds_reserved
  )
  select a.seconds_reserved into v_reserved from attempt a;

  if v_reserved is null then
    select coalesce(b.seconds_reserved, 0) into v_reserved
    from (select 1) as anchor
    left join public.video_free_gpu_budget b on b.budget_day = v_day;
    return query
      select false, v_reserved, p_budget_seconds, ((v_day + 1)::timestamp at time zone 'UTC');
    return;
  end if;

  return query
    select true, v_reserved, p_budget_seconds, ((v_day + 1)::timestamp at time zone 'UTC');
end;
$$;

comment on function public.reserve_video_free_gpu_seconds(integer, integer, timestamptz) is
  'Reserves free GPU seconds for the current UTC day and returns whether the reservation was granted, '
  'the total reserved, the budget and when the day resets. Refuses rather than overshooting.';

revoke all on function public.reserve_video_free_gpu_seconds(integer, integer, timestamptz) from public, anon, authenticated;
grant execute on function public.reserve_video_free_gpu_seconds(integer, integer, timestamptz) to service_role;
