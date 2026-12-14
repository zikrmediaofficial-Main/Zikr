-- One row per generation dispatch, so a slot cannot be dispatched twice for the same date.
--
-- The scheduler ticks every ten minutes and computes slot-minus-lead each time. Without this table a
-- delayed tick, a retried job or two ticks inside the same window would each start a generation run,
-- which costs provider time and fills the queue with rows for a slot that already has what it needs.
create table if not exists public.video_publish_slot_dispatches (
  id uuid primary key default gen_random_uuid(),
  slot_id uuid not null references public.video_publish_slots(id) on delete cascade,
  -- The date the slot publishes on, not the date generation happened to start: an overnight lead
  -- starts the day before and still belongs to the publish date.
  slot_date date not null,
  dispatched_at timestamptz not null default now(),
  workflow_run_id text,
  lead_minutes integer not null check (lead_minutes between 0 and 1440),
  unique (slot_id, slot_date)
);
create index if not exists video_publish_slot_dispatches_recent_idx
  on public.video_publish_slot_dispatches (slot_date desc, dispatched_at desc);
alter table public.video_publish_slot_dispatches enable row level security;

-- Reconciliation is recorded, not assumed: before a retry the scheduler asks whether rows already exist
-- for this slot and date, and "checked, nothing there" is the fact that makes the next reader trust it.
alter table public.video_publish_slot_dispatches
  add column if not exists reconciled_at timestamptz,
  add column if not exists note text check (note is null or char_length(note) <= 300);
