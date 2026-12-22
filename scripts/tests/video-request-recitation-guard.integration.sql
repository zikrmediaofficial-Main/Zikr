-- The creation-time guard, proved the way the source trigger's own test proves its refusal: count
-- the rows before and after a refused insert, so "refused" means the row never existed rather than
-- was written and then rolled back by something else.

\set ON_ERROR_STOP on

create temp table counts_before as select count(*)::int as n from video_generation_requests;

-- 1. The exempt doors still open. A row the series publishing writes every Monday and Thursday must
--    not be refused, or this guard stops the series.
insert into video_generation_requests (title, category, content)
values ('handmade episode', 'other', ('{"placement":"manual","fileSha256":"' || repeat('a', 64) || '","approvedBy":"owner"}')::jsonb);
insert into video_generation_requests (title, category, content)
values ('claymation render', 'story', '{"provider":"claymation-manual","type":"prophet_story_episode"}'::jsonb);

-- 2. A declared source is accepted, and so is an explicit "no recitation".
insert into video_generation_requests (title, category, content)
values ('named source', 'quran', '{"recitationSourceId":"aqib-azeez-cc0","recitationChapters":[1]}'::jsonb);
insert into video_generation_requests (title, category, content)
values ('no recitation', 'dua', '{"hasRecitation":false,"text":"..."}'::jsonb);

-- 3. THE REFUSALS, each counted. A bare hasRecitation = true, a silent row, and a row that declares
--    audio without a source must all fail, and the table must not grow by them.
do $$
declare
  before_count int;
  after_count int;
begin
  select count(*) into before_count from video_generation_requests;

  begin
    insert into video_generation_requests (title, category, content)
    values ('bare true', 'quran', '{"hasRecitation":true}'::jsonb);
    raise exception 'a bare hasRecitation = true was accepted by the trigger';
  exception when check_violation then
    null; -- refused, as it must be
  end;

  begin
    insert into video_generation_requests (title, category, content)
    values ('verse citing', 'quran', '{"surah":8,"ayahFrom":7,"ayahTo":11,"text":"..."}'::jsonb);
    raise exception 'a verse-citing request that declares no recitation was accepted by the trigger';
  exception when check_violation then
    null;
  end;

  begin
    insert into video_generation_requests (title, category, content)
    values ('silent', 'quran', '{"audioUrl":"https://cdn.example/x.mp3"}'::jsonb);
    raise exception 'a row that declares nothing was accepted by the trigger';
  exception when check_violation then
    null;
  end;

  begin
    insert into video_generation_requests (title, category, content)
    values ('numeric source', 'quran', '{"recitationSourceId":42}'::jsonb);
    raise exception 'a numeric recitationSourceId was accepted by the trigger';
  exception when check_violation then
    null;
  end;

  select count(*) into after_count from video_generation_requests;
  if after_count <> before_count then
    raise exception 'the refused inserts changed the row count: % before, % after - the refusal fired after the row existed',
      before_count, after_count;
  end if;
end $$;

-- 4. And the refusal names the row it refused, so an operator reading the error knows which request
--    was not written.
do $$
declare
  v_message text;
begin
  begin
    insert into video_generation_requests (title, category, content)
    values ('explains itself', 'quran', '{"hasRecitation":true}'::jsonb);
  exception when check_violation then
    get stacked diagnostics v_message = message_text;
  end;
  if v_message is null or position('explains itself' in v_message) = 0 then
    raise exception 'the refusal did not name the row it refused: %', coalesce(v_message, '(no message)');
  end if;
end $$;

select count(*) as rows_present from video_generation_requests;
