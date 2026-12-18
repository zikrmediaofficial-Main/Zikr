-- A prophet story request with no published source is refused by the database, not by
-- whoever happened to write the row.
--
-- On 2026-12-18 the panel showed «1 فاشل» for a story request (2a40dd30). Its content was
-- a prophet_story_episode with no sourceId anywhere in it, provider claymation-manual,
-- template_version claymation-manual-v2 - a version that exists in the repository only as
-- a test fixture. Nothing in the repository writes that row: the studio's create route
-- refuses at submission when sourceId is empty, the prophets panel cannot submit without
-- a source, and no in-repo writer omits one. It was written straight into the table with
-- the service key by a script outside the repository.
--
-- The worker then rejected it three times ("story video rejected: a selected, published
-- source is required") and it landed as «فاشل», which reads on the panel as a system
-- fault when the truth is a content gap: that story has no published source yet.
--
-- Nothing fills sourceId after insert - every in-repo writer sets it at insert, and the
-- only later read is the worker at claim time - so refusing the insert cannot break a
-- create-then-attach workflow.
--
-- SCOPE, deliberately narrow: only the rows this is about, a story request that is a
-- prophet story episode or comes from the claymation manual path. Promo, kids, Layl and
-- quran seeds all set a source, but a guard that is provably right on its own rows is
-- worth more than one that is merely not-yet-broken on every row.
--
-- This is the backstop, not the fix: the claymation lane has no committed writer, which
-- is why an out-of-band row could arrive with a version that exists nowhere but a fixture.
-- The committed writer is the fix; this refuses the next row that skips it.

begin;

create or replace function public.video_generation_request_requires_source()
returns trigger
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $fn$
declare
  source_id text;
  is_prophet_story boolean;
begin
  is_prophet_story :=
    coalesce(new.category, '') = 'story'
    and (
      coalesce(new.content ->> 'type', '') = 'prophet_story_episode'
      or coalesce(new.provider, '') = 'claymation-manual'
    );

  if not is_prophet_story then
    return new;
  end if;

  source_id := coalesce(
    nullif(btrim(coalesce(new.content ->> 'sourceId', '')), ''),
    nullif(btrim(coalesce(new.content ->> 'curatedSourceId', '')), '')
  );

  if source_id is null then
    raise exception using
      errcode = '23514',
      message = format(
        'لم يُقبل طلب «%s»: فيديو قصة يحتاج مصدرًا منشورًا محددًا. اختر النص من مكتبة المصادر ثم أعد الإرسال — لا يُسجَّل الطلب في الطابور قبل ذلك.',
        coalesce(nullif(btrim(coalesce(new.title, '')), ''), 'بدون عنوان')
      ),
      hint = 'A prophet story request with no content.sourceId is rejected by the worker three times and lands as فاشل. It is refused here instead, before it costs three attempts.';
  end if;

  return new;
end;
$fn$;

comment on function public.video_generation_request_requires_source() is
  'Refuses a prophet story / claymation request inserted without content.sourceId, so the content gap is named at submission instead of surfacing as a failed request three attempts later.';

drop trigger if exists video_generation_request_requires_source on public.video_generation_requests;

create trigger video_generation_request_requires_source
  before insert on public.video_generation_requests
  for each row
  execute function public.video_generation_request_requires_source();

commit;
