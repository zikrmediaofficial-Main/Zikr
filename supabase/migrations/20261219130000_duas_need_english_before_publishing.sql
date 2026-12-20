-- A bilingual site published five supplications today with an empty text_en. They are the
-- zikr-dua-hadith series: each carries a hadith's Arabic and a citation, and the hadith it names has
-- no English in the corpus, so there was no translation to carry over. Nothing invented one, and the
-- refresh is what noticed - scripts/tests/duas-no-placeholder.test.ts failed the pack on
-- zikr-dua-hadith-bukhari-6306-sayyid-al-istighfar, not a person reading a page.
--
-- A dua a reader cannot read in English is a smaller problem than a dua that opens half empty, and
-- unpublishing is reversible, so these go back to unpublished until they have English. The rule that
-- stops the next one is the function below: published means readable in both languages.
--
-- Idempotent: a second run finds no published dua without English, moves nothing, and still asserts.
begin;

create or replace function public.duas_have_english_when_published()
returns boolean
language sql
stable
as $fn$
  select not exists (
    select 1
      from duas
     where published
       and (text_en is null or btrim(text_en) = '')
  );
$fn$;

do $$
declare
  dua record;
  moved int := 0;
  remaining int;
begin
  if not exists (select 1 from duas) then
    raise notice 'duas is empty; nothing to reconcile';
    return;
  end if;

  for dua in
    select slug, coalesce(source_en, '-') as source
      from duas
     where published
       and (text_en is null or btrim(text_en) = '')
     order by slug
  loop
    raise notice 'unpublishing % (no English text; source %)', dua.slug, dua.source;
    update duas set published = false, updated_at = now() where slug = dua.slug;
    moved := moved + 1;
  end loop;

  select count(*) into remaining
    from duas
   where published
     and (text_en is null or btrim(text_en) = '');

  raise notice 'duas: % unpublished; published duas without English text now %', moved, remaining;

  if remaining > 0 then
    raise exception 'a published dua still has no English text (% remaining)', remaining;
  end if;
end $$;

commit;
