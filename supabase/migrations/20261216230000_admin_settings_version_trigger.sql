-- The settings history is written by the database, not by whoever remembers to call the
-- versioning path.
--
-- On 2026-12-13 at 11:57:27Z admin_settings.video_automation_auto_publish was set to false and
-- admin_setting_versions recorded nothing. At 23:59:42Z it was set back to true, on purpose and
-- with the statement written down first, and again nothing was recorded. Both writes came from
-- outside the versioned path, so the table that exists to say who changed a setting and what it
-- was before said nothing at all about either.
--
-- A record that depends on the writer choosing to record is a convention. This trigger makes it
-- a property of the table: every value change is recorded by the database itself.
--
-- It cannot take the settings table down. The whole body is inside an exception handler that
-- returns NEW, so if the audit insert fails - and it can, because admin_setting_versions has a
-- per-key value check that rejects keys it does not know - the settings write still succeeds. A
-- missing audit row is a gap; a blocked settings write is the admin panel unable to save, and
-- that is the worse failure at any hour.
--
-- old_value is new because the table had no place to put the previous value: `value` is the new
-- one and the check constraints are written against it. Nullable, so existing rows are valid.

begin;

alter table public.admin_setting_versions
  add column if not exists old_value jsonb null;

create or replace function public.record_admin_setting_version()
returns trigger
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $fn$
begin
  begin
    insert into public.admin_setting_versions (
      setting_key, value, old_value, operation, actor_user_id, created_at
    ) values (
      new.key, new.value, old.value, 'update', auth.uid(), now()
    );
  exception when others then
    -- A failed audit insert must never fail the write it was auditing.
    raise warning 'admin_setting_versions insert failed for key %: %', new.key, sqlerrm;
  end;
  return new;
end;
$fn$;

drop trigger if exists admin_settings_version_record on public.admin_settings;

create trigger admin_settings_version_record
  after update on public.admin_settings
  for each row
  when (old.value is distinct from new.value)
  execute function public.record_admin_setting_version();

commit;
