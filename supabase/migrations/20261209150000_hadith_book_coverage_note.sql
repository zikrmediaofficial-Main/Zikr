-- A book whose Arabic text is only partly available in the open source must say so
-- on its page. Before this column the page carried the collection's source total in
-- hadith_count while the table held a fraction of the rows, so the page claimed a
-- completeness it did not have.
alter table public.hadith_books add column if not exists coverage_note text;

comment on column public.hadith_books.coverage_note is
  'Rendered on the book page when the collection is only partly available in the open source.';

update public.hadith_books
set coverage_note = 'هذا الكتاب يعرض جزءاً من الأحاديث المتاحة في مصدرنا المفتوح، ولم تكتمل المجموعة بعد.'
where slug in ('ahmad', 'darimi');
