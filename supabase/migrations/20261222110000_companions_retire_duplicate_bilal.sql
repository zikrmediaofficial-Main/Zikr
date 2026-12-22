-- One companion, two rows: retire the duplicate rather than delete it.
--
-- 20260815222000_companion_stories_expansion.sql inserted both `bilal-ibn-rabah` (order 307) and
-- `bilal` (order 308) in one statement. The two rows are identical in every field except id, slug
-- and order_num: the same biography, the same title «مؤذن رسول الله ﷺ», the same category. Nothing
-- distinguishes them because nothing ever did - it was one import writing one man twice.
--
-- `bilal-ibn-rabah` is the canonical row: the exported catalogue carries it, the sitemap lists it,
-- and the narrative corpus migration is written against that slug. `bilal` serves no page
-- (/companions/bilal answers 404), appears in no catalogue, and no companion_stories row points at
-- it.
--
-- The row stays, unpublished and carrying the reason, so the decision is readable from the data
-- rather than only from a commit. If a story ever does point at it, the count below will say so
-- before the update runs.

begin;

do $$
declare
  stories_on_the_stray integer;
begin
  select count(*) into stories_on_the_stray
  from public.companion_stories s
  join public.companions c on c.id = s.companion_id
  where c.slug = 'bilal';

  if stories_on_the_stray > 0 then
    raise exception 'bilal carries % stories; the duplicate cannot be retired blind', stories_on_the_stray;
  end if;
end $$;

update public.companions
set published = false,
    metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object(
      'retired', true,
      'retired_at', '2026-12-22',
      'retired_in_favour_of', 'bilal-ibn-rabah',
      'retired_reason', 'duplicate row for بلال بن رباح created in one statement with bilal-ibn-rabah by 20260815222000; identical biography, title and category, no page, no stories, absent from the exported catalogue'
    ),
    updated_at = now()
where slug = 'bilal';

commit;
