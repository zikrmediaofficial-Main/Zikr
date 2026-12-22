-- The creator store held one provider because one platform was built.
--
-- The profile's connected-accounts block now shows the three platforms the site
-- publishes to, side by side, with one permission model: YouTube, Facebook and
-- TikTok. They are three OAuth providers with three different tokens, but the
-- row shape is the same - one row per (user, provider), a token that can post as
-- that person, and the scopes that were actually granted.
--
-- Widening the check is the whole change. Every existing row is 'tiktok', so the
-- replacement constraint validates the table without a rewrite, and the drop/add
-- pair is safe inside one transaction.
alter table public.creator_publish_accounts
  drop constraint if exists creator_publish_accounts_provider_check;

alter table public.creator_publish_accounts
  add constraint creator_publish_accounts_provider_check
  check (provider in ('tiktok', 'youtube', 'facebook'));

comment on column public.creator_publish_accounts.account_id is
  'The account this row posts to: TikTok open_id, YouTube channel id, or Facebook Page id.';

comment on column public.creator_publish_accounts.account_name is
  'The name shown to the creator on their own card: TikTok display name, YouTube channel title, or Facebook Page name.';

comment on column public.creator_publish_accounts.refresh_token is
  'Sensitive token that can post publicly to this creator''s account: a TikTok refresh token, a Google refresh token, or a Facebook Page access token. Never return to the browser, never log, never select without a user id.';

comment on column public.creator_publish_accounts.granted_scopes is
  'The scopes the provider actually granted. Publishing readiness is read from this, never assumed from the fact that a row exists.';
