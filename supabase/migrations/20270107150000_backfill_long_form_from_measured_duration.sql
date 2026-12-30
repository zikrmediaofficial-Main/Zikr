-- The length class a placed film never stated.
--
-- content.longForm is what renderLengthClass reads to decide which duration envelope a film is
-- measured against. Four films of 30 December show it is not trustworthy: none of them has
-- content.render - all four were placed, not worker-rendered - yet 27ba928e and ae48bdf2 both carry
-- longForm true, which the placement path cannot write, and 5cb00d1f and 7d877d47 carry no key at all
-- with the same template version and the same placement route.
--
-- The trace of how that happened is a timestamp and nothing else. ae48bdf2 and 7d877d47 share
-- updated_at to the microsecond (2026-12-21T11:57:06.511006) and 27ba928e was touched at 18:02 the
-- same day: a backfill ran on 21 December and set the flag on some rows in the batch and not others,
-- with no record on the row of what it decided or why. That is the second time tonight a bulk write
-- was visible only through a shared updated_at - the 105-row statement of 23 December left the same
-- signature. A row cannot be asked what changed it, so this migration says what it changed, on the row
-- and in the log.
--
-- The rule is declaredLengthClass's own, applied to a measured number instead of an estimate:
--   long when durationSeconds exceeds the film's short envelope - 135 seconds for quran, 30 otherwise.
-- It is applied to every row in scope, whether the key is present or absent, because the value a
-- backfill wrote is exactly the value not to trust. A repair that skipped the rows it disagreed with
-- would leave the one row most in need of it.
--
-- What it writes, so the rollback restores the previous value exactly rather than deriving it again:
--   content.longForm         the derived boolean
--   content.longFormBackfill {"previous": <the value that was there, or null>, "at": <timestamp>}
--
-- The previous value is kept because "derivable" is not the same as "was": 27ba928e said true and the
-- derivation agrees, and a rollback that removed the key would change a row this migration did not
-- need to change.
--
-- This file creates no object, so it declares what it writes, as the apply workflow requires. The floor
-- is the four films the file exists for: two of them carry the key before it runs and four must carry it
-- after, and the clause is scoped to their ids so the count cannot be satisfied by other rows.
--
-- proof: public.video_generation_requests >= 4 where id in ('5cb00d1f-6908-4f32-b57b-910dbde91432', '7d877d47-c03f-47f3-9d84-6d6f075c3ef8', '27ba928e-666b-45d9-9c62-a2e11979ccd9', 'ae48bdf2-821e-42f4-afea-b1b9ac0e82d4') and content ? 'longForm'
--
-- Rollback: supabase/rollbacks/20270107150000_backfill_long_form_from_measured_duration.rollback.sql

begin;

do $$
declare
  v_changed uuid[] := '{}';
  v_agreed uuid[] := '{}';
  v_row record;
  v_measured numeric;
  v_envelope numeric;
  v_derived boolean;
  v_previous boolean;
  v_had_key boolean;
begin
  for v_row in
    select id, category, content
      from public.video_generation_requests
     where content is not null
       and content ? 'durationSeconds'
       and (content->>'durationSeconds') ~ '^[0-9]+(\.[0-9]+)?$'
     order by id
  loop
    v_measured := (v_row.content->>'durationSeconds')::numeric;
    v_envelope := case when v_row.category = 'quran' then 135 else 30 end;
    v_derived := v_measured > v_envelope;
    v_had_key := v_row.content ? 'longForm';
    v_previous := case when v_had_key then (v_row.content->>'longForm')::boolean else null end;

    if v_had_key and v_previous = v_derived then
      v_agreed := v_agreed || v_row.id;
      continue;
    end if;

    update public.video_generation_requests
       set content = jsonb_set(
             jsonb_set(v_row.content, '{longForm}', to_jsonb(v_derived), true),
             '{longFormBackfill}',
             jsonb_build_object('previous', to_jsonb(v_previous), 'at', to_jsonb(now())),
             true
           )
     where id = v_row.id;

    v_changed := v_changed || v_row.id;
    raise notice 'longForm derived % on % (measured % over an envelope of %)',
      v_derived, v_row.id, v_measured, v_envelope;
  end loop;

  raise notice 'longForm backfill: % row(s) changed, % left alone because the derivation agreed',
    coalesce(array_length(v_changed, 1), 0), coalesce(array_length(v_agreed, 1), 0);
  if coalesce(array_length(v_changed, 1), 0) > 0 then
    raise notice 'longForm backfill changed: %', array_to_string(v_changed, ', ');
  end if;
end $$;

commit;
