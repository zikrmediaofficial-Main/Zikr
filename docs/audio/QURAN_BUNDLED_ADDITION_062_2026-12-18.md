# Al-Jumu'ah 62, the chapter the Friday slot asks for by name

The Friday quran slot does not choose a chapter: `getFridayQuranRow` reads the Friday ayahs of
surah 62 and the slot films that chapter. There was no bundled recording of 62, so
`bundledQuranSurahContent(62)` returned null and the slot skipped  -  and the skip it recorded said
"no bundled surah is unfilmed", which is a different problem with a different fix. That message sent
this lane looking at the filmable list when the answer was one missing file.

This record covers that file. Same six rules as `QURAN_BUNDLED_ADDITIONS_2026-12-18.md`, same route,
and the same per-file keying.

## The file

- Page: [File:Chapter 62, Al-Jumu'ah (Murattal) - Recitation of the Holy Qur'an.mp3](https://commons.wikimedia.org/wiki/File:Chapter_62,_Al-Jumu%27ah_(Murattal)_-_Recitation_of_the_Holy_Qur%27an.mp3)
- Wikitext licence template: `{{self|cc-zero}}`, the uploader dedicating their own work.
- Extmetadata: `LicenseShortName` CC0, `License` cc0, `AttributionRequired` false,
  `UsageTerms` Creative Commons Zero, Public Domain Dedication.
- Description: "Qur'an recitation of Al-Jumu'ah (murattal; Hafs an Asim) by Aaqib Azeez / عاقب عزيز".
- Uploader `Atcovi`. Categories `CC-Zero`, `Al-Jumua`, `Self-published work`,
  `Recitations of the Qur'an by Aaqib Azeez`.
- **One upload event**: 2026-04-28T14:09:38Z, Atcovi, "Uploaded own work with UploadWizard", and no
  later overwrite by anyone. This is the shape rule 4 asks for, unlike Al-Qadr 97's six.
- Original 6,841,213 bytes, SHA-1 `b0ad66b7fa5576be3e1860d2c2d0501401d82d4f`. Both matched by
  download. Source is stereo 44.1 kHz at 192 kbps.
- Duration 285.048125 s measured. The page's duration hint says 286 because the hint is the ceiling
  of the real length, the same rounding that turns Al-Qadr's 52.636 into 53. The byte count at
  192 kbps agrees: 6,841,213 x 8 / 285.048 = 192.0 kbps.

## Processing, and the one measurement that did not go as expected

Same chain: mono, 44.1 kHz, 64 kbps MP3, `loudnorm=I=-16:TP=-1.5:LRA=11`, metadata stripped.

Its peak is the case rule 6 warns about: max_volume **-0.0 dBFS**, the same condition as Al-Baqarah
and unlike Al-Qadr's -3.3. So a 1 dB pre-trim was applied  -  and then measured, because a trim that
is applied and not measured is a belief rather than a step. It changed nothing: the -1 dB and -2 dB
variants came out byte-for-byte the same size with the same -0.2 dBFS true peak and the same
-17.0 LUFS. Single-pass `loudnorm` measures its input and re-normalises, so a pre-gain in front of
it is cancelled by design. The trim is kept in the command because it is what the chain says to do
for a 0 dBFS source, and the measurement is recorded here so the next person does not conclude the
trim is doing work it is not.

Delivered: 2,280,847 bytes, 285.048163 s, 64 kbps mono 44.1 kHz, integrated -17.6 LUFS, true peak
-0.7 dBFS, `Flat factor` 0.000000, so nothing is clipped and it sits where the set sits (093 -0.7,
097 -0.7, 104 -0.8). The first encode of this file measured -0.2 dBFS true peak, above the band the
rest of the set occupies, so it was re-encoded with a -0.60 dB post-gain computed from that
measurement. `QURAN_BUNDLED_BATCH_1_2026-12-18.md` records why the post-gain is the step that works
and the pre-trim is not: single-pass `loudnorm` re-measures its input, so a pre-gain in front of it is
cancelled, and the MP3 encoder overshoots the ceiling it sets.

## Why it is not in the filmable list yet

`BUNDLED_QURAN_AUDIO` is the list the slot films from, and the gate asserts that every entry in it
resolves inside `QURAN_MAX_VIDEO_SECONDS` (90). Al-Jumu'ah is 285 s. Putting it in that list today
would turn the Friday slot's recorded skip into a render throw  -  and a throw in the seeding path is
what zeroed a whole day on 18 December.

So this chapter is registered the way Al-Baqarah is: as a whole-surah source in
`approved-sources.json`, keyed per file and SHA-1, with the vendored copy named. The file, the
approval and this record are the half that does not depend on the ceiling. The one-line entry in
`BUNDLED_QURAN_AUDIO` lands with the ceiling change, and when it does, the Friday slot films.

## How to check this record without trusting it

```sh
ffprobe -v error -show_entries format=duration -of default=nw=1 public/audio/quran/062.mp3   # 285.048163
ffmpeg -hide_banner -i public/audio/quran/062.mp3 -af ebur128=peak=true -f null - 2>&1 | grep -A4 Summary
```

The SHA-1 on the Commons page is the hash of the recording before this repository's processing, so
it will not match the committed file. It matches the file downloaded from that page, before ffmpeg.
