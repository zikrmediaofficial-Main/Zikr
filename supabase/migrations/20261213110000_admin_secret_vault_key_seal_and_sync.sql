-- Two things the vault was missing.
--
-- 1. admin_vault_keys holds a sealed copy of the master key, wrapped with a key
--    derived from the Supabase service-role key (HKDF-SHA256, done in the Worker;
--    the wrapper key is never stored). Until now the master key lived only in the
--    host environment, so moving host made every stored value unreadable. With the
--    seal, reopening the vault needs only the Supabase URL and service-role key,
--    both of which are recovered from the Supabase account itself. A dump of this
--    table alone opens nothing.
--
-- 2. admin_secret_sync_runs records the login sync: names and counts only, never
--    a value. One row per run that actually changed something, so a quiet login
--    writes nothing and the log cannot flood.

create table if not exists public.admin_vault_keys (
  id text primary key,
  sealed_key text not null,
  iv text not null,
  algorithm text not null default 'AES-256-GCM',
  wrap text not null default 'HKDF-SHA256(service-role-key) + AES-256-GCM',
  -- Which Supabase project the seal was made under, and a short fingerprint of
  -- the service-role key that wrapped it. Both are for telling one seal from
  -- another on the screen; neither can recover a key. Without them a project
  -- move fails opaquely, which is the failure this table exists to prevent.
  project_ref text,
  key_fingerprint text,
  created_at timestamptz not null default now(),
  created_by uuid,
  constraint admin_vault_keys_single_row check (id = 'primary')
);

alter table public.admin_vault_keys enable row level security;

revoke all on public.admin_vault_keys from anon;
revoke all on public.admin_vault_keys from authenticated;

comment on table public.admin_vault_keys is
  'Sealed copy of the admin vault master key. The wrapping key is derived from the Supabase service-role key at run time and is never stored, so this table alone reveals nothing.';
comment on column public.admin_vault_keys.sealed_key is 'Base64 AES-256-GCM ciphertext of the 32-byte master key.';
comment on column public.admin_vault_keys.iv is 'Base64 96-bit initialisation vector, unique per seal.';
comment on column public.admin_vault_keys.project_ref is 'Supabase project ref the seal was made under. Lets the screen say which project a seal belongs to instead of failing opaquely after a project move.';
comment on column public.admin_vault_keys.key_fingerprint is 'First 16 hex characters of SHA-256 of the service-role key that wrapped the seal. Tells two keys apart; recovers neither.';

create table if not exists public.admin_secret_sync_runs (
  id uuid primary key default gen_random_uuid(),
  ran_at timestamptz not null default now(),
  actor uuid,
  origin text not null check (origin in ('login', 'manual')),
  stored_keys text[] not null default '{}',
  skipped_count integer not null default 0,
  blocked_reason text
);

create index if not exists admin_secret_sync_runs_ran_at_idx
  on public.admin_secret_sync_runs (ran_at desc);

alter table public.admin_secret_sync_runs enable row level security;

revoke all on public.admin_secret_sync_runs from anon;
revoke all on public.admin_secret_sync_runs from authenticated;

comment on table public.admin_secret_sync_runs is
  'One row per admin secret sync that stored something or was blocked. Holds variable names and counts only, never a value.';

-- 3. admin_secret_exports records that the plaintext export happened.
--    It deliberately has no column for a key name and no column for a value:
--    the audit says an export occurred, when, by whom, and how many keys. The
--    file itself exists only in the response body, never here.
create table if not exists public.admin_secret_exports (
  id uuid primary key default gen_random_uuid(),
  exported_at timestamptz not null default now(),
  actor uuid,
  key_count integer not null check (key_count >= 0),
  format text not null default 'env-text'
);

create index if not exists admin_secret_exports_exported_at_idx
  on public.admin_secret_exports (exported_at desc);

alter table public.admin_secret_exports enable row level security;

revoke all on public.admin_secret_exports from anon;
revoke all on public.admin_secret_exports from authenticated;

comment on table public.admin_secret_exports is
  'Audit of plaintext key exports: when, by whom, how many keys. Never which keys, never a value.';
