-- The book's source line names the provenances that book actually holds.
--
-- Every one of the nine rows said "Open-Hadith-Data (ODbL/DbCL)", and the rendered note said the
-- same sentence on every book page. Measured against public.hadiths on 2026-12-16, that is wrong
-- twice over:
--
--   * 35,301 rows carry a ref naming hadith-api citing sunnah.com; 1,066 carry an
--     Open-Hadith-Data ref; 3 carry dorar.net refs. So Open-Hadith-Data is 2.9% of the corpus,
--     and the string named it as the source of all of it.
--   * Open-Hadith-Data rows exist in five books - Muslim 704, Darimi 180, Ahmad 180, Nasa'i 1,
--     Malik 1 - and in four there are none at all: Bukhari, Tirmidhi, Ibn Majah, Abu Dawud. Those
--     four books were crediting a source they never had, and carrying licence names that were
--     never attached to their text. Darimi and Ahmad are the mirror image: 180 Open-Hadith-Data
--     rows each and no hadith-api row at all.
--
-- The uuid discriminator is not the source: 2,964 rows carry uuid v5 ids, and they split 1,066
-- Open-Hadith-Data and 1,898 hadith-api. A v5 id means the row came through the 2026-11-06 seed and
-- is in public/offline-content/v1/hadith.json (2,964 entries), which is a property of the seed, not
-- of the source. Using it as the discriminator would have credited Open-Hadith-Data with 2,964 rows
-- it does not have.
--
-- The licence names are not deleted from the data: they stay attached to the rows they belong to,
-- as the names our seed data records, and the reader note carries them only on the books that hold
-- those rows. The record is docs/HADITH_SOURCE_AND_RIGHTS_RECORD_2026-12-12.md.

update public.hadith_books
set source = 'hadith-api (عن sunnah.com), Open-Hadith-Data'
where slug in ('muslim', 'nasai', 'muwatta');

-- Darimi and Ahmad hold Open-Hadith-Data rows only, so naming hadith-api on them would be the same
-- fault in the other direction.
update public.hadith_books
set source = 'Open-Hadith-Data'
where slug in ('darimi', 'ahmad');

update public.hadith_books
set source = 'hadith-api (عن sunnah.com)'
where slug in ('bukhari', 'tirmidhi', 'ibnmajah', 'abudawud');
