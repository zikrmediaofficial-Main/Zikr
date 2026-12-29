-- prophet_sections.section_type: widen the check to the four values the prophets corpus
-- already writes, and fix the constraint's name in one place.
--
-- The table was created in 20260605000010_0010_missing_content_modules.sql with an inline
-- check of five values: biography, miracles, teachings, stories, legacy. The corpus written
-- in 2026121600000x uses four more, deliberately, on 17 stations:
--   death         6  (ibrahim 41, 42; lut 8; shuayb 13; ayyub 11; yusuf 16)
--   weak_reports  6  (ayyub 5, 8; yusuf 5, 7, 11; dhulkifl 4)
--   contested     3  (ayyub 6; yusuf 13; dhulkifl 2)
--   virtues       2  (ibrahim 36; shuayb 3)
-- Without this migration every one of those six files aborts on insert, because a CHECK
-- violation fails the whole statement, and the transaction with it.
--
-- Why widen rather than remap to the five: those stations exist to say how a report was
-- graded or where the scholars differed. Remapping them to «الدروس والعبر» would put a
-- lessons label on a station whose subject is a weak chain — a false statement about the
-- content in the one place a reader goes to check it.
--
-- Adding a value to a CHECK is additive: it cannot invalidate a row that already passes.
-- Verified before writing this: every applied write to this table uses only biography,
-- teachings and legacy (20260814221000_seed_content_library.sql: 25/25/25;
-- 20260815220000_campaign_content_expansion.sql: 75 biography). No existing row carries
-- any of the four values.
--
-- This file must sort BEFORE the corpus files that use the new values, hence 20261215990000.
--
-- The matching page labels are in src/app/(ar)/prophets/[slug]/page.tsx (SECTION_TYPE_LABELS);
-- without them the station renders with no tag at all, which is the failure the corpus SCHEMA
-- warns about.

begin;

do $$
declare
  con_name text;
begin
  -- Drop whatever check on section_type exists, whatever it was auto-named.
  for con_name in
    select c.conname
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public'
      and t.relname = 'prophet_sections'
      and c.contype = 'c'
      and pg_get_constraintdef(c.oid) ilike '%section_type%'
  loop
    execute format('alter table public.prophet_sections drop constraint %I', con_name);
  end loop;
end $$;

alter table public.prophet_sections
  add constraint prophet_sections_section_type_check
  check (section_type in (
    'biography',
    'miracles',
    'teachings',
    'stories',
    'legacy',
    'death',
    'virtues',
    'weak_reports',
    'contested',
    -- Added 2026-12-29: the 20261214 corpus batch carries an israiliyyat station (ilyas) and
    -- events stations (zakariya, dawud). This migration recreates the constraint, so it has to
    -- name them too - otherwise it re-narrows the column after those rows exist and fails
    -- validating them.
    'israiliyyat',
    'events'
  ));

comment on constraint prophet_sections_section_type_check on public.prophet_sections is
  'Eleven station types. The first five came with the table; death, virtues, weak_reports and contested were added for the prophets narrative corpus, which labels a station by what it is about (a death, a set of virtues, a graded report, a point of dispute) rather than forcing it into a lesson. Page labels: src/app/(ar)/prophets/[slug]/page.tsx.';

commit;
