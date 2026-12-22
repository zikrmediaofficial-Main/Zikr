-- One film, two cards.
--
-- /videos has carried «سورة الكافرون — الآيات ١-6» and «سورة الكافرون — الآيات ١-٦» as two
-- separate cards since 17 December. They are the same film: the Cloudinary master behind the
-- Latin-digit row measures 56.100s and the Arabic-digit row plays 0:56, same recitation, same
-- reciter, same description. The Arabic-digit row (036baaef) carries the YouTube id
-- vS1j-uGX4sQ and stays. The Latin-digit row (6a588c95) has no youtube_id, so the site plays
-- its Cloudinary master and the page shows the same film twice, which splits the click and
-- makes the published count wrong.
--
-- Archive, do not delete. published = false takes the card off /videos (the listing and the like
-- route both filter on published), and leaves the row for the audit and for any rollback. The
-- generation request is marked as a duplicate so nothing re-publishes it; the previous status is
-- written into error_details so the rollback restores it exactly rather than guessing.
--
-- Select by id only. The two titles differ by a single character (6 against ٦) and a title match
-- would hit the wrong row on a future seed.
--
-- Verified before writing, on 2026-12-20: catalog row 6a588c95 master 56.100s (ffprobe on the
-- Cloudinary file), surviving row 036baaef plays https://www.youtube.com/embed/vS1j-uGX4sQ.
--
-- migration: requires-row
--
-- This file asserts on data: the DO block below refuses the whole migration unless the row it
-- names exists, carries the expected slug, and its survivor carries the expected youtube_id.
-- A replay against an empty database therefore cannot pass it, and should not: the refusal is
-- the point. scripts/validate-migrations.mjs reads this marker, skips the replay, and still
-- checks the version, the filename and the rollback.
--
-- Rollback: supabase/rollbacks/20270107120000_retire_duplicate_kafirun_catalog_row.rollback.sql

begin;

do $$
declare
  v_row public.videos%rowtype;
begin
  -- public.videos.id is its own uuid, not the generation request id: the request is carried in
  -- metadata.videoGenerationRequestId (and mirrored in the slug). Key on it, and the lookup still
  -- resolves at most one row.
  select * into v_row from public.videos
   where metadata->>'videoGenerationRequestId' = '6a588c95-8e18-49bf-9c8a-e6dfe7963f47';

  if not found then
    raise exception 'retire-duplicate: catalog row 6a588c95-8e18-49bf-9c8a-e6dfe7963f47 not found';
  end if;

  if v_row.slug <> 'zikr-6a588c95-8e18-49bf-9c8a-e6dfe7963f47' then
    raise exception 'retire-duplicate: row 6a588c95 has slug %, expected zikr-6a588c95-...', v_row.slug;
  end if;

  if not exists (
    select 1 from public.videos
     where metadata->>'videoGenerationRequestId' = '036baaef-960d-4437-8b7d-ef418f4e91cc'
       and youtube_id = 'vS1j-uGX4sQ'
  ) then
    raise exception 'retire-duplicate: surviving row 036baaef does not carry vS1j-uGX4sQ, refusing to archive the other row';
  end if;
end $$;

update public.videos
   set published = false,
       updated_at = now()
 where metadata->>'videoGenerationRequestId' = '6a588c95-8e18-49bf-9c8a-e6dfe7963f47'
   and published is distinct from false;

update public.video_generation_requests
   set status = 'cancelled',
       error_message = 'duplicate generated content; retired 2027-01-07 as a duplicate of request 036baaef-960d-4437-8b7d-ef418f4e91cc',
       error_details = 'retired_duplicate; previous_status=' || status,
       updated_at = now()
 where id = '6a588c95-8e18-49bf-9c8a-e6dfe7963f47'::uuid
   and status <> 'cancelled';

commit;
