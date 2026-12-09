begin;

-- An occasion could express a recurring Hijri month/day or a single Gregorian date. The
-- Egyptian national holidays repeat every Gregorian year, Fridays repeat weekly, and the
-- white days repeat in every Hijri month, so recurrence becomes explicit instead of implied
-- by which column happened to be filled.
alter table public.occasions
  add column if not exists recurrence text not null default 'hijri_annual',
  add column if not exists gregorian_month smallint,
  add column if not exists gregorian_day smallint,
  add column if not exists weekday smallint,
  add column if not exists hijri_day_start smallint,
  add column if not exists hijri_day_end smallint;

-- Backfill: a row that already carried a fixed Gregorian date was a one-off. Every other
-- existing row was an annual Hijri month/day, which is what the default says.
update public.occasions
set recurrence = 'one_off'
where gregorian_date is not null
  and recurrence = 'hijri_annual';

alter table public.occasions drop constraint if exists occasions_recurrence_check;
alter table public.occasions
  add constraint occasions_recurrence_check
  check (recurrence in ('hijri_annual', 'gregorian_annual', 'weekly', 'monthly_hijri_range', 'one_off'));

alter table public.occasions drop constraint if exists occasions_gregorian_month_check;
alter table public.occasions
  add constraint occasions_gregorian_month_check
  check (gregorian_month is null or gregorian_month between 1 and 12);

alter table public.occasions drop constraint if exists occasions_gregorian_day_check;
alter table public.occasions
  add constraint occasions_gregorian_day_check
  check (gregorian_day is null or gregorian_day between 1 and 31);

alter table public.occasions drop constraint if exists occasions_weekday_check;
alter table public.occasions
  add constraint occasions_weekday_check
  check (weekday is null or weekday between 0 and 6);

-- Each recurrence kind must carry exactly the fields it needs, so a row can never resolve
-- through a column that does not belong to its own kind.
alter table public.occasions drop constraint if exists occasions_recurrence_fields_check;
alter table public.occasions
  add constraint occasions_recurrence_fields_check
  check (
    case recurrence
      when 'hijri_annual' then hijri_month between 1 and 12
      when 'gregorian_annual' then gregorian_month between 1 and 12 and gregorian_day between 1 and 31
      when 'weekly' then weekday between 0 and 6
      when 'monthly_hijri_range' then hijri_day_start between 1 and 30 and hijri_day_end between hijri_day_start and 30
      when 'one_off' then gregorian_date is not null
      else false
    end
  );

commit;

-- Rollback (run only after the resolver no longer reads these columns):
-- alter table public.occasions drop constraint if exists occasions_recurrence_fields_check;
-- alter table public.occasions drop constraint if exists occasions_weekday_check;
-- alter table public.occasions drop constraint if exists occasions_gregorian_day_check;
-- alter table public.occasions drop constraint if exists occasions_gregorian_month_check;
-- alter table public.occasions drop constraint if exists occasions_recurrence_check;
-- alter table public.occasions
--   drop column if exists recurrence,
--   drop column if exists gregorian_month,
--   drop column if exists gregorian_day,
--   drop column if exists weekday,
--   drop column if exists hijri_day_start,
--   drop column if exists hijri_day_end;
