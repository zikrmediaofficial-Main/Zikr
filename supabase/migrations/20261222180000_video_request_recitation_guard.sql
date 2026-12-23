-- A generation request that cannot state its recitation is refused by the database, not by whoever
-- happened to write the row.
--
-- On 21 December a film (7d877d47) was created with every recitation field null and only caught at
-- publish. The rights work was fail-closed at publish and at build and open at creation: nothing
-- stood between a writer and a row that cannot say what its audio is.
--
-- THE DEFINITION IS NOT RESTATED HERE. public.video_request_states_its_recitation, added in
-- 20261222170000, is the database's copy of statesItsRecitation in
-- src/features/videos/services/recitation-approval.ts, and scripts/tests/recitation-guard-drift.integration.sh
-- holds the two together row by row. This migration only decides WHEN the question is asked.
--
-- THE SCOPE IS EVERY ROW THAT IS NOT EXEMPT, deliberately, and the exemption list is the whole of
-- the scope decision. The row cannot answer "am I a film": video_generation_requests carries no
-- content_type and no recitation_source_id column, and clay_video / quran_video are decided later
-- in social_publish_queue. A narrower condition - category quran, or a video workflow - would have
-- missed the row that motivated this, which was a prophet-story episode. So the guard asks the
-- question every row can answer, and the writers that legitimately cannot answer it are named
-- below with the reason, rather than left out silently.
--
-- THE EXEMPTIONS, copied from 20261218130000_video_request_requires_source.sql where the same two
-- doors were counted:
--
--   1. The manual episode placement writer (src/features/social/services/manual-episode-placement.ts)
--      inserts category 'other', provider 'clay-series-manual', status 'completed', with a video_url
--      and content carrying placement: "manual", fileSha256 and the approver. Its own guard is the
--      file hash and the approver it requires, not a source. The series publishes every Monday and
--      Thursday through this path; refusing it would stop the series.
--   2. The claymation renderer path (provider claymation-manual, content type
--      prophet_story_episode) is exempt for the same counted reason: five completed films carry that
--      shape with no source, and refusing them would refuse a path that works today.
--
-- Both exemptions are keyed to what the writer records, not to a caller's name: a row that says
-- placement manual, or names the claymation provider, is on that path whatever wrote it.
--
-- EVERY OTHER IN-REPO WRITER DECLARES. They all funnel through createVideoGenerationRequest, which
-- now writes hasRecitation: false when the request declares no audio and refuses a request that
-- declares audio without a source. A writer outside this repository that is neither exempt nor
-- declaring will be refused, which is the point: it is writing a row that cannot say what it is.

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
  provider := coalesce(new.content ->> 'provider', '');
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
  'Refuses a generation request that cannot state its recitation, before the row exists. Exempts the manual-episode-placement writer (content.placement = manual) and the claymation renderer (provider claymation-manual / prophet_story_episode), both counted in 20261218130000. Reads public.video_request_states_its_recitation, which mirrors statesItsRecitation in TypeScript.';

drop trigger if exists video_generation_request_requires_recitation on public.video_generation_requests;

create trigger video_generation_request_requires_recitation
  before insert on public.video_generation_requests
  for each row
  execute function public.video_request_requires_recitation_declaration();

commit;
