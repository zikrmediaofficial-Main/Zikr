-- The database's copy of the one definition of "this row states its recitation".
--
-- The rights work is fail-closed at publish and at build and open at creation: checkFilmRecitation
-- runs in social-publishing and template-video-automation, and nothing refuses a row at the moment
-- it is written. That is how 7d877d47 was created with every recitation field null and only caught
-- later.
--
-- The decision belongs to one place: statesItsRecitation in
-- src/features/videos/services/recitation-approval.ts, exported on 22 December so the publish path
-- and any creation-time guard read the same function rather than two opinions. A plpgsql trigger
-- cannot call TypeScript, so this function restates it, and the restatement is pinned by
-- scripts/tests/recitation-guard-drift.integration.sh: the same fixture rows are evaluated by the
-- TypeScript function and by this one, and the test fails when the two disagree in either direction.
--
-- The rule, and the part that is easy to get wrong: the three keys are NOT equal alternatives.
--   * a named source (recitationSourceId) is an answer;
--   * chapters (recitationChapters) are an answer;
--   * hasRecitation = false is a complete answer - there is no recitation to clear;
--   * hasRecitation = true alone is a REFUSAL: the row says it has recitation and does not say whose.
-- A three-way OR over the keys would accept that last shape, which is the row this exists for.
--
-- Types are checked, not coerced: a numeric recitationSourceId is not a name (a JSON number
-- stringifies happily and would pass a text comparison), and hasRecitation must be JSON false rather
-- than 0 or "false", because those are different statements.
--
-- The trigger that consumes this is deliberately not in this migration. Which rows must state a
-- recitation - and therefore whether the series publishing every Monday and Thursday is refused -
-- is a scope decision on the same footing as the exemption list in
-- 20261218130000_video_request_requires_source.sql, and it is being settled before it is written.

begin;

create or replace function public.video_request_states_its_recitation(content jsonb)
returns boolean
language sql
immutable
set search_path to 'pg_catalog', 'public'
as $fn$
  select case
    when content is null or jsonb_typeof(content) <> 'object' then false
    when jsonb_typeof(content -> 'recitationSourceId') = 'string'
      and btrim(content ->> 'recitationSourceId') <> '' then true
    when jsonb_typeof(content -> 'recitationChapters') = 'array'
      and jsonb_array_length(content -> 'recitationChapters') > 0 then true
    when jsonb_typeof(content -> 'hasRecitation') = 'boolean'
      and (content -> 'hasRecitation') = 'false'::jsonb then true
    else false
  end;
$fn$;

comment on function public.video_request_states_its_recitation(jsonb) is
  'Whether a generation request states its recitation: a named source, declared chapters, or an explicit hasRecitation = false. A bare hasRecitation = true is not a declaration - it says the row has recitation and does not say whose. Mirrors statesItsRecitation in src/features/videos/services/recitation-approval.ts; the two are held together by scripts/tests/recitation-guard-drift.integration.sh.';

commit;
