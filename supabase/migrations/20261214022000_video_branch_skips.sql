-- Why a branch skipped a slot.
--
-- A slot that is empty because its pool had nothing usable and a slot that is empty because the dispatch
-- never fired look identical on a screen that only counts rows. This records the first kind, so the slot
-- state can say "لا يوجد محتوى صالح لهذه الفتحة" instead of showing the same blank as a scheduling fault.
--
-- Quiet to the owner, loud in the record: one row per skipped slot with the branch, the entries that
-- could not resolve and why. A branch that skips for a week is then a query, not a mystery.
create table if not exists public.video_branch_skips (
  id uuid primary key default gen_random_uuid(),
  branch text not null,
  automation_key text not null,
  reason_ar text not null check (char_length(btrim(reason_ar)) between 3 and 600),
  refused_ids text[] not null default '{}'::text[],
  publish_slot_id uuid references public.video_publish_slots(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists video_branch_skips_recent_idx on public.video_branch_skips (created_at desc);
create index if not exists video_branch_skips_slot_idx on public.video_branch_skips (publish_slot_id, created_at desc);
alter table public.video_branch_skips enable row level security;
