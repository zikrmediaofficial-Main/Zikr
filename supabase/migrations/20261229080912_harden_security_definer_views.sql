-- migration: transactional
-- Preserve caller privileges and row-level security for every public view.
-- The underlying tables already have RLS enabled; the views must not bypass it.

alter view public.quran_film_windows set (security_invoker = true);
alter view public.quran_khatmah_progress set (security_invoker = true);
alter view public.quran_khatmah_unit_state set (security_invoker = true);
alter view public.studio_character_readiness set (security_invoker = true);
alter view public.studio_episode_readiness set (security_invoker = true);
alter view public.studio_type_counts set (security_invoker = true);
alter view public.studio_type_panel set (security_invoker = true);
