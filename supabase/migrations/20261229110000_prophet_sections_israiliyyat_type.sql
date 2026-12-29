-- Keep Isra'iliyyat reports distinct from weak reports and contested claims.
-- The source corpus explicitly grades these reports as Isra'iliyyat, so preserve that
-- category in both storage and the public prophet-section labels.
begin;

alter table public.prophet_sections
  drop constraint if exists prophet_sections_section_type_check;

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
    'israiliyyat'
  ));

comment on constraint prophet_sections_section_type_check on public.prophet_sections is
  'Ten prophet station types, including Isra''iliyyat as a distinct source-classification label.';

commit;
