# Hadith source and rights record, 2026-12-12

Corrected 2026-12-16: the row counts and the discriminator in the first version of this record were
wrong, and the correction is in "Source" and "The discriminator is the source, not the seed" below.

## What this records

The hadith content served by Zikr, where it came from, the terms it came under, and the two
decisions the owner made about it on 2026-12-12.

## Source

Measured against `public.hadiths` on 2026-12-16: 36,370 rows, all published, no null `ref`, 15
distinct ref strings. Each row's ref names its own book and source.

| provenance | rows | where |
| --- | --- | --- |
| hadith-api, citing sunnah.com | 35,301 | all nine books |
| Open-Hadith-Data | 1,066 | Muslim 704, Darimi 180, Ahmad 180, Nasa'i 1, Malik 1 |
| dorar.net, with a sunnah.com reference | 3 | added 2026-12-08 by `supabase/migrations/20261208190000_arafah_hadiths_and_ranked_hadiths.sql` |

35,301 + 1,066 + 3 = 36,370. The predicate `ref ilike '%sunnah%'` returns 35,304 rather than 35,301
because those three dorar refs also cite `sunnah.com/muslim:NNNN`; the counts above are by source,
not by string match.

Per book, the `source` line the page renders (`public.hadith_books.source`, set by
`supabase/migrations/20261217170000_hadith_book_sources_name_their_rows.sql`):

| book | rows | source line |
| --- | --- | --- |
| Bukhari | 7,554 (all hadith-api) | hadith-api (عن sunnah.com) |
| Muslim | 7,456 (6,749 hadith-api, 704 Open-Hadith-Data, 3 dorar) | hadith-api (عن sunnah.com), Open-Hadith-Data |
| Nasa'i | 5,673 (5,672 hadith-api, 1 Open-Hadith-Data) | hadith-api (عن sunnah.com), Open-Hadith-Data |
| Abu Dawud | 5,272 (all hadith-api) | hadith-api (عن sunnah.com) |
| Ibn Majah | 4,336 (all hadith-api) | hadith-api (عن sunnah.com) |
| Tirmidhi | 3,889 (all hadith-api) | hadith-api (عن sunnah.com) |
| Malik | 1,830 (1,829 hadith-api, 1 Open-Hadith-Data) | hadith-api (عن sunnah.com), Open-Hadith-Data |
| Darimi | 180 (all Open-Hadith-Data) | Open-Hadith-Data |
| Ahmad | 180 (all Open-Hadith-Data) | Open-Hadith-Data |

Every row was created before 2026-12-11 except the three dorar rows of 2026-12-08. The
Open-Hadith-Data rows were all created on 2026-11-06, the seed date; the hadith-api rows span
2026-11-06 to 2026-12-09. There is no hadith-api import in this repository - the string appears only
in article JSON and one video resolver - so 35,301 rows were written by a process whose code is not
here.

**What the first version of this record said, and why it was wrong.** It recorded Open-Hadith-Data
as the source of all nine books and of all 36,370 rows, and it carried two numbers that do not
reproduce under any predicate: 36,251 hadith-api rows (the count is 35,301) and 35,666 rows written
by an import not in this repo (that is true of 35,301). Open-Hadith-Data is 2.9% of the corpus, and
four of the nine books hold none of it at all.

## The discriminator is the source, not the seed

The tempting discriminator was the uuid version: 2,964 rows carry v5 ids and 33,406 carry v4. It is
a property of the seed, not of the source. Those 2,964 rows split 1,066 Open-Hadith-Data and 1,898
hadith-api, and `public/offline-content/v1/hadith.json` holds exactly those 2,964 entries. So a v5 id
means "this row came through the 2026-11-06 seed and is in the offline snapshot".

Using it as the Open-Hadith-Data discriminator would have credited that source with 2,964 rows it
does not have - a false credit to a licensor, which is the worst kind of wrong to put in a rights
record. A rights record's discriminator has to name the source directly, or it is measuring
something adjacent and reporting it as the thing.

