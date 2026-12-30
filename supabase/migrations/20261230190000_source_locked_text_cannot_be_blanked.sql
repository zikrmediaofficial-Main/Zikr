-- A source-locked row's text cannot be blanked by an UPDATE, whoever sends it.
--
-- Two films published with no words in them, and both were rows whose content.textAr was the empty
-- string while everything around it looked healthy:
--
--   JuOV5ssu4KA (request 2854ce9b, adhkar, created 2026-12-17, published 2026-12-19) carried an empty
--   textAr, so the card drew nothing and the narration fell back to the request's own description -
--   the template's boilerplate, «فيديو آلي لذكر مأثور...», which YouTube's speech recognition then
--   transcribed. Its text was written empty at seed by a worker build older than the merge that added
--   the seed-time refusal (9bce92bb, 16 December 07:48); the guard existed in main and not on the
--   machine.
--
--   Seven quran rows seeded 15-17 December carried the card LABEL in textAr instead of the verse
--   (quran-film-body.ts carries that count). Different shape, same field, same lesson: the field was
--   filled with something that is not a body, and nothing at the database asked what it was.
--
-- The guards in the application now refuse both at seed and at render. This migration exists because
-- neither of those covers a writer outside this repository: an UPDATE sent by hand, by a migration
-- from another tree, or by a tool nobody recorded passes no application guard at all. The database is
-- the only place every write has to go through.
--
-- WHAT IT REFUSES, AND ONLY THIS: an UPDATE that takes a source-locked row's content.textAr from
-- something to nothing. It does not require the text to be the right dhikr (assertAdhkarCardText and
-- the verse gate answer that), it does not touch INSERT (the writers guard their own rows), and it
-- does not stop a row that is ALREADY empty from being repaired: writing words into an empty field is
-- the repair, and refusing it would freeze the two published failures in place.
--
-- THE EXEMPTIONS, named here with their reason rather than left to be discovered later:
--
--   1. The admin purge (src/app/api/admin/video-purge/route.ts) replaces the document with
--      {memoryPurged: true, purgedAt, retainedRequestId}. That is a deletion of memory, not a film
--      losing its words, and it is its own audited step-up action. Keyed on content.memoryPurged.
--   2. The manual episode placement writer (src/features/social/services/manual-episode-placement.ts)
--      records placement: "manual" with a file hash and an approver instead of a source, and the
--      series publishes through it every Monday and Thursday.
--   3. The claymation renderer path (provider claymation-manual, content type prophet_story_episode)
--      completes rows with no source by design - five such films existed when 20261218130000 was
--      written.
--   4. A writer that sets content to NULL is removing the document rather than leaving an empty one,
--      and an empty document is the shape this rule is about.
--
-- WHERE EACH MARKER ACTUALLY LIVES, because two of these were written against the wrong location the
-- first time and an exemption in the wrong place is worse than no exemption - it reads as coverage:
--
--   placement      a key inside content. Checked at src/features/social/services/manual-episode-
--                  placement.ts:317, inside the `content` object it passes to the one writer.
--   type           a key inside content ("prophet_story_episode", create/route.ts:410).
--   provider       a COLUMN on the table, added by 20261002100000_multi_provider_free_video_engine.sql
--                  and written row-level (manual-episode-placement.ts:336 sets provider
--                  'clay-series-manual'). It is also a key inside content.ai on the prophet-story
--                  seeders (build-yunus-rows.ts:84). So the exemption reads all three: new.provider,
--                  content->>'provider' and content->'ai'->>'provider'.
--
-- AND THE HONEST LIMIT: exemptions 2 and 3 are not reachable today. Both writers record category
-- "story" or "other", and the category gate at the top of the function returns before the exemptions
-- are consulted. They are kept because the gate is a list that can grow - the day a claymation or
-- manual row is written under a source-locked category, the exemption is what stops this rule
-- refusing a path that works. They are named here rather than left out so nobody has to rediscover
-- that, and so nobody mistakes them for coverage of a door they do not cover.
--
-- Exemptions 2 and 3 are the same two doors counted in 20261218130000_video_request_requires_source.sql
-- and 20261222180000_video_request_recitation_guard.sql. Keyed to what the writer records on the row,
-- never to a caller's name.
--
-- Rollback: supabase/rollbacks/20261230190000_source_locked_text_cannot_be_blanked.rollback.sql

begin;

create or replace function public.video_request_source_text_cannot_be_blanked()
returns trigger
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $fn$
declare
  before_text text;
  after_text  text;
begin
  -- Only a source-locked category has a body that is supposed to be the source itself.
  if coalesce(new.category, '') not in ('adhkar', 'hadith', 'quran', 'dua') then
    return new;
  end if;

  -- Exemption 4: the document is gone, not emptied.
  if new.content is null then
    return new;
  end if;

  before_text := btrim(coalesce(old.content ->> 'textAr', ''));
  -- Nothing to protect, or a repair writing words in. Both allowed, deliberately.
  if before_text = '' then
    return new;
  end if;

  after_text := btrim(coalesce(new.content ->> 'textAr', ''));
  if after_text <> '' then
    return new;
  end if;

  -- Exemption 1: the admin purge writes a redacted document with no text on purpose.
  if coalesce(new.content ->> 'memoryPurged', '') = 'true' then
    return new;
  end if;
  -- Exemption 2: the manual episode placement path.
  if coalesce(new.content ->> 'placement', '') = 'manual' then
    return new;
  end if;
  -- Exemption 3: the claymation renderer path. The provider is a COLUMN, and the prophet-story
  -- seeders also carry it inside content.ai - read every place the value actually lives.
  if coalesce(new.provider, '') = 'claymation-manual'
     or coalesce(new.content ->> 'provider', '') = 'claymation-manual'
     or coalesce(new.content -> 'ai' ->> 'provider', '') = 'claymation-manual'
     or coalesce(new.content ->> 'type', '') = 'prophet_story_episode' then
    return new;
  end if;

  raise exception using
    errcode = '23514',
    message = format(
      'لا يمكن إفراغ نص طلب «%s» (%s): الطلب المصدر هو مصدره أو لا شيء، والنص الفارغ ليس نصًا.',
      coalesce(nullif(btrim(coalesce(new.title, '')), ''), 'بدون عنوان'),
      coalesce(new.category, '?')
    ),
    hint = 'This row had content.textAr and the update would leave it empty. A source-locked film is its source: restore the text from the source, or delete the request. The four writers that legitimately blank a document are listed in 20261230190000_source_locked_text_cannot_be_blanked.sql.';
end;
$fn$;

comment on function public.video_request_source_text_cannot_be_blanked() is
  'Refuses an UPDATE that empties content.textAr on an adhkar, hadith, quran or dua request. Covers writers outside this repository, which no application guard can see. Allows a repair that writes text into an already-empty field, and the four documented exemptions (admin purge, manual episode placement, claymation renderer, content set to null).';

drop trigger if exists video_generation_request_source_text_guard on public.video_generation_requests;

create trigger video_generation_request_source_text_guard
  before update on public.video_generation_requests
  for each row
  execute function public.video_request_source_text_cannot_be_blanked();

commit;
