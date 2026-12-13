# Content taxonomy: topics, tags and categories

Three different things describe the same corpus, and they do not line up. Knowing which one
answers which question is what keeps a 175-article library from being re-sorted by hand every
few weeks.

## The three layers

- **Tags** (`articles.tags`) are free text written per article. They are descriptive, they are
  not curated, and 25 published articles have none.
- **Topics** (`src/lib/content-topics.ts`) are a fixed vocabulary of thirteen subjects that
  every content kind maps into: quran, tafsir, hadith, seerah, dua, adhkar, tazkiyah, family,
  fiqh, aqeedah, history, knowledge, hardship, kids. The mapping is keyword based, on purpose,
  and anything that matches no topic stays unlinked rather than being forced into the nearest
  one. Topics are what drive `content_relations` and therefore the related block on a detail
  page.
- **Categories** (`article_categories`) are the five rows the article index filters by. Until
  2026-12-13 they were aqeedah, fiqh, tazkiyah, history and quran, while the topic vocabulary
  had thirteen.

## The finding worth keeping

The taxonomy was too coarse for the corpus, and no assignment exercise fixes that. 145 of 175
published articles had no category at all, because there was nowhere for a dua, an adhkar piece
or a hadith article to land. Filing a dua under tazkiyah to avoid a schema change is the
wrong-tag-worse-than-no-tag failure in a different place.

The temptation with a column that is 83% null is to fill it by rule and move on. Do not. Ask
what the row is and whether a category exists that actually describes it; add the category when
it does not.

## Current state after the 2026-12-13 pass

- duas-adhkar and hadith were added as categories.
- All 145 unassigned articles now carry a category, assigned from their topic where a topic
  existed and by reading the title where it did not.
- The relation builder (`scripts/link-related-content.ts`) still needs to run after any content
  change; it is idempotent and it is the only thing that writes `content_relations`.

## Rules

1. A new content kind gets a topic mapping first. If it maps to no topic, that is a gap in the
   vocabulary, not a reason to reuse a neighbour.
2. A new category needs a reason a reader would accept, not just a place to put a row.
3. Tags are descriptive, categories are navigational, topics are relational. Do not use one to
   do another's job.
