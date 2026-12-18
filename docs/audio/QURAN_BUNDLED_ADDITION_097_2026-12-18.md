# Al-Qadr 97, the last chapter this source can give the quran slot

The quran slot films one whole bundled chapter per film and skips when every bundled chapter has
been filmed. On 18 December 2026 the bundled set held twenty chapters, all of them from the CC0
recitation of Aaqib Azeez on Wikimedia Commons. This record covers the twenty-first, and the
measurement that says it is the last one: every other chapter in that category that the register
does not exclude runs at least 109 seconds, and the film ceiling is 90.

Same route as the seven added earlier the same day, documented in
`QURAN_BUNDLED_ADDITIONS_2026-12-18.md`. The six rules that record was written under are applied
here in the same order, and the one place this file reads differently is named rather than smoothed
over.

## The file

- Page: [File:Chapter 97, Al-Qadr (Murattal) - Recitation of the Holy Qur'an.mp3](https://commons.wikimedia.org/wiki/File:Chapter_97,_Al-Qadr_(Murattal)_-_Recitation_of_the_Holy_Qur%27an.mp3)
- Wikitext licence template: `{{self|cc0}}`, the uploader dedicating their own work. Not a PD
  claim and not a third-party release.
- Extmetadata: `LicenseShortName` CC0, `License` cc0, `AttributionRequired` false,
  `UsageTerms` Creative Commons Zero, Public Domain Dedication.
- Description: "Qur'an recitation of Al-Qadr (murattal; Hafs an Asim) by Aaqib Azeez / عاقب عزيز".
  The reciter is named in the description, not only through the category.
- Uploader: `Atcovi`, the same uploader as the twenty already shipped.
- Categories: `CC-Zero`, `Al-Qadr (surah)`, `Self-published work`,
  `Recitations of the Qur'an by Aaqib Azeez`.
- Original bytes 2,105,527. Original SHA-1 `7bb75a502f11473047299fdf544d1a2db5f68b36`. Both
  matched by download, so the file committed is the file the page describes.
- Duration: 52.636725 s measured from the download; the page's own duration hint says 53 s; the
  byte count at the file's 320 kbps works out to 52.6 s. Three independent readings of one number.
- Peak before processing: max_volume -3.3 dB, mean -20.4 dB. No trim was needed. Al-Baqarah needed
  about 1 dB because it peaks at 0.0 dBFS; this one does not, and the peak was measured rather than
  assumed.

## The one place it reads differently, and why it was accepted

**Its page has six upload events, not one.** The other twenty files in the bundled set have a single
upload event each. Al-Qadr 97 has:

| Uploaded | User | Bytes | Comment |
|---|---|---|---|
| 2026-09-13 | Atcovi | 2,105,527 | improved recitation |
| 2024-09-20 | Atcovi | 950,138 | murattal recitation |
| 2024-04-30 | Atcovi | 1,566,849 | improved recitation |
| 2023-03-26 | Atcovi | 1,379,203 | improved recitation |
| 2022-12-17 | Atcovi | 1,532,230 | new recitation |
| 2022-03-03 | Atcovi | 2,233,865 | Uploaded own work with UploadWizard |

The rule the upload log is checked under exists to catch a later overwrite by **someone else**: a
file swapped under the page after the licence was read, so the recording shipped is not the
recording the page describes. That did not happen here. All six events are the uploader improving
his own upload of the same chapter over four years, the newest is the current version, and the
current version's SHA-1 and byte count are what the download was verified against. The verification
is not weakened by the history: it is anchored to the exact revision that is live now.

What the history does mean, and is recorded here rather than left implied: this chapter has been
re-recorded five times by its uploader, so the take in the repository is the September 2026 one and
anyone comparing it to an older copy of the file is comparing it to a take its own author had
already replaced.

## Processing

The same chain as the twenty: mono, 44.1 kHz, 64 kbps MP3, `loudnorm=I=-16:TP=-1.5:LRA=11`, cover
art and metadata stripped, no Xing header rewrite.

```sh
ffmpeg -i 097.orig.mp3 -ac 1 -ar 44100 -c:a libmp3lame -b:a 64k \
  -af 'loudnorm=I=-16:TP=-1.5:LRA=11' -map_metadata -1 -map 0:a -vn 097.proc.mp3
```

Result: 421,555 bytes, 52.636735 s, 64 kbps mono 44.1 kHz, integrated loudness -17.2 LUFS, true peak
-0.7 dBFS. The neighbours measure -17.3 (093) and -16.8 (104) on the same meter, so the new file
sits where the set sits rather than merely inside the target.

## The licence census behind the per-file rule

All 176 files in the category were read through `extmetadata` on 2026-12-18. 152 are CC0 with
`AttributionRequired` false. 24 are CC BY-SA 4.0, and 23 of those 24 are Mujawwad takes or
single-verse files; the one Murattal file among them is `Verses 83-101, al-Kahf`, a verse range
rather than a chapter. So no whole Murattal chapter in this category is ShareAlike, and none of the
files this record considered was. That is a fact about today's category and not a licence for the
next person to skip the per-file check: it is exactly the assumption that would have swept
ShareAlike into a project that has none, and the register's `whole_surah_note` says so.

The two Mujawwad files already in the promo library, 96 and 97, are both CC0. Nothing about them
changes here; only which of them a film may use.

## Why there is no twenty-second chapter after this one

Every Murattal chapter in `Category:Recitations of the Qur'an by Aaqib Azeez` was measured on its
own file page on 2026-12-18. The register's `missing_chapters` excludes 3, 8-32 and 67, so those
were not considered at all: 8-32 because the reciter states in writing that he is re-recording them
for mistakes, and a film carrying a disowned recitation is a defect in a religious product.

The remaining chapters, shortest first, against the 90-second ceiling:

| Chapter | Seconds | Verdict |
|---|---|---|
| 97 Al-Qadr | 53 | **added** |
| 91 Ash-Shams | 109 | 19 s over the ceiling |
| 87 Al-A'la (2025 take) | 111 | 21 s over; the 2026 take is 127 s |
| 86 At-Tariq | 118 | over |
| 96 Al-Alaq | 126 | over; its Murattal take is a v2 upload from 2026-09-13 |
| 82 Al-Infitar | 147 | over |
| 92 Al-Layl | 148 | over |
| 98 Al-Bayyina | 149 | over |
| 90 Al-Balad | 150 | over; the measurement record has it at 149.2 s |
| 88 Al-Ghashiyah | 158 | over |
| 85 Al-Burooj | 175 | over |
| 81 At-Takwir | 196 | over |
| 84 Al-Inshiqaq | 201 | over |
| 89 Al-Fajr | 240 | over; its file is titled with a period where the others use a comma, so a survey that matched filenames would have missed it |
| 80 Abasa | 247 | over |
| 62 Al-Jumu'ah | 286 | over |
| 75 Al-Qiyama | 292 | over |
| 63 Al-Munafiqun | 294 | over |
| 79 An-Nazi'at | 301 | over |
| 78 An-Naba | 304 | over |
| 77 Al-Mursalat | 317 | over |
| 83 Al-Mutaffifin | 325 | over |
| 73 Al-Muzzammil | 334 | over |
| 71 Nuh | 378 | over |
| 61 As-Saff | 381 | over |
| 74 Al-Muddaththir | 391 | over |
| 70 Al-Maarij | 420 | over |
| 72 Al-Jinn | 422 | over |
| 64 At-Taghabun | 425 | over |
| 66 At-Tahrim | 426 | over |
| 68 Al-Qalam | 435 | over |
| 69 Al-Haqqa | 465 | over |
| 65 At-Talaq | 466 | over |
| 76 Al-Insan | 466 | over |
| 52 At-Tur | 492 | over |
| 53 An-Najm | 538 | over |
| 51 Adh-Dhariyat | 550 | over |
| 54 Al-Qamar | 556 | over |
| 49 Al-Hujurat | 559 | over |
| 44 Ad-Dukhan | 572 | over |
| 50 Qaf | 578 | over |
| 60 Al-Mumtahanah | 589 | over |
| 55 Ar-Rahman | 684 | over |
| 56 Al-Waqi'a | 684 | over |
| 58 Al-Mujadila | 701 | over |
| 59 Al-Hashr | 725 | over |
| 45 Al-Jathiya | 735 | over |
| 57 Al-Hadid | 779 | over |
| 48 Al-Fath | 849 | over |
| 47 Muhammad | 874 | over |
| 46 Al-Ahqaf | 1029 | over |
| 35 Fatir | 1093 | over |
| 41 Fussilat | 1143 | over |
| 38 Sad | 1164 | over |
| 34 Saba | 1183 | over |
| 36 Ya-Sin | 1188 | over |
| 42 Ash-Shura | 1252 | over |
| 43 Az-Zukhruf | 1273 | over |
| 37 As-Saaffat | 1526 | over |
| 39 Az-Zumar | 1662 | over |
| 40 Ghafir | 1760 | over |
| 33 Al-Ahzab | 1972 | over |
| 5 Al-Ma'idah | 4251 | over |
| 6 Al-An'am | 4503 | over |
| 7 Al-A'raf | 4816 | over |
| 4 An-Nisa | 5551 | over |
| 2 Al-Baqarah | 8711 | over; registered as a whole-surah source in #943, not a short film |

That is the whole category, less two: chapter 28 has no recording at all (the register already says so), and chapter 3's file is 1.8 GB of WAV-master work the register excludes for tajweed with the rest of that range. There is no chapter left that a 90-second film can carry whole.

## What this changes

- `public/audio/quran/097.mp3` is committed, named the way the existing files are.
- `BUNDLED_QURAN_AUDIO` gains `{ surahId: 97, file: "audio/quran/097.mp3", durationSeconds: 52.637,
  ayahCount: 5 }`. Twenty-one chapters, all inside the 90-second ceiling.
- `PROMO_ONLY_QURAN_AUDIO` keeps both of its files and its rule is now stated per file rather than
  per chapter: Al-Qadr's Mujawwad take stays in the promo library and the chapter is filmable from
  its Murattal recording. The test that used to refuse any chapter whose id appeared in that list
  now refuses any bundled entry that points at one of its files, and was watched failing before it
  was trusted: pointing 97 at `097-mujawwad.mp3` fails with
  "surah 97 is bundled from a promo-only file".
- `scripts/clay-series/recitation/approved-sources.json` `bundled_copy.paths` lists all twenty-one
  files, and `src/features/videos/data/approved-sources.generated.ts` is regenerated from it.
- `docs/audio/BUNDLED_AUDIO_2026-12-10.md` counts twenty-one files where it counted twenty.

## The runway, in days

Twenty-one chapters at two quran films a day is ten and a half days of runway, against six at the
old sixty-second ceiling. That is the whole of what this source can give: the next chapter is
nineteen seconds too long, and the ceiling is not a preference, because the same film has to be a
Facebook Reel.

The lever that is left is not another chapter. It is filming a chapter in windows of a few ayahs
using the measured boundaries in `src/features/videos/services/quran-ayah-windows.ts`, which exist
for fourteen chapters and which `planQuranFilm` already uses when a window is asked for. A window
is bounded by the film ceiling, not the chapter, so a 147-second chapter is nine films rather than
none. That is where the runway after these ten days comes from, and it does not need a new file.

## How to check this record without trusting it

```sh
ffprobe -v error -show_entries format=duration -of default=nw=1 public/audio/quran/097.mp3   # 52.636735
ffmpeg -hide_banner -i public/audio/quran/097.mp3 -af ebur128=peak=true -f null - 2>&1 | grep -A4 Summary
```

The SHA-1 on the Commons page is the SHA-1 of the recording before this repository's processing, so
it will not match the committed file. It matches the file downloaded from that page, before ffmpeg.
