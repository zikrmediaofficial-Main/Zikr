-- Two exact aggregates for the analytics page, so two blocks can stop printing a
-- sample where a total belongs.
--
-- The page already reads its page views and video requests as "the latest N rows":
-- 500 page views, 1,000 video requests. That is the right shape for a breakdown and
-- the wrong shape for a total, and the difference was invisible until the day the
-- window held more rows than the limit. The page-view tile showed 500 while the
-- banner named 957; the template table prints per-scene request counts computed
-- from the latest 1,000 rows under a «قياس فعلي» badge.
--
-- A per-day count from the client would be one HEAD count per day - ninety of them
-- for the quarter, against an eight-second admin read budget - which is the same
-- mistake slower. So the counting happens where the rows are.
--
-- Both functions are service_role only: they read tables that no client role can
-- see, and they exist for a server-rendered page.

begin;

-- Page views per bucket, counted exactly. p_bucket_days is 1 for a week or a month
-- and 7 for a quarter, which is how the page already draws its bars.
create or replace function public.admin_page_views_daily(
  p_start timestamptz,
  p_bucket_days integer default 1
)
returns table (bucket_start timestamptz, views bigint)
language sql
stable
security definer
set search_path = public
as $$
  with bounds as (
    select greatest(coalesce(p_bucket_days, 1), 1) as days
  ),
  bucketed as (
    select
      p_start + (
        floor(extract(epoch from (v.viewed_at - p_start)) / (86400 * b.days)) * 86400 * b.days
      ) * interval '1 second' as bucket_start
    from public.admin_page_views v
    cross join bounds b
    where v.viewed_at >= p_start
  )
  select bucketed.bucket_start, count(*)::bigint as views
  from bucketed
  group by bucketed.bucket_start
  order by bucketed.bucket_start;
$$;

comment on function public.admin_page_views_daily(timestamptz, integer) is
  'Exact page-view counts per day (or per week with p_bucket_days=7) from p_start. Service-role only; the analytics bars read it so they stop summing a 500-row sample.';

-- Per-scene request totals over every row, not the latest 1,000. The render-time
-- averages stay sample-based on purpose: they are an average of measured renders,
-- and the table says which window it measured.
create or replace function public.video_generation_scene_totals()
returns table (
  scene text,
  total_requests bigint,
  completed_requests bigint,
  failed_requests bigint,
  active_requests bigint
)
language sql
stable
security definer
set search_path = public
as $$
  select
    btrim(v.scene) as scene,
    count(*)::bigint as total_requests,
    count(*) filter (where v.status = 'completed')::bigint as completed_requests,
    count(*) filter (where v.status = 'failed')::bigint as failed_requests,
    count(*) filter (where v.status not in ('completed', 'failed'))::bigint as active_requests
  from public.video_generation_requests v
  where v.scene is not null
    and btrim(v.scene) <> ''
  group by btrim(v.scene)
  order by count(*) desc;
$$;

comment on function public.video_generation_scene_totals() is
  'Exact per-scene request totals for the analytics template table. The table used to print counts taken from the latest 1,000 rows as though they were totals.';

revoke all on function public.admin_page_views_daily(timestamptz, integer) from public, anon, authenticated;
revoke all on function public.video_generation_scene_totals() from public, anon, authenticated;
grant execute on function public.admin_page_views_daily(timestamptz, integer) to service_role;
grant execute on function public.video_generation_scene_totals() to service_role;

commit;
