-- The credential table only ever allowed provider = 'youtube'.
--
-- TikTok was added to the code, the card, the connect route and the callback,
-- but the table's own check stayed `provider = 'youtube'`. The first real TikTok
-- authorisation therefore ended on:
--   new row for relation "youtube_oauth_credentials" violates check constraint
--   "youtube_oauth_credentials_provider_check"  (SQLSTATE 23514)
-- and the connection was thrown away after a successful OAuth exchange.
--
-- Widening the list to the providers this table actually holds is the whole fix.
-- Facebook is not one of them: it keeps its page token in social_platform_credentials
-- (platform = 'facebook'), so this table never sees a facebook row.
-- Every existing row is 'youtube', so the replacement constraint validates the
-- table without a rewrite, and the drop/add pair is safe inside one transaction.
alter table public.youtube_oauth_credentials
  drop constraint if exists youtube_oauth_credentials_provider_check;

alter table public.youtube_oauth_credentials
  add constraint youtube_oauth_credentials_provider_check
  check (provider in ('youtube', 'tiktok'));
