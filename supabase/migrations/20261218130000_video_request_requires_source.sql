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
-- SCOPE, and it is narrower than the shape that broke - deliberately, after counting.
--
-- The first draft refused `category = 'story'` with `content->>'type' = 'prophet_story_episode'`
-- or `provider = 'claymation-manual'`. Counting the rows that condition covers found six:
-- five of them COMPLETED, with a rendered master on Cloudinary and no sourceId, and the one
-- that failed. Their content key sets are identical to the failed row's - same keys, same
-- provider, same template_version family - so there is no column that separates "the clay
-- renderer finished this" from "the template worker refused this".
--
-- A trigger on that condition would therefore have refused the shape that has produced five
-- working films. That is an outage on a path that works today, which is worse than the gap
-- it was written to close.
--
-- So this guard covers the shape the committed writer produces - `category: "other"` with
-- `workflow: "prophet-story"` - which is a shape no row in the table uses yet (counted: zero).
--
-- WHAT THIS DOES NOT COVER, and read this before assuming the table is guarded:
--
--   * The manual episode placement writer (src/features/social/services/manual-episode-placement.ts)
--     inserts with `category: "other"`, `provider: "clay-series-manual"`, `status: "completed"`,
--     a video_url, and content carrying `placement: "manual"`, fileSha256 and the approver - and
--     NO workflow and NO sourceId. That is the door a row was written through at 17:12 on
--     18 December, and this trigger would not have refused it.
--     The scope and that door do not intersect. Its own guard is the file hash and the
--     approver it requires, not a source.
--   * The claymation renderer path (provider claymation-manual, content type
--     prophet_story_episode) is deliberately out of scope: five completed films carry that shape
--     with no source, and a wider condition would refuse them.
--   * Rows written with the service key by anything outside this repository cannot be guarded
--     here at all beyond the two shapes above.
-- It does NOT catch 2a40dd30, and it cannot: that row is indistinguishable at insert time from
-- five that succeeded. The source requirement for that shape belongs where the row is claimed
-- for publishing, not where it is written.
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
  is_prophet_story := coalesce(new.content ->> 'workflow', '') = 'prophet-story';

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
      hint = 'A prophet-story request with no content.sourceId is refused here instead of being attempted and landing as فاشل three attempts later.';
  end if;

  return new;
end;
$fn$;

comment on function public.video_generation_request_requires_source() is
  'Refuses a prophet-story request (content.workflow = prophet-story) inserted without content.sourceId. Scoped to that shape only: the claymation renderer completes rows without a source by design, so a wider condition would break a working path.';

drop trigger if exists video_generation_request_requires_source on public.video_generation_requests;

create trigger video_generation_request_requires_source
  before insert on public.video_generation_requests
  for each row
  execute function public.video_generation_request_requires_source();

commit;
