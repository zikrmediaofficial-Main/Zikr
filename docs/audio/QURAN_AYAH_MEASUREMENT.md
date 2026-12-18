# Measuring ayah boundaries in a chapter recording

What this records: how an ayah timing is produced, what has been measured, where the limit is, and which chapters
are held back and why. It exists so the next person does not re-run experiments that have already answered their
question, and does not ship a cut that looks like a pause.

## The method

One whole-file transcription, then a check of the joins, then the gate, then the planner.

Transcribing each cut on its own was tried first and refused correct work: a two-second clip loses its opening
word, and on Quraysh 106 it lost فليعبدوا and لايلاف, both the first word of their clip. One pass over the file
gives the model context and word timings.

Two checks, because there are two different failures:

- **Displacement** - `scripts/quran-boundary-gate.py`. At every join, the first word heard after the cut start must
  be the ayah's first word, and the last word heard before it must be the previous ayah's last word. Both halves:
  a cut that starts late clips a verse, a cut that ends late carries the next verse's opening word.
- **Absence** - the same script. The whole mushaf text of the chapter is compared with the whole transcript,
  character by character with the spaces removed; any run of two or more consecutive mushaf words the transcript
  does not contain refuses the chapter. Characters rather than words, because an aligner splits and merges tokens
  («المت ركي ففعل» for «الم تر كيف فعل») without losing letters.

The aligner that produces the timings, `src/features/videos/services/quran-alignment-check.ts`, matches a heard
token to a mushaf word on the share of the word's letters it contains, in order, and on the word's form with the
leading particles removed. A cut starts where the previous cut ended, so a token the aligner heard but could not
place is not left outside every film.

## What has been measured

- **Twenty ayahs does not drift.** Al-Balad 90, 20 ayahs, 149.2 s, murattal from the same CC0 Commons set: 19 of
  19 joins correct, 95% of the surah's characters present, 85 of 86 words, every ayah's token count within one of
  the mushaf's, ayah cuts 3.52 to 15.12 s and monotonic, the last cut ending at 147.04 s. Whisper small transcribed
  the whole file in 13 seconds on one CPU. **Batch size: twenty ayahs, on this evidence.**
- Every bundled chapter that has a dump and a file, 15 of them, through the gate: 14 pass, and 94 is withdrawn (see
  below). Al-Humazah 104 passes all eight joins.
- The negative control: Quraysh 106 with its original timings is refused by the gate, and passes once its two
  boundaries are corrected.

## Held back

- **Ash-Sharh 94 has no timings.** Its ayahs 5 and 6 are the same verse twice, and the transcript has one instance
  plus a fragment, so ayah 5 cannot be placed and the join between 5 and 6 cannot be verified. It films as one whole
  chapter until someone measures that join by ear.
- **Al-Kafirun 109 has no timings.** The same failure: its refrain runs four times, the transcript has two instances
  and an eleven-second token where the third should be, so ayahs 4 and 5 cannot be placed.

The pattern is repetition, not length. A chapter whose verses repeat collapses in the transcript, because the
reciter's repeats are the easiest thing for an aligner to merge into one. Mujawwad-style recordings repeat by
nature and fail for the same reason. Length is not the limit - twenty ayahs is.

## Throughput, measured 18 December 2026

Every bundled chapter that has a recording and a dump, run through the aligner and the gate with no human in the
loop: **18 of 20 pass**. The two that refuse are 94 and 109, both above. Al-Balad 90, the long test, passes as
well. Whisper small runs on one CPU at roughly ten times real time, so a chapter costs a few seconds.

## What the checks cannot do

- The letter match is tolerant, so it tolerates a small real error. **That is safe only because the CARD text is
  checked exactly against `public/quran/mushaf-hafs.json` by the auto-approval verse gate: a fuzzy matcher decides
  where a boundary falls, an exact check decides what is written on the card.** Anyone later who loosens the card
  check to make something pass would be removing the thing that makes the fuzzy boundary check acceptable.
- A wrong boundary that lands on a word identical at both ends of a join cannot be seen from the words alone.
- The per-word coverage percentage is not a score and must not be read as one.
- Nothing here listens to the audio. A boundary that the transcript agrees with is not proof that the reciter
  paused there; it is proof that no ayah's words are clipped or borrowed.
