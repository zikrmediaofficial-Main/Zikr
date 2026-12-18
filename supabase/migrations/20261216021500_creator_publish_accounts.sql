-- Creator TikTok connections live beside the platform credential, not inside it.
--
-- public.youtube_oauth_credentials is keyed by provider: one row per platform.
-- That is exactly right for ZIKR's own account, which publishes through the row
-- it already has, and exactly wrong for per-creator connections, where the same
-- provider appears once per user. Reshaping that table would put the live
-- publishing account at risk to gain a column, so the creator store is a second
-- table beside it. Two stores is a debt; a migration that can break the account
-- that is currently publishing is worse.

create table if not exists public.creator_publish_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null check (provider in ('tiktok')),
  refresh_token text not null,
  granted_scopes text[] not null default '{}'::text[],
  account_id text not null,
  account_name text,
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- The pair is the key. Without it, "the credential for this provider" becomes a
  -- question with more than one answer, and the wrong answer posts to the wrong
  -- person's account.
  constraint creator_publish_accounts_user_provider_key unique (user_id, provider)
);

create index if not exists creator_publish_accounts_user_idx
  on public.creator_publish_accounts (user_id);

alter table public.creator_publish_accounts enable row level security;

revoke all on table public.creator_publish_accounts from anon, authenticated;
grant select, insert, update, delete on table public.creator_publish_accounts to service_role;

comment on table public.creator_publish_accounts is
  'Per-creator publishing credential. Server-only: no anon/authenticated access, service_role only. One row per (user, provider).';
comment on column public.creator_publish_accounts.refresh_token is
  'Sensitive OAuth refresh token that can post publicly to this creator''s account. Never return to the browser, never log, never select without a user id.';
