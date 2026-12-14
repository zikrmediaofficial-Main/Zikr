-- Plan engine: memorisation, daily wird, khatm, surah/verse plans and kids plans.
-- One row per plan a user starts, one row per scheduled day.
-- Content stays in files; only the user's own progress lives here.

create table if not exists public.user_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('hifz', 'wird', 'khatm', 'surah', 'range', 'kids')),
  target jsonb not null,
  pace jsonb not null,
  start_date date not null,
  status text not null default 'active' check (status in ('active', 'paused', 'completed', 'abandoned')),
  audience text not null default 'adult' check (audience in ('adult', 'kids')),
  title text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.plan_days (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.user_plans(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  day_index integer not null,
  due_date date not null,
  amount integer not null,
  unit text not null check (unit in ('page', 'ayah')),
  label text not null,
  status text not null default 'pending' check (status in ('pending', 'done', 'missed', 'carried')),
  completed_at timestamptz,
  unique (plan_id, day_index)
);

create index if not exists plan_days_user_due_idx on public.plan_days (user_id, due_date);
create index if not exists user_plans_user_status_idx on public.user_plans (user_id, status);

alter table public.user_plans enable row level security;
alter table public.plan_days enable row level security;

drop policy if exists "user_plans own rows" on public.user_plans;
create policy "user_plans own rows" on public.user_plans
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "plan_days own rows" on public.plan_days;
create policy "plan_days own rows" on public.plan_days
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Keep updated_at honest without a trigger on every write path.
create or replace function public.touch_user_plan() returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists user_plans_touch on public.user_plans;
create trigger user_plans_touch before update on public.user_plans
  for each row execute function public.touch_user_plan();
