-- The table the guard is attached to, in the shape the migration expects. It is created before
-- the migrations run: the migration attaches a trigger to it, so it has to exist by then.

create table if not exists video_generation_requests (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  category text not null,
  content jsonb not null,
  status text not null default 'pending',
  created_at timestamptz default now()
);

