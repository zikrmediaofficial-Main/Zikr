-- 1) Pin search_path on functions flagged by the linter (same effective path as today)
ALTER FUNCTION public.video_source_review_block_reason(jsonb) SET search_path = public, extensions;
ALTER FUNCTION public.videos_refuse_unreviewed_promotion() SET search_path = public, extensions;
ALTER FUNCTION public.occasions_touch_updated_at() SET search_path = public, extensions;
ALTER FUNCTION public.content_relations_touch_updated_at() SET search_path = public, extensions;
ALTER FUNCTION public.occasion_reminders_touch_updated_at() SET search_path = public, extensions;
ALTER FUNCTION public.touch_user_plan() SET search_path = public, extensions;
ALTER FUNCTION public.hadith_books_match_published_counts() SET search_path = public, extensions;
ALTER FUNCTION public.duas_have_english_when_published() SET search_path = public, extensions;
ALTER FUNCTION public.quran_khatmah_span_id(integer, integer, integer) SET search_path = public, extensions;
ALTER FUNCTION public.studio_type_settings_touch() SET search_path = public, extensions;
ALTER FUNCTION public.studio_programme_days_touch() SET search_path = public, extensions;

-- 2) Covering indexes for foreign keys
CREATE INDEX IF NOT EXISTS idx_automation_dead_letters_run_id ON public.automation_dead_letters (run_id);
CREATE INDEX IF NOT EXISTS idx_video_clip_library_source_request_id ON public.video_clip_library (source_request_id);
CREATE INDEX IF NOT EXISTS idx_video_publish_slots_created_by ON public.video_publish_slots (created_by);
CREATE INDEX IF NOT EXISTS idx_video_publish_slot_versions_actor_user_id ON public.video_publish_slot_versions (actor_user_id);
CREATE INDEX IF NOT EXISTS idx_quran_khatmah_units_surah_id ON public.quran_khatmah_units (surah_id);
CREATE INDEX IF NOT EXISTS idx_quran_khatmah_units_request_id ON public.quran_khatmah_units (request_id);
CREATE INDEX IF NOT EXISTS idx_quran_khatmah_units_video_id ON public.quran_khatmah_units (video_id);
CREATE INDEX IF NOT EXISTS idx_studio_series_type_slug ON public.studio_series (type_slug);
CREATE INDEX IF NOT EXISTS idx_studio_ideas_type_slug ON public.studio_ideas (type_slug);
CREATE INDEX IF NOT EXISTS idx_studio_ideas_promoted_series_id ON public.studio_ideas (promoted_series_id);
CREATE INDEX IF NOT EXISTS idx_studio_scenarios_type_slug ON public.studio_scenarios (type_slug);
CREATE INDEX IF NOT EXISTS idx_studio_episodes_scenario_id ON public.studio_episodes (scenario_id);
CREATE INDEX IF NOT EXISTS idx_studio_episodes_request_id ON public.studio_episodes (request_id);
CREATE INDEX IF NOT EXISTS idx_studio_episodes_video_id ON public.studio_episodes (video_id);
CREATE INDEX IF NOT EXISTS idx_studio_publish_slots_type_slug ON public.studio_publish_slots (type_slug);
CREATE INDEX IF NOT EXISTS idx_studio_stats_video_id ON public.studio_stats (video_id);
CREATE INDEX IF NOT EXISTS idx_occasions_announced_by ON public.occasions (announced_by);

-- 3) Same ownership rule, evaluated once per query instead of once per row
ALTER POLICY "user_plans own rows" ON public.user_plans
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);
ALTER POLICY "plan_days own rows" ON public.plan_days
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);