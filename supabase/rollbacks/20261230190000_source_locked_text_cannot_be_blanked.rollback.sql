-- Rollback for supabase/migrations/20261230190000_source_locked_text_cannot_be_blanked.sql
--
-- One thing to undo: the guard. Dropping the trigger first means no window exists in which the
-- function is gone and the trigger still points at it; if the migration never ran, both statements
-- touch nothing.
--
-- Nothing this migration did changed a row, so there is no data to put back. The empty textAr on the
-- two published failures is not this file's to restore - that is a repair from the source, and it is
-- deliberately not hidden inside a rollback.

begin;

drop trigger if exists video_generation_request_source_text_guard on public.video_generation_requests;

drop function if exists public.video_request_source_text_cannot_be_blanked();

commit;