## Terms

- Database: **ODbL**, the Open Database License.
- Contents: **DbCL**, the Database Contents License.

**We do not hold a copy of either licence text in this repository, and no URL for the dataset was
ever recorded.** The licence names above are the ones recorded in the seed migrations
`supabase/migrations/20260814220001_seed_open_hadith_library.sql` through
`supabase/migrations/20260814220009_seed_open_hadith_library.sql`. This is stated plainly because it
is the weak point of this record: if anyone asks us to show the terms we accepted, we cannot, and the
honest answer is that we are relying on the names as recorded at seed time. Obtaining and storing the
actual texts is outstanding work.

The names are attached to the Open-Hadith-Data rows and to nothing else. They are carried as names
our data records, not asserted over the corpus: 97% of the text came through hadith-api citing
sunnah.com, and this record makes no licence claim about it.

## Decision 1 (2026-12-12): attribution is rendered in the product, per book

Before 2026-12-12 the source string existed only inside `hadith.json` and `hadith_books.json`, where
no reader would see it.

It is rendered by `src/features/hadith/components/hadith-source-note.tsx` on the hadith book page and
the hadith detail page, from the book's own `source` line (the sentence is built in
`hadith-source-note-text.ts`). On a book that holds Open-Hadith-Data rows:

> Source: hadith-api (عن sunnah.com), Open-Hadith-Data. The Open-Hadith-Data rows are the ones our
> seed data records under the names ODbL (database) and DbCL (contents); those names are carried
> from that record and are not asserted over the rest of the text.

> المصدر: hadith-api (عن sunnah.com)، Open-Hadith-Data. صفوف Open-Hadith-Data هي ما تسجّله بذرة
> بياناتنا بالاسمين ODbL لقاعدة البيانات وDbCL للمحتوى، وهما اسمان منقولان من ذلك السجل ولا يُنسبان
> إلى بقية النص.

On a book with no Open-Hadith-Data rows the note is the source line alone: `Source: hadith-api (عن
sunnah.com).` and no licence names. Darimi and Ahmad, which hold nothing else, read `Source:
Open-Hadith-Data.` plus the same licence sentence - naming hadith-api on them would have been the
same fault in the other direction. On a page served from the bundled snapshot or the external API,
where the book row was never read, the note names both provenances and asserts no licence.

## Decision 2 (2026-12-12): the share-alike is accepted, not avoided

ODbL requires a derived database that is distributed publicly to be offered under ODbL. We publish
the derived hadith database at `/offline-content/v1/hadith.json` on the open web, which is
distribution, so the obligation applies.

The owner's decision, 2026-12-12: **accept it.** The published derived database is offered under the
same ODbL terms. The alternative considered and rejected was to stop publishing the file, which
would have broken the offline reading feature.

For a site whose purpose is spreading religious content, permitting someone else to reuse the
hadith database under the same terms is consistent with what the product is rather than a cost.

## Outstanding

1. Obtain and store the ODbL and DbCL texts, and a URL for the dataset. Until then this record
   rests on the licence names as recorded in the seeds.
2. ~~`src/features/hadith/data/fallback.ts` credits `sunnah.com` for the same books, which does not
   match the seeded source. One of the two is wrong.~~ Closed 2026-12-16: the fallback was right and
   the book rows were wrong. 35,301 of 36,370 rows came through hadith-api citing sunnah.com.
3. `grade_en` is missing on 3 of 36,370 rows and `text_en` on 34,440. The English surface falls
   back to Arabic with a label saying so, rather than showing an empty field.
4. The per-book split of the export, so a phone does not download 134 MB to read offline.
5. The 35,301 hadith-api rows were written by an import whose code is not in this repository. Until
   that code is found or replaced, this record cannot say what the import itself recorded about
   terms - only what each row's ref says.
