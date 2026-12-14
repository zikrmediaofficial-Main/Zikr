-- Admin secret vault: runtime variables and tokens stored encrypted at rest.
-- Only the service role may read or write this table; there is no anon or
-- authenticated policy, so the values never leave the server.
create table if not exists public.admin_secrets (
  key text primary key,
  ciphertext text not null,
  iv text not null,
  algorithm text not null default 'AES-256-GCM',
  updated_at timestamptz not null default now(),
  updated_by uuid,
  last_check_at timestamptz,
  last_check_ok boolean,
  last_check_message text,
  constraint admin_secrets_key_shape check (key ~ '^[A-Z][A-Z0-9_]{2,63}$')
);

alter table public.admin_secrets enable row level security;

revoke all on public.admin_secrets from anon;
revoke all on public.admin_secrets from authenticated;

comment on table public.admin_secrets is
  'Encrypted runtime variables. Ciphertext only; the key lives in the hosting environment (ZIKR_SECRETS_KEY), never in this table.';
comment on column public.admin_secrets.ciphertext is 'Base64 AES-256-GCM ciphertext of the value. The plaintext is never stored or returned.';
comment on column public.admin_secrets.iv is 'Base64 96-bit initialisation vector, unique per write.';
comment on column public.admin_secrets.last_check_message is 'Result of the last connection test, without any part of the secret value.';
