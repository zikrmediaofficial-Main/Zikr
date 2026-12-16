-- What the burned-in text screen said about each clip, recorded once instead of re-litigated per render.
--
-- On 2026-12-16 the negative text screen rejected three renders of the site's own clay footage. A scan
-- of all 29 approved clips found 9 that trip the screen, and looking at the frames showed no lettering
-- in any of them: the screen reads clay texture (slats, beads, rug borders, fronds) as strokes. The
-- screen stays for third-party footage; the verdict per clip is stored here so a clip we have already
-- inspected is not screened again on every render that uses it.
--
-- verdict is null until a clip has been screened. The render treats null as unscreened and keeps the
-- full negative screen, so an unscreened clip fails closed.

alter table public.video_clip_library
  add column if not exists text_screen_verdict text
    check (text_screen_verdict in ('clean', 'flagged')),
  add column if not exists text_screen_frames_flagged integer
    check (text_screen_frames_flagged is null or text_screen_frames_flagged >= 0),
  add column if not exists text_screen_frames_sampled integer
    check (text_screen_frames_sampled is null or text_screen_frames_sampled > 0),
  add column if not exists text_screen_band text,
  add column if not exists text_screen_score numeric(6, 4),
  add column if not exists text_screen_screened_at timestamptz,
  add column if not exists text_screen_note text;

comment on column public.video_clip_library.text_screen_verdict is
  'What the burned-in text screen reported for this clip: clean, flagged, or null when it has not been screened. Null keeps the full screen at render time.';
comment on column public.video_clip_library.text_screen_note is
  'The human verdict after looking at the frames. A flagged clip whose frames carry no lettering is recorded here; the flag is not the decision.';
