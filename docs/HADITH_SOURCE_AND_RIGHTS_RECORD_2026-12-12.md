# Hadith source and rights record, 2026-12-12

## What this records

The hadith content served by Zikr, where it came from, the terms it came under, and the two
decisions the owner made about it on 2026-12-12.

## Source

**Open-Hadith-Data.** Recorded as `"Open-Hadith-Data (ODbL/DbCL)"` on all nine rows of
`public.hadith_books`, and in the seed migrations
`supabase/migrations/20260814220001_seed_open_hadith_library.sql` through
`supabase/migrations/20260814220009_seed_open_hadith_library.sql`.

Nine books, 36,370 published hadiths, all of them created before 2026-12-11. The books were seeded
on 2026-11-06. Nothing in this dataset arrived on 2026-12-12: on that date the offline export ran
for the first time since the repository was imported, and produced 134.83 MB of `hadith.json`
against a committed file of 13.7 MB that had not been regenerated since.

## Terms

- Database: **ODbL**, the Open Database License.
- Contents: **DbCL**, the Database Contents License.

**We do not hold a copy of either licence text in this repository, and no URL for the dataset was
ever recorded.** The licence names above are the ones recorded in the seed migrations. This is
stated plainly because it is the weak point of this record: if anyone asks us to show the terms we
accepted, we cannot, and the honest answer is that we are relying on the names as recorded at seed
time. Obtaining and storing the actual texts is outstanding work.

## Decision 1: attribution is rendered in the product

ODbL and DbCL both require the source to be credited where the content is shown. Before
2026-12-12 the source string existed only inside `hadith.json` and `hadith_books.json`, where no
reader would see it.

It is now rendered by `src/features/hadith/components/hadith-source-note.tsx` on the hadith book
page and the hadith detail page:

> Source: Open-Hadith-Data, database under ODbL and contents under DbCL. This derived database is
> published under the same ODbL terms.

Arabic:

> المصدر: Open-Hadith-Data، قاعدة البيانات بموجب ODbL والمحتوى بموجب DbCL، وهذه القاعدة المشتقّة
> منشورة بالشروط نفسها.

## Decision 2: the share-alike is accepted, not avoided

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
2. `src/features/hadith/data/fallback.ts` credits `sunnah.com` for the same books, which does not
   match the seeded source. One of the two is wrong, and the fallback is what a reader sees when
   the database is unreachable. Reconcile it before the next content change.
3. `grade_en` is missing on 3 of 36,370 rows and `text_en` on 34,440. The English surface falls
   back to Arabic with a label saying so, rather than showing an empty field.
4. The per-book split of the export, so a phone does not download 134 MB to read offline.
