-- Publishing slots, and the history of every change to one.
--
-- Why a table rather than a settings row. A publish time is not one value: it is a set of times, each
-- with its own enabled state, its own platforms and its own history. The control centre shows them as
-- rows the owner edits, and the scheduler reads them to decide when generation must start (slot minus
-- the derived lead). One place to change a time, and one place to see who changed it and why.
--
-- Not applied live by this commit. Nothing reads these tables until the scheduler and the screen land.
create table if not exists public.video_publish_slots (
  id uuid primary key default gen_random_uuid(),
  -- Minutes from midnight, in the owner's timezone (Africa/Cairo). Stored as a number rather than a
  -- time so a slot cannot drift when the timezone is applied at a different layer.
  minute_of_day smallint not null check (minute_of_day between 0 and 1439),
  -- 0 = Sunday. A slot with no days is a slot that never runs, which is a mistake, not a state.
  days_of_week smallint[] not null default '{0,1,2,3,4,5,6}'::smallint[]
    check (cardinality(days_of_week) between 1 and 7 and days_of_week <@ '{0,1,2,3,4,5,6}'::smallint[]),
  -- Which surfaces this slot publishes to. 'site' is the in-site catalogue; the rest are external.
  platforms text[] not null default '{site}'::text[]
    check (cardinality(platforms) between 1 and 5
      and platforms <@ '{site,facebook,youtube,tiktok,instagram}'::text[]),
  enabled boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists video_publish_slots_order_idx on public.video_publish_slots (minute_of_day);
alter table public.video_publish_slots enable row level security;

-- Every change to a slot, with the reason typed by whoever made it. The reason is required, not
-- optional: a switch that was turned off at 3am with no record is the request this whole build answers.
create table if not exists public.video_publish_slot_versions (
  id uuid primary key default gen_random_uuid(),
  slot_id uuid not null references public.video_publish_slots(id) on delete cascade,
  operation text not null check (operation in ('baseline', 'update', 'disable', 'enable', 'delete')),
  minute_of_day smallint not null check (minute_of_day between 0 and 1439),
  days_of_week smallint[] not null,
  platforms text[] not null,
  enabled boolean not null,
  reason text not null check (char_length(btrim(reason)) between 3 and 500),
  actor_user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists video_publish_slot_versions_slot_idx
  on public.video_publish_slot_versions (slot_id, created_at desc);
alter table public.video_publish_slot_versions enable row level security;

-- The queue row remembers which slot it was generated for, so the screen can say READY, GENERATING or
-- MISSING per slot instead of guessing from timestamps, and so a dispatch can be traced back to the
-- publish time it was preparing.
alter table public.video_generation_requests
  add column if not exists publish_slot_id uuid references public.video_publish_slots(id) on delete set null;
create index if not exists video_generation_requests_slot_idx
  on public.video_generation_requests (publish_slot_id, created_at desc)
  where publish_slot_id is not null;
