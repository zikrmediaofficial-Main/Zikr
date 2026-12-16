-- The push campaign page needs one number per platform, not the subscribers.
-- It read up to 5000 rows of push_subscriptions to count them in the worker; count here instead.
create or replace function public.admin_push_audience_by_platform()
returns table (platform text, subscribers bigint)
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(nullif(btrim(platform), ''), 'unknown') as platform,
         count(*)::bigint as subscribers
  from public.push_subscriptions
  where is_active is true
  group by 1
  order by subscribers desc;
$$;

revoke all on function public.admin_push_audience_by_platform() from public;
revoke all on function public.admin_push_audience_by_platform() from anon;
revoke all on function public.admin_push_audience_by_platform() from authenticated;
grant execute on function public.admin_push_audience_by_platform() to service_role;

comment on function public.admin_push_audience_by_platform() is
  'Active push subscribers counted per platform for the admin audience panel. No subscriber rows leave the database.';
