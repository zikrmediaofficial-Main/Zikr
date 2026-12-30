-- Rollback for supabase/migrations/20261230193000_recitation_guard_provider_column.sql
--
-- The migration replaced a function body, so the rollback puts the 22 December body back verbatim.
-- Dropping the trigger instead would not be a rollback: it would remove the recitation guard
-- entirely, which is a different change and not one this file is allowed to make quietly.
--
-- The body below is copied from 20261222180000_video_request_recitation_guard.sql, including the
-- exemption that reads provider out of content. That is the point of a rollback: it restores the
-- previous behaviour, including the defect, so the state is exactly what it was.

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

commit;
