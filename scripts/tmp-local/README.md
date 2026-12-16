# Staged adhkar render driver (local only)

What this is: the driver used on 2026-12-15 to produce corrected staged renders of the sixteen
adhkar videos that went private carrying a production brief on the card.

What it does: for one video id it takes the card text from the repo's own source record, renders
the template background from the asset the video was built with, synthesizes the narration with
`scripts/generate-arabic-voice.py` and the `hadith_male_msa` voice profile, draws the card with the
worker's own `makeAss` and `resolveVideoComposition`, paginates with
`buildVerifiedVideoCaptionTrack`, sets the length with `resolveRenderDuration`, and encodes with the
worker's own ffmpeg filter chain and settings (1080x1920, libx264 CRF 17, AAC 192 kbps).

What it deliberately does NOT do: it writes no queue row, uploads nothing to Cloudinary, creates no
site record, publishes nowhere, and changes no privacy status. It is not the production worker and
must not be treated as one: there is no claim, no lease, no QA snapshot and no upload receipt.

Two files:

- `build-jobs.ts` reads the video rows (id, title, metadata.sourceUrl, metadata.videoSpec) and builds
  the job list. Card text is resolved with `resolveAdhkarEntry` for corpus-backed curated entries;
  an entry that carries its own text keeps it. The five topic entries in `CURATED_ADHKAR_TOPICS`
  have no single dhikr in the record, so three of them are filled from the corpus items their title
  and reference name, and each fill is recorded in `provenance.json`. Two (the «ورد الصباح والمساء»
  pair) are skipped rather than guessed.
- `render-adhkar.ts` renders one or more jobs and writes `<id>.mp4` plus a one-line JSON receipt per
  job (duration, audio duration, panel geometry).

The only change this branch makes to production code is adding `export` to `makeAss` in
`scripts/jobs/template-video-automation.ts`, so the driver can call the same card builder instead of
copying it. It changes no behaviour.

Why it exists rather than a workflow dispatch: `validateSourceContent` requires the narration text to
equal the published source record exactly, and for the topic entries that record still holds the
brief paragraph. A production re-render of those groups has to wait for the source record to be
corrected; this driver renders what the corrected record *would* say so a person can look at it.
