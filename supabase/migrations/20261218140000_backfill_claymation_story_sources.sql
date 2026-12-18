-- Backfill content.sourceId on the claymation story requests that were written without one.
--
-- Seven completed rows in video_generation_requests are prophet-story films with provider
-- claymation-manual and no sourceId: four are «الغزوات — الحلقة ١: بدر الكبرى» and three are
-- «أنبياء الله — الحلقة ١: يونس عليه السلام». They are real, published films. The ad-hoc script that
-- wrote them did not write the field - the same defect that produced the failed row 2a40dd30,
-- arriving in a benign form.
--
-- This backfills ONLY the rows whose source the repository can name. The Badr films map to
-- curated-story-badr in src/features/videos/data/curated-content.ts, which is the same text the
-- episode was cut from.
--
-- THE YUNUS ROWS ARE DELIBERATELY NOT TOUCHED. There is no curated entry for Yunus in
-- curated-content.ts - the file carries twelve story entries and none of them is Yunus - so naming
-- one here would be inventing a source for a film, which is worse than leaving the field empty and
-- saying so. They are listed by id in the comment below so the lane that made them can name the
-- entry it used:
--
--   5081c2ac…, 62c6c66e…, e0ff6a38…, 365820a9…, ef59d371…  (ids truncated in this note; the update
--   below matches by title and provider, never by a truncated id)
--
-- 2a40dd30 is also left exactly as it is: it is a prophet-story request with no published source,
-- which is a content gap rather than a missing field, and it should stay failed and legible.

begin;

update public.video_generation_requests
set content = content
  || jsonb_build_object(
       'sourceId', 'curated-story-badr',
       'sourceLabel', 'القرآن الكريم — الأنفال وآل عمران والسنة'
     )
where provider = 'claymation-manual'
  and category = 'story'
  and coalesce(content ->> 'sourceId', '') = ''
  and coalesce(content ->> 'curatedSourceId', '') = ''
  and title like '%بدر%'
  and status = 'completed';

commit;
