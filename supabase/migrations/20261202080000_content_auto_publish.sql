-- Automatic publishing for content that comes from vetted sources.
-- The owner asked for publishing with no human step (2026-12-02). The checks stay:
-- every row is validated per type before it can publish, every publish is written
-- to an audit trail, and one kill switch turns the whole path off.

CREATE TABLE IF NOT EXISTS public.content_auto_publish_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  queue_id uuid NOT NULL REFERENCES public.content_agent_queue(id) ON DELETE CASCADE,
  source_id uuid NOT NULL,
  content_type text NOT NULL,
  external_id text NOT NULL,
  action text NOT NULL,
  target_table text NOT NULL,
  target_id uuid,
  checks jsonb NOT NULL DEFAULT '{}'::jsonb,
  published_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT content_auto_publish_audit_action_check CHECK (action = ANY (ARRAY['inserted'::text, 'attested'::text, 'updated'::text])),
  CONSTRAINT content_auto_publish_audit_queue_key UNIQUE (queue_id)
);

ALTER TABLE public.content_auto_publish_audit ENABLE ROW LEVEL SECURITY;

-- The agent writes the trail with the service role; only admins can read it.
CREATE POLICY content_auto_publish_audit_admin_read ON public.content_auto_publish_audit
  FOR SELECT TO authenticated
  USING (private.is_admin_user());

REVOKE ALL ON public.content_auto_publish_audit FROM anon;

CREATE INDEX IF NOT EXISTS content_auto_publish_audit_published_at_idx
  ON public.content_auto_publish_audit (published_at DESC);

COMMENT ON TABLE public.content_auto_publish_audit IS
  'One row per automatically published queue item: what was published, into which table, and which checks passed.';

INSERT INTO public.admin_settings (key, value, description)
VALUES ('content_auto_publish_enabled', 'true'::jsonb, 'Kill switch for automatic publishing of vetted-source content (Quran, tafsir, hadith).')
ON CONFLICT (key) DO NOTHING;
