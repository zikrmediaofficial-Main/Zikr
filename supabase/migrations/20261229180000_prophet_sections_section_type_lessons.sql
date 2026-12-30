-- prophet_sections.section_type: allow «lessons» for the two stations whose own titles call them
-- الدروس and whose type said legacy.
--
-- The 2026-12-30 pass over the pre-rule lessons stations went by this column. Two prophet stations
-- are titled «الدروس…» and typed legacy (ishaq 11 «الدروس: بشارة في حال اليأس», harun 10
-- «الدروس»), so the pass never looked at them, and the guard keyed to the type field passed them
-- too. The defect was found by an invariant that asks nothing about a station's name: a station
-- carrying a quoted span must carry a reference in its own body. ishaq 11 failed it — a Quran
-- verse in marks with nothing behind it — and was versed as ﴿أَتَعْجَبِينَ مِنْ أَمْرِ اللَّهِ﴾
-- [هود: ٧٣].
--
-- Fixing the type is the repair, not adding the two stations to a list: once the column says what
-- the reader sees, the lessons rule reaches them by the ordinary route. The label already exists
-- (src/features/prophets/section-type-labels.json: lessons → «الدروس» / "Lessons"), so no page
-- change is needed.
--
-- Adding a value to a CHECK is additive and cannot invalidate a row that already passes. This file
-- sorts after 20261215990000 (the widen) and before 20261229190002 (the prophets load), because
-- the load inserts the retyped rows.

begin;

do $$
declare
  con_name text;
begin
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
    'israiliyyat',
    'events',
    'lessons'
  ));

commit;
