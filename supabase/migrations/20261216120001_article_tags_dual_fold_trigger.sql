-- The tag vector was half rebuilt, and a comment is why nobody noticed.
--
-- 20261216120000_arabic_search_hamza_fold.sql recomputed
-- public.articles.searchable_tags_normalized with both dagger-alef folds and said it was
-- "recomputed here with the same expression its trigger uses". It was not. The trigger,
-- private.refresh_article_tags_search_vector() from
-- 20261030090000_article_tags_and_english_search.sql, still writes the strip fold only, and it
-- fires before insert or update of tags. So every insert and every tag edit replaced a
-- dual-fold vector with a single-fold one: for that row, silently, and in the direction that
-- looks fine, because the strip fold still matches the common spelling.
--
-- A comment that describes an invariant is read as proof of it. That is the defect this
-- migration closes, not only the fold.

create or replace function private.refresh_article_tags_search_vector()
returns trigger
language plpgsql
set search_path = pg_catalog
as $function$
begin
  new.searchable_tags_normalized :=
    to_tsvector(
      'simple',
      private.normalize_arabic_search_text(array_to_string(coalesce(new.tags, '{}'::text[]), ' '))
    )
    ||
    to_tsvector(
      'simple',
      private.normalize_arabic_search_text_mapped(array_to_string(coalesce(new.tags, '{}'::text[]), ' '))
    );
  return new;
end;
$function$;

-- Fail closed. If the function above did not take, stop before recomputing every row with the
-- expression that caused the defect.
do $$
begin
  if position(
    'normalize_arabic_search_text_mapped'
    in pg_get_functiondef('private.refresh_article_tags_search_vector()'::regprocedure)
  ) = 0 then
    raise exception 'refresh_article_tags_search_vector still writes the strip fold only';
  end if;
end
$$;

-- Rows inserted or edited between the backfill and this migration carry the single fold, so the
-- column is recomputed again. This UPDATE does not touch tags, so the trigger does not fire and
-- the expression below is the one that lands.
update public.articles
set searchable_tags_normalized =
  to_tsvector(
    'simple',
    private.normalize_arabic_search_text(array_to_string(coalesce(tags, '{}'::text[]), ' '))
  )
  ||
  to_tsvector(
    'simple',
    private.normalize_arabic_search_text_mapped(array_to_string(coalesce(tags, '{}'::text[]), ' '))
  );

analyze public.articles;
