-- Occasions the app can attach adhkar, duas and articles to. Additive only: one new
-- table, no change to existing objects. Rollback is the two DROP statements at the end
-- of this file, commented out, to be run only after the admin surface is removed.

create table if not exists public.occasions (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title_ar text not null,
  title_en text,
  hijri_month smallint check (hijri_month is null or (hijri_month between 1 and 12)),
  hijri_day smallint check (hijri_day is null or (hijri_day between 1 and 30)),
  gregorian_date date,
  description_ar text,
  is_published boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.occasions is
  'Islamic occasions (Ramadan, Ashura, Arafah...). Recurring rows use hijri_month/hijri_day; one-off rows use gregorian_date.';

create index if not exists occasions_published_sort_idx
  on public.occasions (is_published, sort_order, title_ar);

alter table public.occasions enable row level security;

-- Readers see published occasions only. There is deliberately no insert, update or
-- delete policy: writes go through the guarded admin server actions with the service
-- role, so no browser client can change this table.
drop policy if exists "occasions are publicly readable when published" on public.occasions;
create policy "occasions are publicly readable when published"
  on public.occasions
  for select
  to anon, authenticated
  using (is_published = true);

create or replace function public.occasions_touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists occasions_touch_updated_at on public.occasions;
create trigger occasions_touch_updated_at
  before update on public.occasions
  for each row
  execute function public.occasions_touch_updated_at();

-- Rollback (run only after /admin/occasions is removed):
-- drop trigger if exists occasions_touch_updated_at on public.occasions;
-- drop function if exists public.occasions_touch_updated_at();
-- drop table if exists public.occasions;
