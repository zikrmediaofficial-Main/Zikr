-- Reminder schedule attached to an occasion (Ramadan, Ashura, Arafah...). Additive only:
-- one new table, no change to public.occasions or public.reminders. Rollback is the three
-- DROP statements at the end of this file, commented out, to be run only after the admin
-- controls are removed.

create table if not exists public.occasion_reminders (
  id uuid primary key default gen_random_uuid(),
  occasion_id uuid not null references public.occasions (id) on delete cascade,
  days_before smallint not null default 0 check (days_before between 0 and 30),
  title_ar text not null check (char_length(title_ar) between 2 and 120),
  body_ar text,
  is_enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint occasion_reminders_unique_offset unique (occasion_id, days_before)
);

comment on table public.occasion_reminders is
  'When to remind readers about an occasion: days_before is counted back from the occasion date. Rows are created disabled and only the admin surface can enable them.';

create index if not exists occasion_reminders_enabled_idx
  on public.occasion_reminders (is_enabled, days_before);

alter table public.occasion_reminders enable row level security;

-- Readers see enabled reminders only. No insert, update or delete policy: writes go through
-- the guarded admin server actions with the service role.
drop policy if exists "occasion reminders are publicly readable when enabled" on public.occasion_reminders;
create policy "occasion reminders are publicly readable when enabled"
  on public.occasion_reminders
  for select
  to anon, authenticated
  using (is_enabled = true);

create or replace function public.occasion_reminders_touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists occasion_reminders_touch_updated_at on public.occasion_reminders;
create trigger occasion_reminders_touch_updated_at
  before update on public.occasion_reminders
  for each row
  execute function public.occasion_reminders_touch_updated_at();

-- Rollback (run only after the reminder controls are removed from /admin/occasions):
-- drop trigger if exists occasion_reminders_touch_updated_at on public.occasion_reminders;
-- drop function if exists public.occasion_reminders_touch_updated_at();
-- drop table if exists public.occasion_reminders;
