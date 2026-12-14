-- Hadith book pages listed their rows with `order=hadith_number.asc` on a text
-- column, so a reader saw 1, 10, 100, 1000, 1001, ... instead of 1, 2, 3. With the
-- corpus expanded past four digits per book the order is the first thing a reader
-- meets, so the listing needs a numeric key to sort on.
alter table public.hadiths
  add column if not exists hadith_sort integer
  generated always as (
    nullif(regexp_replace(hadith_number, '\D', '', 'g'), '')::integer
  ) stored;

create index if not exists hadiths_book_sort_idx
  on public.hadiths (book_id, hadith_sort)
  where published is true;
