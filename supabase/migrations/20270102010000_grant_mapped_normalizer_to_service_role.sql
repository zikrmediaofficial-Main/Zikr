-- The dual-fold article-tags trigger (20261216120001) and the translation pipeline
-- (scripts/translate-published-articles-en.ts, run by the "Translate classified
-- unpublished generated articles" workflow) both call
-- private.normalize_arabic_search_text_mapped through PostgREST as service_role.
-- The function was created without any GRANT, and CREATE FUNCTION does not grant
-- EXECUTE to service_role by default in this project, so every such call fails
-- with 42501 "permission denied for function normalize_arabic_search_text_mapped"
-- (observed 2027-01-02: 0/4 articles translated, batch failed).
--
-- Fix follows the project's established lock-down pattern: revoke from PUBLIC
-- (and the API roles) and grant EXECUTE to service_role only. The function is a
-- pure text normalizer (immutable, search_path pinned to pg_catalog); exposing
-- it to anon/authenticated is unnecessary and would widen the API surface.
-- USAGE on the private schema for service_role already exists
-- (20260814123000_0036), so only the function-level grant is missing.

revoke all on function private.normalize_arabic_search_text_mapped(text) from public, anon, authenticated;
grant execute on function private.normalize_arabic_search_text_mapped(text) to service_role;

-- proof: public.hadith_books >= 1

-- Sanity check inside the migration: fail the transaction if the grant did not
-- take effect for the service role's perspective (has_function_privilege is
-- evaluated for the named role regardless of the current session role).
do $$
begin
  if not has_function_privilege('service_role', 'private.normalize_arabic_search_text_mapped(text)', 'EXECUTE') then
    raise exception 'service_role still lacks EXECUTE on private.normalize_arabic_search_text_mapped(text)';
  end if;
  if has_function_privilege('anon', 'private.normalize_arabic_search_text_mapped(text)', 'EXECUTE') then
    raise exception 'anon must not have EXECUTE on private.normalize_arabic_search_text_mapped(text)';
  end if;
end $$;
