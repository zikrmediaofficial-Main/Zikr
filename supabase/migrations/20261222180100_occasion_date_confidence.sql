-- Date confidence, announcements, and the two Coptic dates that move.
--
-- The occasions page resolved every Hijri row through Umm al-Qura and printed the result as fact.
-- For Ramadan 1448 that is 8 February, while Dar al-Ifta announces on the evening of 7 February and
-- may say 9. A page that states a date nobody has announced yet is making a claim about the world
-- that the world has not made, and a countdown to it is a stronger claim still.
--
-- Additive: six columns, one new recurrence kind for the Coptic Easter pair, and constraints.

alter table public.occasions
  add column if not exists date_confidence text not null default 'calculated',
  add column if not exists announced_date date,
  add column if not exists announced_hijri_year smallint,
  add column if not exists announced_source_ar text,
  add column if not exists announced_by uuid references public.profiles (id) on delete set null,
  add column if not exists announced_at timestamptz,
  add column if not exists coptic_offset smallint;

comment on column public.occasions.date_confidence is
  'fixed = a date the calendar decides; calculated = a Hijri or astronomical calculation that can move by a day; announced = a body has announced it and announced_date holds it.';
comment on column public.occasions.announced_source_ar is
  'Which body announced the date and on what date, in words. An announcement without a source is a rumour with a timestamp.';

alter table public.occasions drop constraint if exists occasions_date_confidence_check;
alter table public.occasions add constraint occasions_date_confidence_check
  check (date_confidence in ('fixed', 'calculated', 'announced'));

-- An announcement with no date, no Hijri year, no source and no recorder is a claim with
-- nothing behind it, and the constraint refuses to store one.
alter table public.occasions drop constraint if exists occasions_announced_shape_check;
alter table public.occasions add constraint occasions_announced_shape_check
  check (
    date_confidence <> 'announced'
    or (
      announced_date is not null
      and announced_hijri_year is not null
      and announced_source_ar is not null
      and announced_by is not null
      and announced_at is not null
    )
  );

alter table public.occasions drop constraint if exists occasions_recurrence_check;
alter table public.occasions add constraint occasions_recurrence_check
  check (recurrence in ('hijri_annual', 'gregorian_annual', 'weekly', 'monthly_hijri_range', 'one_off', 'coptic_easter'));

alter table public.occasions drop constraint if exists occasions_recurrence_fields_check;
alter table public.occasions add constraint occasions_recurrence_fields_check
  check (
    case recurrence
      when 'hijri_annual' then hijri_month between 1 and 12
      when 'gregorian_annual' then gregorian_month between 1 and 12 and gregorian_day between 1 and 31
      when 'weekly' then weekday between 0 and 6
      when 'monthly_hijri_range' then hijri_day_start between 1 and 30 and hijri_day_end between hijri_day_start and 30
      when 'one_off' then gregorian_date is not null
      when 'coptic_easter' then coalesce(coptic_offset, 0) between 0 and 7
      else false
    end
  );

-- Coptic Easter and Sham el-Nessim were stored as one-off rows, so they disappeared from the page
-- once their 2027 date had passed. Coptic Easter is computable and Sham el-Nessim is the day after,
-- so both become recurring rules instead of dates somebody has to remember to renew.
update public.occasions
  set recurrence = 'coptic_easter', coptic_offset = 0, gregorian_date = null
  where slug = 'coptic-easter';
update public.occasions
  set recurrence = 'coptic_easter', coptic_offset = 1, gregorian_date = null
  where slug = 'sham-el-nessim';

-- A row the calendar decides says so; a row computed from the Hijri calendar keeps 'calculated'.
update public.occasions
  set date_confidence = 'fixed'
  where recurrence in ('gregorian_annual', 'weekly', 'one_off');

commit;

-- Rollback (run only after the resolver stops reading these columns):
-- alter table public.occasions drop constraint if exists occasions_recurrence_fields_check;
-- alter table public.occasions drop constraint if exists occasions_recurrence_check;
-- alter table public.occasions drop constraint if exists occasions_announced_shape_check;
-- alter table public.occasions drop constraint if exists occasions_date_confidence_check;
-- update public.occasions set recurrence = 'one_off', coptic_offset = null,
--   gregorian_date = case slug when 'coptic-easter' then date '2027-05-02' when 'sham-el-nessim' then date '2027-05-03' end
--   where recurrence = 'coptic_easter';
-- alter table public.occasions
--   drop column if exists coptic_offset, drop column if exists announced_at,
--   drop column if exists announced_by, drop column if exists announced_source_ar,
--   drop column if exists announced_hijri_year, drop column if exists announced_date,
--   drop column if exists date_confidence;
