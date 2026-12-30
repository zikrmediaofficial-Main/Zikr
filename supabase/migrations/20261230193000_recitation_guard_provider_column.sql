-- THE EXEMPTION REGISTER.
--
-- Every guard in this database whose refusal has an exemption keyed to a content field, with whether
-- that exemption actually fires. It lives at the top of the newest trigger migration because the next
-- person writing one reads this file, not a chat log, and a list that lives in a conversation does
-- not stop the next dead exemption.
--
--   1. video_generation_request_requires_recitation - 20261222180000 (corrected by this migration)
--        placement = 'manual'                 content key     fires
--        type = 'prophet_story_episode'       content key     fires
--        provider = 'claymation-manual'       COLUMN          never fired until this migration
--   2. video_generation_request_source_text_guard - 20261230190000
--        content.memoryPurged                 content key     fires (the admin purge)
--        placement / claymation / story type  content key     unreachable: the category gate
--                                                             returns before the exemptions
--   3. video_generation_request_requires_source - 20261218130000
--        content.workflow = 'prophet-story'   content key     fires; a scope, not an exemption
--   4. videos_refuse_unreviewed_promotion - 20261216130000
--        metadata source_verification_status                  the pass condition, not an escape
--   5. enforce_source_on_publish - 20261125210000
--        table allowlist in omnis_source_gate_config          gate off by default
--   6. status CHECK constraints - 20261218200000, 20261220120000
--                                                             value lists, not content-keyed
--
-- The rule the register exists to enforce: an exemption read from the wrong location never fires and
-- reads as coverage. When you add one, write where the value lives and the line you read it from, and
-- check that the condition in front of it can actually reach it.
--
-- The recitation guard's claymation exemption reads a column it was looking for inside content.
--
-- 20261222180000_video_request_recitation_guard.sql exempts two doors. The first, placement = 'manual',
-- reads a key that really is inside content. The second reads `new.content ->> 'provider'` - and
-- provider is a COLUMN on public.video_generation_requests, added by
-- 20261002100000_multi_provider_free_video_engine.sql and written row-level
-- (manual-episode-placement.ts:336 passes provider 'clay-series-manual'; video-automation.ts:267
-- spreads options.provider onto the row). So that half of the exemption has never matched a row.
--
-- It was found while writing 20261230190000_source_locked_text_cannot_be_blanked.sql, which had the
-- same mistake in its own claymation exemption. That one was caught before it was applied; this one
-- has been in production since 22 December.
--
-- WHAT IT COSTS TODAY. A row carrying provider 'claymation-manual' is not exempt, so the guard falls
-- through to video_request_states_its_recitation and refuses the insert unless the row declares
-- content.hasRecitation = false. The prophet-story seeder (build-yunus-rows.ts) builds a content
-- document with no recitation keys at all, so its rows are refused today and would have been exempt
-- as their author intended. That is the five films the 22 December header counted.
--
-- SO THIS IS A LOOSENING, and it is named as one rather than slipped in: after this migration a
-- claymation row that declares nothing is accepted where today it is refused. It restores the
-- exemption the original header describes. If the owner would rather those rows declare their
-- recitation than be exempt, the right change is the opposite one - delete the exemption and fix the
-- seeder - and this migration is then not needed. That decision is not mine to make and is not made
-- here.
--
-- WHERE EACH MARKER LIVES, checked rather than assumed:
--
--   placement      a key inside content. manual-episode-placement.ts:317 builds it in the `content`
--                  object. Correct in the original, unchanged here.
--   type           a key inside content ("prophet_story_episode", create/route.ts:410). Correct in the
--                  original, unchanged here.
--   provider       a COLUMN, and also a key inside content.ai on the prophet-story seeders
--                  (build-yunus-rows.ts:84). Read from all three below: new.provider,
--                  content->>'provider', content->'ai'->>'provider'. The last two are kept for rows
--                  written by a tree that still puts it in content.
--
-- The rest of the function is the 22 December body, unchanged, including its message and hint: a
-- replacement that also rewrote the refusal would make this diff unreadable and would hide the one
-- line that matters.
--
-- Rollback: supabase/rollbacks/20261230193000_recitation_guard_provider_column.rollback.sql

begin;

create or replace function public.video_request_requires_recitation_declaration()
returns trigger
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $fn$
declare
  placement text;
  provider text;
  content_type text;
begin
  placement := coalesce(new.content ->> 'placement', '');
  -- The column first, because that is where every writer puts it; then the two content locations a
  -- writer from another tree might use. A value could be in either place, so both are read.
  provider := coalesce(
    nullif(btrim(coalesce(new.provider, '')), ''),
    nullif(btrim(coalesce(new.content ->> 'provider', '')), ''),
    nullif(btrim(coalesce(new.content -> 'ai' ->> 'provider', '')), ''),
    ''
  );
  content_type := coalesce(new.content ->> 'type', '');

  -- The two counted doors. Named here rather than implied, with the reason in the header above.
  if placement = 'manual' then
    return new;
  end if;
  if provider = 'claymation-manual' or content_type = 'prophet_story_episode' then
    return new;
  end if;

  if public.video_request_states_its_recitation(new.content) then
    return new;
  end if;

  raise exception using
    errcode = '23514',
    message = format(
      'لم يُقبل طلب «%s»: كل فيديو يجب أن يحدد مصدر تلاوته أو ينص على أنه بلا تلاوة — لا يُسجَّل الطلب في الطابور قبل ذلك.',
      coalesce(nullif(btrim(coalesce(new.title, '')), ''), 'بدون عنوان')
    ),
    hint = 'A generation request must state its recitation: content.recitationSourceId with its chapters, or content.hasRecitation = false. hasRecitation = true alone says the row has recitation and does not say whose, and is refused here instead of being caught at publish.';
end;
$fn$;

comment on function public.video_request_requires_recitation_declaration() is
  'Refuses a generation request that cannot state its recitation, before the row exists. Exempts the manual-episode-placement writer (content.placement = manual) and the claymation renderer (provider claymation-manual - read from the provider COLUMN, from content.provider and from content.ai.provider - or content type prophet_story_episode), both counted in 20261218130000. Reads public.video_request_states_its_recitation, which mirrors statesItsRecitation in TypeScript.';

drop trigger if exists video_generation_request_requires_recitation on public.video_generation_requests;

create trigger video_generation_request_requires_recitation
  before insert on public.video_generation_requests
  for each row
  execute function public.video_request_requires_recitation_declaration();

commit;
