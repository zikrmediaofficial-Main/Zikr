-- Explicitly saved personal items. Never copy chat transcripts into this table.
create table public.companion_private_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null check (kind in ('note', 'reminder', 'agreement')),
  body text not null check (char_length(btrim(body)) between 1 and 500),
  reminder_source text check (reminder_source in ('wird', 'prayer', 'dhikr', 'salawat')),
  origin text generated always as (case kind when 'agreement' then 'user_confirmed' when 'reminder' then 'user_linked' else 'user_written' end) stored,
  show_on_page boolean not null default false check (not show_on_page or kind = 'note'),
  created_at timestamptz not null default now(),
  check ((kind = 'reminder') = (reminder_source is not null))
);

alter table public.companion_private_items enable row level security;
revoke all on public.companion_private_items from public, anon, authenticated;
grant select, delete on public.companion_private_items to authenticated;
grant insert (kind, body, reminder_source, show_on_page) on public.companion_private_items to authenticated;

create policy companion_items_read_own on public.companion_private_items
  for select to authenticated using ((select auth.uid()) = user_id);
create policy companion_items_save_own on public.companion_private_items
  for insert to authenticated with check ((select auth.uid()) = user_id);
grant update (show_on_page) on public.companion_private_items to authenticated;
create policy companion_items_visibility_own on public.companion_private_items
  for update to authenticated using ((select auth.uid()) = user_id and kind = 'note')
  with check ((select auth.uid()) = user_id and kind = 'note');
create policy companion_items_delete_own on public.companion_private_items
  for delete to authenticated using ((select auth.uid()) = user_id);

create index companion_private_items_owner_order_idx
  on public.companion_private_items (user_id, created_at desc, id desc);
