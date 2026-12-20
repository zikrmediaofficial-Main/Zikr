-- Indexes carried over from Postgres, so the D1 path reads the same rows with the same plans.
-- Partial unique indexes are the duplicate guard; do not drop them to make an insert pass.
CREATE INDEX IF NOT EXISTS admin_settings_updated_by_idx ON admin_settings (updated_by);
CREATE INDEX IF NOT EXISTS content_publish_queue_created_by_idx ON content_publish_queue (created_by);
CREATE UNIQUE INDEX IF NOT EXISTS content_publish_queue_one_active_item ON content_publish_queue (content_table, content_id) WHERE (status IN ('queued', 'processing'));
CREATE UNIQUE INDEX IF NOT EXISTS content_publish_queue_one_queued_item ON content_publish_queue (content_table, content_id) WHERE (status = 'queued');
CREATE INDEX IF NOT EXISTS content_publish_queue_schedule_idx ON content_publish_queue (status, scheduled_at);
CREATE INDEX IF NOT EXISTS social_platform_profiles_synced_idx ON social_platform_profiles (synced_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_social_publish_queue_automation_key ON social_publish_queue (automation_key) WHERE (automation_key IS NOT NULL);
CREATE INDEX IF NOT EXISTS idx_social_publish_queue_content ON social_publish_queue (content_type, content_id);
CREATE INDEX IF NOT EXISTS idx_social_publish_queue_created_at ON social_publish_queue (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_social_publish_queue_status_scheduled ON social_publish_queue (status, scheduled_at, created_at);
CREATE INDEX IF NOT EXISTS idx_video_automation_runs_started_at ON video_automation_runs (started_at DESC);
CREATE INDEX IF NOT EXISTS video_branch_skips_recent_idx ON video_branch_skips (created_at DESC);
CREATE INDEX IF NOT EXISTS video_branch_skips_slot_idx ON video_branch_skips (publish_slot_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS video_clip_library_cloudinary_public_id_uidx ON video_clip_library (cloudinary_public_id);
CREATE UNIQUE INDEX IF NOT EXISTS video_clip_library_content_hash_uidx ON video_clip_library (content_hash) WHERE (content_hash IS NOT NULL);
CREATE INDEX IF NOT EXISTS video_clip_library_pick_idx ON video_clip_library (status, audience, category, times_used, created_at);
CREATE INDEX IF NOT EXISTS video_clip_library_scene_pick_idx ON video_clip_library (status, origin, topic, mood, times_used) WHERE (status = 'approved');
CREATE INDEX IF NOT EXISTS video_clip_library_scene_theme_idx ON video_clip_library (status, origin, visual_theme, times_used) WHERE ((status = 'approved') AND (origin = 'generated'));
CREATE INDEX IF NOT EXISTS idx_video_generation_requests_next_retry_at ON video_generation_requests (next_retry_at) WHERE (next_retry_at IS NOT NULL);
CREATE INDEX IF NOT EXISTS idx_video_generation_requests_provider ON video_generation_requests (provider);
CREATE INDEX IF NOT EXISTS idx_video_generation_requests_scene ON video_generation_requests (scene);
CREATE INDEX IF NOT EXISTS idx_video_generation_requests_social_enqueue ON video_generation_requests (social_queue_enqueue_status) WHERE (social_queue_enqueue_status IS NOT NULL);
CREATE INDEX IF NOT EXISTS idx_video_generation_requests_stale_processing ON video_generation_requests (updated_at) WHERE ((status = 'processing') AND (video_url IS NULL));
CREATE INDEX IF NOT EXISTS idx_video_generation_requests_status_created_at ON video_generation_requests (status, created_at);
CREATE INDEX IF NOT EXISTS idx_video_generation_requests_status_updated_at ON video_generation_requests (status, updated_at);
CREATE INDEX IF NOT EXISTS idx_video_generation_requests_template_scene ON video_generation_requests (template_version, scene);
CREATE INDEX IF NOT EXISTS idx_video_requests_category ON video_generation_requests (category);
CREATE INDEX IF NOT EXISTS idx_video_requests_created_at ON video_generation_requests (created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS video_generation_requests_automation_key_unique ON video_generation_requests (automation_key) WHERE (automation_key IS NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS video_generation_requests_content_hash_unique ON video_generation_requests (content_hash) WHERE (content_hash IS NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS video_generation_requests_heygen_video_id_key ON video_generation_requests (heygen_video_id) WHERE (heygen_video_id IS NOT NULL);
CREATE INDEX IF NOT EXISTS video_generation_requests_slot_idx ON video_generation_requests (publish_slot_id, created_at DESC) WHERE (publish_slot_id IS NOT NULL);
CREATE INDEX IF NOT EXISTS video_publish_slot_dispatches_recent_idx ON video_publish_slot_dispatches (slot_date DESC, dispatched_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS video_publish_slot_dispatches_slot_id_slot_date_key ON video_publish_slot_dispatches (slot_id, slot_date);
CREATE INDEX IF NOT EXISTS video_publish_slot_versions_slot_idx ON video_publish_slot_versions (slot_id, created_at DESC);
CREATE INDEX IF NOT EXISTS video_publish_slots_order_idx ON video_publish_slots (minute_of_day);
CREATE INDEX IF NOT EXISTS video_template_versions_activated_by_idx ON video_template_versions (activated_by);
CREATE INDEX IF NOT EXISTS video_template_versions_created_by_idx ON video_template_versions (created_by);
CREATE UNIQUE INDEX IF NOT EXISTS video_template_versions_one_active_per_template ON video_template_versions (template_id) WHERE (status = 'active');
CREATE INDEX IF NOT EXISTS video_template_versions_reviewed_by_idx ON video_template_versions (reviewed_by);
CREATE UNIQUE INDEX IF NOT EXISTS video_template_versions_template_id_version_key ON video_template_versions (template_id, version);
CREATE INDEX IF NOT EXISTS video_template_versions_template_version_idx ON video_template_versions (template_id, version DESC);
CREATE UNIQUE INDEX IF NOT EXISTS video_templates_slug_key ON video_templates (slug);
CREATE INDEX IF NOT EXISTS videos_category_id_idx ON videos (category_id);
CREATE UNIQUE INDEX IF NOT EXISTS videos_slug_key ON videos (slug);
CREATE INDEX IF NOT EXISTS videos_youtube_id_idx ON videos (youtube_id);
CREATE INDEX IF NOT EXISTS youtube_oauth_credentials_connected_by_idx ON youtube_oauth_credentials (connected_by);

-- PR #1425's index, present before the PR merges so the D1 writer never lacks the column.
CREATE INDEX IF NOT EXISTS video_generation_requests_film_hash_idx ON video_generation_requests (film_hash) WHERE film_hash IS NOT NULL;

-- The source-text mirrors are read by (surah, ayah) and by publication state.
CREATE UNIQUE INDEX IF NOT EXISTS quran_ayahs_surah_ayah_idx ON quran_ayahs (surah_id, ayah_number);
CREATE INDEX IF NOT EXISTS hadiths_published_grade_idx ON hadiths (published, grade_ar, created_at);
CREATE INDEX IF NOT EXISTS duas_published_idx ON duas (published, created_at);
