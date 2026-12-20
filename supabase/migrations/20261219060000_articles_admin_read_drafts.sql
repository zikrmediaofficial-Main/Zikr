-- articles was the one managed-content table an admin could not read a draft from.
--
-- stories, competitions, memorization_plans and pinned_messages all grant authenticated admins
-- `published = true OR private.is_admin_user()`. articles kept a single SELECT path,
-- articles_public_read, after 20261008085550 removed its broad admin policy and left the
-- INSERT/UPDATE/DELETE admin policies in place: an admin could write a draft and could not read it
-- back.
--
-- What that cost, measured on 2026-12-19 by the destructive pass: /admin/content reads through the
-- user session, so a seeded draft was invisible in the console; and since the delete path refuses a
-- published row and says «أخفه أولًا», hiding a row removed it from the panel and made the delete
-- unreachable. The documented path could not be completed in the panel at all. It had never bitten
-- because production holds no drafts — إجمالي 196، منشور 196، مسودة 0 — so the seeded row was the
-- first draft that ever existed.
--
-- The rule stays in one place: the database, next to the public/private line it already draws for
-- the three sibling tables. A service-layer read behind a permission check would have been a second
-- authority beside the one the policies already are.
begin;

drop policy if exists "articles_public_read" on public.articles;
create policy articles_public_read
  on public.articles for select to anon
  using (published = true);

create policy articles_authenticated_read_published_or_admin
  on public.articles for select to authenticated
  using (published = true or private.is_admin_user());

commit;
