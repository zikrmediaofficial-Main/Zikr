# Quran audio provenance for generated videos

Status: note from the build of the first prophets-clay episode (يونس عليه السلام), 12 Dec 2026.
Applies to any video that puts Quran verses on the soundtrack.

## The rule this note exists to enforce

Verse audio we ship must come from a source we can point at, name, and legally use.
`src/features/videos/services/video-audio-policy.ts` already says the hard part: for a Quran
category render, `audioSourceKind` must be `quran_ayah_cdn`, the source mode is
`verified_recording`, and TTS is never permitted (`quranTtsAllowed: false`). That contract is
correct. What follows is why one episode did not meet it, and what to do instead.

## What was used, and why it was wrong

The first episode used per-ayah MP3s from everyayah.com:

- `https://everyayah.com/data/Alafasy_128kbps/037141.mp3` and seven sibling files
  (021087, 021088, 037142, 037145, 037146, 037147, 037148), fetched 12 Dec 2026.
- everyayah labels the set "Alafasy 128kbps". The site prints the surname only; the full name
  "Mishary Rashid Alafasy" is the common identification of that set but is not stated on the
  page itself, so a credit using the full name is not sourced from the file host.
- everyayah publishes no licence on its index or recitation-list pages. A third-party mirror
  that redistributes the same files (github.com/Abdalla-Eldoumani/maqra, `RIGHTS.md`) states
  that the recordings belong to the reciters and their publishers, that everyayah collected
  and split them, that everyayah publishes no licence, and that their reading of the
  expectation is: credit the reciter and everyayah, link back, keep it non-commercial, and do
  not alter the recordings.
- The episode altered them: high-pass filter, loudness normalisation to -16 LUFS, mono
  downmix, AAC re-encode. So the use failed the "do not alter" expectation as well as lacking
  a licence.

Net: real recitation, right verses, wrong rights position. On a site that may carry ads or
sponsorship that is not a note-to-self, it is a blocker.

## What to do instead

1. Serve verse audio from the project's own `quran_ayah_cdn` path, so the source kind in the
   audio policy matches reality and the rights question is answered by architecture rather
   than by a paragraph like this one.
2. If a public host is ever used again, prefer one that states a licence permitting reuse and
   processing, and record the licence text, the URL, the fetch date and the file hashes next
   to the render.
3. Do not process a recitation that a source asks us not to alter. If loudness matching is
   needed, apply it to the mix (gain on the whole programme), not to the recitation itself.
4. Keep the reciter credit in the episode metadata and in any caption that shows the verse.

## How this episode's audio was verified

The delivered MP4's verse segments were extracted and compared against the source files and
against the narrator audio, using loudness-envelope correlation with a lag search. All five
verse segments matched their source file at r = 0.99-1.00 with zero lag, and matched the
narration at r = -0.01 to 0.17. That is how we know the recitation is really in the film and
is not the narrator's voice; it is also the check to repeat whenever anyone questions what is
on a soundtrack.

## Narration

The same episode's narration is synthetic (Gemini TTS). The user's standing rule is that
narration must be a human voice, so the episode is held pending his own recording of the nine
lines. Nothing about the stills, the script or the assembly changes when the audio is
replaced; shot timings are computed from the audio, so a swap is one pass.
