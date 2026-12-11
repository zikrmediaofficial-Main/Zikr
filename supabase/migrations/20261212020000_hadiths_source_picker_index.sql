-- The video worker's source picker reads the newest published, graded hadiths:
--   /rest/v1/hadiths?published=eq.true&grade_ar=not.is.null&order=created_at.desc&limit=200
--
-- Nothing supported that shape. hadiths_published_idx only narrows to published rows, so the
-- planner read and sorted the whole corpus (36,370 rows, wide text_ar) on every worker run.
-- On 2026-12-11 that read started hitting the statement timeout (measured 9.1-9.9s against an
-- 8s ceiling), and because seeding ran before queue draining the exception killed the run
-- before it processed a single request.
create index if not exists hadiths_source_picker_idx
  on public.hadiths (created_at desc)
  where published is true and grade_ar is not null;
