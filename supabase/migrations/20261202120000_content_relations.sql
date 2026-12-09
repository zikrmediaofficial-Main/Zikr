-- Relations between content rows (article -> article, article -> occasion, dua -> story...).
-- Additive only: one new table plus its own trigger function, no change to existing
-- objects. Rollback is the three DROP statements at the end of this file, commented out,
-- to be run only after /admin/relations is removed.

create table if not exists public.content_relations (
  id uuid primary key default gen_random_uuid(),
  source_type text not null check (char_length(source_type) between 2 and 40),
  source_slug text not null check (char_length(source_slug) between 1 and 200),
  target_type text not null check (char_length(target_type) between 2 and 40),
  target_slug text not null check (char_length(target_slug) between 1 and 200),
  relation_kind text not null default 'related' check (char_length(relation_kind) between 2 and 40),
  weight integer not null default 0,
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint content_relations_no_self_reference check (
    not (source_type = target_type and source_slug = target_slug)
  ),
  constraint content_relations_unique_edge unique (source_type, source_slug, target_type, target_slug, relation_kind)
);

comment on table public.content_relations is
  'Directed edges between content rows, addressed by type and slug so a relation never blocks deleting or re-creating either side. relation_kind is free text (related, occasion, see_also...).';

comment on column public.content_relations.weight is
  'Ordering hint for the "related" block; higher comes first.';

create index if not exists content_relations_source_idx
  on public.content_relations (source_type, source_slug, is_published, weight desc);

create index if not exists content_relations_target_idx
  on public.content_relations (target_type, target_slug);

alter table public.content_relations enable row level security;

-- Readers see published edges only, and only when they ask for them; nothing renders a
-- relation automatically. There is deliberately no insert, update or delete policy: every
-- write goes through the guarded admin server actions with the service role, so no browser
-- client can add or publish an edge.
drop policy if exists "content relations are publicly readable when published" on public.content_relations;
create policy "content relations are publicly readable when published"
  on public.content_relations
  for select
  to anon, authenticated
  using (is_published = true);

create or replace function public.content_relations_touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists content_relations_touch_updated_at on public.content_relations;
create trigger content_relations_touch_updated_at
  before update on public.content_relations
  for each row
  execute function public.content_relations_touch_updated_at();

-- Rollback (run only after /admin/relations is removed):
-- drop trigger if exists content_relations_touch_updated_at on public.content_relations;
-- drop function if exists public.content_relations_touch_updated_at();
-- drop table if exists public.content_relations;
