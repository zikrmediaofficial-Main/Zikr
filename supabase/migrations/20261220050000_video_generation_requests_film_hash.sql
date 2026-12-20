-- The film, not the render.
--
-- video_generation_requests.content_hash covers templateVersion, language and style, and the
-- template is bound per automation key. The same words under a different key bind a different
-- template, which changes those three fields, which changes the hash - so both rows pass
-- video_generation_requests_content_hash_unique and the channel ends up with the same film twice.
-- By 20 December 2026 that had happened thirteen times.
--
-- film_hash covers what makes two films the same film: category, source, the words and the
-- format. Nothing about how it was made. It is computed by
-- src/features/videos/providers/film-content-hash.ts (filmContentHash) over the four fields
-- joined by U+001F, sha256 hex.
--
-- The column is nullable and NOT unique on purpose. Nullable, because the fourteen existing
-- duplicate groups are a record of what happened and are not being rewritten to hide it. Not
-- unique, because a film that failed to render must be able to be queued again: the refusal lives
-- in the writer (assertNoDuplicateFilm), where it can name the existing film and let a retry of a
-- failed film through. A unique index here would refuse the retry as well, and would have to be
-- satisfied by editing fourteen published rows.
--
-- No backfill in this migration. The words of a row are not always in content->>'script' - the
-- writer takes the first non-empty of textAr, text, script, prompt, narration and only then
-- description - and a backfill that guessed the field would write a hash that means something
-- different from the one the writer computes. The backfill runs from the same function, in
-- scripts/backfill-film-hash.mjs, and is verified by recomputing every row and comparing.

alter table public.video_generation_requests
  add column if not exists film_hash text;

comment on column public.video_generation_requests.film_hash is
  'sha256 over category, sourceId, words and format joined by U+001F - the film, not the render. Written by createVideoGenerationRequest; null on rows created before 2026-12-20 until the backfill runs.';

create index if not exists video_generation_requests_film_hash_idx
  on public.video_generation_requests (film_hash)
  where film_hash is not null;
