-- The drift test. One fixture list, two definitions: statesItsRecitation in TypeScript (which wrote
-- the ts_states column) and public.video_request_states_its_recitation in PostgreSQL.
--
-- It fails when they disagree in either direction. A restatement that drifts is worse than no
-- restatement: the row would be born legal and die at publish, or born illegal while the publish
-- path would have approved it.

\set ON_ERROR_STOP on

-- The shapes this fixture set has to cover, so a list that quietly lost its interesting cases fails
-- rather than passing on eleven easy rows.
do $$
declare
  missing text;
begin
  select string_agg(wanted, ', ') into missing
  from (values ('bare-true'), ('numeric-source'), ('string-false'), ('zero-for-false'), ('no-recitation')) as wanted(wanted)
  where wanted not in (select id from recitation_guard_fixtures);
  if missing is not null then
    raise exception 'the fixture set is missing the cases this test exists for: %', missing;
  end if;
end $$;

-- 1. Every fixture row answers the same in both languages.
do $$
declare
  disagreements text;
begin
  select string_agg(
           format('%s (content %s): TypeScript says %s, SQL says %s',
                  id, content, ts_states, public.video_request_states_its_recitation(content)),
           E'\n')
    into disagreements
  from recitation_guard_fixtures
  where public.video_request_states_its_recitation(content) is distinct from ts_states;

  if disagreements is not null then
    raise exception E'the two definitions of "states its recitation" disagree:\n%', disagreements;
  end if;
end $$;

-- 2. The specific refusal this whole change is about, named rather than only counted: a bare
--    hasRecitation = true must not be a declaration in either language.
do $$
begin
  if public.video_request_states_its_recitation('{"hasRecitation": true}'::jsonb) then
    raise exception 'a bare hasRecitation = true was accepted: that is the row that says it has recitation and does not say whose';
  end if;
  if not public.video_request_states_its_recitation('{"hasRecitation": false}'::jsonb) then
    raise exception 'hasRecitation = false was refused: there is no recitation to clear, so it is a complete answer';
  end if;
end $$;

-- 3. The function is immutable and callable in a trigger context: a stable/volatile body would make
--    a before-insert guard depend on the statement that follows it.
do $$
begin
  if (select provolatile from pg_proc where proname = 'video_request_states_its_recitation') <> 'i' then
    raise exception 'video_request_states_its_recitation must be immutable';
  end if;
end $$;

select count(*) as fixtures_compared from recitation_guard_fixtures;
