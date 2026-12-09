-- Ratings only, and deliberately nothing else.
--
-- A person typing «أشعر بالحزن» or «أذنبت» on the companion page is saying
-- something private. The review this table serves needs to know which answer
-- type disappointed and which references failed, not what anyone asked. So the
-- question text stays on the device in the local answer log, and this table
-- keeps the type, the references used, the rating and the time.
--
-- Visitors may insert. Nobody may read except the service role: with RLS on and
-- only an insert policy, a select from the anon key returns nothing.

create table if not exists public.companion_answer_ratings (
  id uuid primary key default gen_random_uuid(),
  answer_type text not null check (answer_type in ('fatwa', 'spiritual', 'dhikr', 'general', 'plan')),
  answer_references text[] not null default '{}' check (array_length(answer_references, 1) is null or array_length(answer_references, 1) <= 8),
  rating text not null check (rating in ('useful', 'not-useful')),
  created_at timestamptz not null default now()
);

alter table public.companion_answer_ratings enable row level security;

drop policy if exists "companion ratings insert only" on public.companion_answer_ratings;
create policy "companion ratings insert only" on public.companion_answer_ratings
  for insert
  to anon, authenticated
  with check (true);

revoke all on public.companion_answer_ratings from anon, authenticated;
grant insert on public.companion_answer_ratings to anon, authenticated;

create index if not exists companion_answer_ratings_rating_created_at_idx
  on public.companion_answer_ratings (rating, created_at desc);

comment on table public.companion_answer_ratings is
  'Answer ratings for the spiritual companion: type, answer_references and verdict only. Never the question text.';
