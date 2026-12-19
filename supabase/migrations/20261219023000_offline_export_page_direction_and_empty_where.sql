-- One page of an ordered walk, asked for by the last row instead of by an offset.
--
-- This file replaces the function body from 20261218180000. That body could not execute, and the
-- two defects were on the same block, so fixing one alone would have made the other worse.
--
--   1. `if not (v_desc = any (array[false]))` compares a boolean[] to a boolean. There is no such
--      operator: every call that carries p_after died with 42883, so the export produced its first
--      page of a table and nothing after it.
--   2. Underneath it, the branch it reached appended `(keys) < (values)`. Every dataset in
--      scripts/export-offline-content.mjs orders ascending except two that fit in a single page, so
--      v_desc is all false and the all-false branch is the ascending one. A literal fix to the type
--      alone would have walked backwards from the cursor and paged forever, which is worse than a
--      crash: a crash is visible.
--   3. A table with no filters built an empty v_where, and array_to_string of an empty array is the
--      empty string, not NULL - so `coalesce(array_to_string(v_where, ' and '), 'true')` returned ''
--      and the statement read `where  order by ...`. Every unfiltered dataset failed on its first
--      page with 42601. The predicate is now chosen by array_length, which can tell empty from
--      absent.
--
-- The offline export used to build the keyset predicate itself, as the OR form PostgREST's filter
-- grammar can express: (a > x) or (a = x and b > y) or (a = x and b = y and c > z). Measured on
-- 2026-12-18 on hadiths at offset 5,000, that plan is an Index Scan with NO Index Cond and a
-- Filter that removed 5,001 rows to find a page of 250: 5,528 ms. The row comparison the same walk
-- needs, (a, b, c) > (x, y, z), is an Index Cond and costs 270 ms. PostgREST cannot express a
-- row-value comparison in a filter, so the page has to be asked for inside the database.
--
-- The function also sets its own statement_timeout, transaction-locally: the export is a batch, not
-- a visitor, and should not inherit the API's 8 s ceiling - nor loosen it for anyone else.
create or replace function public.offline_export_page(
  p_table text,
  p_order text[],
  p_filters jsonb default '[]'::jsonb,
  p_after jsonb default null,
  p_limit int default 1000,
  p_descending boolean[] default null
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  -- Every table the offline walk reads. A table outside this list is refused rather than formatted
  -- into SQL, so the dynamic statement can only ever name something the export is allowed to read.
  c_tables text[] := array[
    'quran_surahs', 'quran_ayahs', 'quran_tafsir', 'hadith_books', 'hadiths', 'prophets',
    'prophet_sections', 'battles', 'battle_events', 'conquests', 'conquest_events', 'articles',
    'duas', 'kids_content', 'companions', 'stories', 'article_categories', 'companion_stories',
    'scholars', 'tawasheeh', 'quran_reciters', 'quran_audio', 'kids_games', 'kids_game_levels',
    'dua_categories'
  ];
  v_where text[] := array[]::text[];
  v_item jsonb;
  v_col text;
  v_op text;
  v_type text;
  v_list text[];
  v_keys text;
  v_vals text;
  v_order text;
  v_sql text;
  v_rows jsonb;
  v_desc boolean[];
begin
  if p_limit is null or p_limit < 1 or p_limit > 2000 then
    raise exception 'offline_export_page: limit % is outside 1..2000', p_limit;
  end if;
  if p_table is null or not (p_table = any (c_tables)) then
    raise exception 'offline_export_page: table % is not part of the offline export', p_table;
  end if;
  if p_order is null or coalesce(array_length(p_order, 1), 0) = 0 then
    raise exception 'offline_export_page: an order is required';
  end if;

  v_desc := coalesce(p_descending, array_fill(false, array[coalesce(array_length(p_order, 1), 0)]));
  if array_length(v_desc, 1) <> array_length(p_order, 1) then
    raise exception 'offline_export_page: % directions for % order columns', array_length(v_desc, 1), array_length(p_order, 1);
  end if;

  -- Transaction-local: it ends with the request and changes nothing for anyone else.
  perform set_config('statement_timeout', '60s', true);

  for v_item in select * from jsonb_array_elements(coalesce(p_filters, '[]'::jsonb)) loop
    v_col := v_item->>'column';
    v_op := coalesce(v_item->>'op', 'eq');
    select format_type(a.atttypid, a.atttypmod) into v_type
      from pg_attribute a
     where a.attrelid = p_table::regclass and a.attname = v_col and not a.attisdropped;
    if v_type is null then
      raise exception 'offline_export_page: % has no column %', p_table, v_col;
    end if;
    if v_op = 'eq' then
      v_where := v_where || format('%I = %L::%s', v_col, v_item->>'value', v_type);
    elsif v_op = 'is_null' then
      v_where := v_where || format('%I is null', v_col);
    elsif v_op = 'in' then
      select array_agg(format('%L::%s', value, v_type)) into v_list
        from jsonb_array_elements_text(v_item->'value') as value;
      if v_list is null then
        raise exception 'offline_export_page: an in() filter on % has no values', v_col;
      end if;
      v_where := v_where || format('%I in (%s)', v_col, array_to_string(v_list, ', '));
    else
      raise exception 'offline_export_page: operator % is not supported', v_op;
    end if;
  end loop;

  v_keys := (
    select string_agg(quote_ident(c), ', ' order by ord)
      from unnest(p_order) with ordinality as t(c, ord)
  );
  -- The ORDER BY has to follow the same directions as the comparison, or the page would be a
  -- different slice than the one the comparison asked for.
  v_order := (
    select string_agg(quote_ident(c) || case when d then ' desc' else ' asc' end, ', ' order by ord)
      from unnest(p_order, v_desc) with ordinality as t(c, d, ord)
  );

  if p_after is not null then
    v_vals := (
      select string_agg(
               format('%L::%s', p_after->>c,
                      (select format_type(a.atttypid, a.atttypmod)
                         from pg_attribute a
                        where a.attrelid = p_table::regclass and a.attname = c and not a.attisdropped)),
               ', ' order by ord)
        from unnest(p_order) with ordinality as t(c, ord)
    );
    if v_vals is null or v_vals like '%NULL%' then
      raise exception 'offline_export_page: the last row is missing one of the order columns %', p_order;
    end if;
    -- One direction: a single row comparison the planner turns into one index range, which is the
    -- whole point of this function. A walk ordered partly down and partly up has no such range, so
    -- it is refused rather than silently walked by a filter scan. The only datasets that declare a
    -- mixed order (articles, stories) fit in a single page, so the walk never asks for a second one.
    --
    -- The test is on the elements, not on the array: `v_desc = any (array[false])` asks whether the
    -- array equals the boolean false, which is the type error this file exists to remove. `true =
    -- any (v_desc)` is false only when every direction is ascending, and `false = any (v_desc)` is
    -- false only when every direction is descending, so the two branches are exactly the two walks
    -- that have a row comparison, and everything else still raises.
    if not (true = any (v_desc)) then
      -- every direction ascending: the next page starts after the cursor
      v_where := v_where || format('(%s) > (%s)', v_keys, v_vals);
    elsif not (false = any (v_desc)) then
      -- every direction descending: the next page starts before the cursor
      v_where := v_where || format('(%s) < (%s)', v_keys, v_vals);
    else
      raise exception 'offline_export_page: % is ordered in both directions; a keyset page needs one direction', p_table;
    end if;
  end if;

  v_sql := format(
    'select coalesce(jsonb_agg(to_jsonb(s)), ''[]''::jsonb) from (select * from %I where %s order by %s limit %s) s',
    p_table,
    -- Empty is not absent here: array_to_string of an empty array returns '', which coalesce does
    -- not replace, and the statement then reads `where  order by ...`. A table with no filters is
    -- the common case, not an edge one - surahs, ayahs, tafsir and hadith_books all declare none.
    case
      when coalesce(array_length(v_where, 1), 0) = 0 then 'true'
      else array_to_string(v_where, ' and ')
    end,
    v_order,
    p_limit
  );
  execute v_sql into v_rows;
  return v_rows;
end;
$$;

comment on function public.offline_export_page(text, text[], jsonb, jsonb, int, boolean[]) is
  'One keyset page of the offline content export. The row comparison is the reason it exists: PostgREST cannot express (a, b, c) > (x, y, z), and the OR form it can express is a filter scan that removes every row before the page.';

revoke all on function public.offline_export_page(text, text[], jsonb, jsonb, int, boolean[]) from public;
revoke all on function public.offline_export_page(text, text[], jsonb, jsonb, int, boolean[]) from anon;
revoke all on function public.offline_export_page(text, text[], jsonb, jsonb, int, boolean[]) from authenticated;
grant execute on function public.offline_export_page(text, text[], jsonb, jsonb, int, boolean[]) to service_role;
