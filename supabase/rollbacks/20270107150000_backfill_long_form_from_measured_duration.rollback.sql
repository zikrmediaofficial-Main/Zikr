-- Undo 20270107150000_backfill_long_form_from_measured_duration.
--
-- The migration wrote the previous value into content.longFormBackfill.previous, so this restores what
-- was there rather than deriving it again: a row that said true and agreed with the derivation gets its
-- true back with no marker left behind, and a row that had no key gets the key removed. Rows the
-- migration did not touch carry no marker and are not looked at.

begin;

do $$
declare
  v_restored uuid[] := '{}';
  v_row record;
begin
  for v_row in
    select id, content
      from public.video_generation_requests
     where content is not null
       and content ? 'longFormBackfill'
     order by id
  loop
    if v_row.content->'longFormBackfill'->'previous' is null
       or jsonb_typeof(v_row.content->'longFormBackfill'->'previous') = 'null' then
      update public.video_generation_requests
         set content = (v_row.content - 'longForm') - 'longFormBackfill'
       where id = v_row.id;
    else
      update public.video_generation_requests
         set content = jsonb_set(
               v_row.content - 'longFormBackfill',
               '{longForm}',
               v_row.content->'longFormBackfill'->'previous',
               true
             )
       where id = v_row.id;
    end if;
    v_restored := v_restored || v_row.id;
  end loop;

  raise notice 'longForm backfill rolled back on % row(s): %',
    coalesce(array_length(v_restored, 1), 0), array_to_string(v_restored, ', ');
end $$;

commit;
