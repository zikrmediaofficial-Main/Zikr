/**
 * Matches the `video_generation_requests` table (snake_case, as returned by
 * the Supabase REST API — no field renaming happens between DB and app).
 */
export interface VideoGenerationRequest {
  id: string;
  title: string;
  description: string | null;
  category: string;
  content: unknown;
  duration?: number | null;
  thumbnail_url?: string | null;
  /** Original database pointer; unlike thumbnail_url this is never synthesized for display. */
  stored_thumbnail_url?: string | null;
  status: 'pending' | 'processing' | 'completed' | 'failed' | 'retry_wait' | 'cancelled' | 'needs_source';
  generation_attempts?: number | null;
  provider_job_id?: string | null;
  stale_processing?: boolean;
  youtube_id?: string | null;
  facebook_id?: string | null;
  video_url?: string | null;
  source_hash?: string | null;
  content_hash?: string | null;
  template_version?: string | null;
  heygen_video_id?: string | null;
  heygen_status?: string | null;
  heygen_submitted_at?: string | null;
  heygen_last_polled_at?: string | null;
  error_message?: string | null;
  error_details?: string | null;
  created_at: string;
  updated_at: string;
}
