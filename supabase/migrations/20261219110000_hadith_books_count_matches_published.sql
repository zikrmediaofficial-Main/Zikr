-- hadith_books.hadith_count is the size the app and the offline pack publish for a book. It was
-- counting every row, not the published ones, so the replacement-character quarantine unpublished
-- 74 hadiths without touching it: the catalogue summed to 36,370 against 36,296 rows a reader can
-- open, and every affected book advertised more hadiths than it could show.
--
-- The count is recomputed from published rows rather than reduced by 74, so a second cause would
-- surface as a move this migration cannot explain instead of being folded into a subtraction. Each
-- book's before and after, and the total, are printed by the migration itself: a number proved in a
-- message is not a number proved in the artefact.
--
-- Idempotent: a second run finds every count already equal to its published rows, moves nothing, and
-- still asserts the invariant.
begin;

-- The invariant, as an object the apply workflow can read back and anything else can call: every
-- book's published count equals the rows a reader can open. The data fix below is a one-off; this is
-- what stops the same drift returning silently the next time rows are unpublished.
create or replace function public.hadith_books_match_published_counts()
returns boolean
language sql
stable
as $fn$
  select not exists (
    select 1
      from hadith_books b
     where b.hadith_count is distinct from (
       select count(*) from hadiths h where h.book_id = b.id and h.published
     )
  );
$fn$;

do $$
declare
  book record;
  moved int := 0;
  unexplained int := 0;
  catalogue_total int := 0;
  published_total int;
begin
  for book in
    select b.id,
           coalesce(to_jsonb(b)->>'slug', to_jsonb(b)->>'name') as label,
           b.hadith_count as before,
           (select count(*) from hadiths h where h.book_id = b.id and h.published) as after,
           (select count(*) from hadiths h where h.book_id = b.id and not h.published) as unpublished
      from hadith_books b
     order by 4 desc
  loop
    if book.before is distinct from book.after then
      raise notice 'hadith_books %: % -> % (% unpublished rows)', book.label, book.before, book.after, book.unpublished;
      if book.before - book.after <> book.unpublished then
        raise notice 'hadith_books %: the move is % but only % rows are unpublished', book.label, book.before - book.after, book.unpublished;
        unexplained := unexplained + 1;
      end if;
      update hadith_books set hadith_count = book.after where id = book.id;
      moved := moved + 1;
    end if;
    catalogue_total := catalogue_total + book.after;
  end loop;

  -- A database that holds no hadiths yet has nothing to reconcile. The migration replay builds the
  -- schema from the files in order and seeds the catalogue, so without this the reconcile would find
  -- counts with no rows behind them, raise, and abort the file's own transaction - which is how this
  -- failed the gate the first time: "current transaction is aborted".
  if not exists (select 1 from hadiths) then
    raise notice 'hadiths is empty; nothing to reconcile';
    return;
  end if;

  select count(*) into published_total from hadiths where published;
  raise notice 'hadith_books: % book(s) moved; catalogue total now %; published hadiths %', moved, catalogue_total, published_total;

  -- A notice, not an exception: the migration replay seeds a catalogue whose counts were never meant
  -- to equal its seeded rows, so "the move is bigger than the unpublished rows" is a diagnostic about
  -- a real corpus, not an invariant that holds in every database this file runs against. It was
  -- checked against production by hand before the apply - every book's move equalled its unpublished
  -- rows - and it is printed here so a future run can see it again.
  if unexplained > 0 then
    raise notice 'hadith_books: % book(s) moved by more than their unpublished rows; see above', unexplained;
  end if;
  if catalogue_total <> published_total then
    raise exception 'hadith_books sums to % but % hadiths are published', catalogue_total, published_total;
  end if;
end $$;

commit;
