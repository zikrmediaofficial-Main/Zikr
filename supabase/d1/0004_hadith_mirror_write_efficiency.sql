-- The composite primary key already provides the lookup index on (book_slug, hadith_number).
-- Remove the redundant explicit index without changing the primary-key autoindex.
DROP INDEX IF EXISTS hadith_mirror_rows_book;
