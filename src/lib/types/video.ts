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
  /**
   * The compiler will not help you add a member here.
   *
   * Nothing in this codebase switches exhaustively on this status: consumers compare
   * against the values they care about and fall through to a default for the rest. So a
   * new member compiles everywhere and every surface that does not know it keeps
   * rendering - which is how `needs_source` would have shown as a raw key on
   * /admin/queues and gone uncounted on /admin/video/requests.
   *
   * When you add a state, find its consumers by hand: the studio panel
   * (saved-videos-panel.tsx), /admin/queues (statusLabel), /admin/video/requests
   * (its own Status union, label map, badge classes, counts and review filter), the
   * API counts in app/api/admin/videos/route.ts, and the status check constraint in
   * supabase/migrations. scripts/tests/video-request-rejection.test.ts asserts each of
   * those by name for `needs_source`; extend it when you add the next one.
   */
  status: 'pending' | 'processing' | 'completed' | 'failed' | 'retry_wait' | 'cancelled' | 'needs_source' | 'needs_replacement';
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
