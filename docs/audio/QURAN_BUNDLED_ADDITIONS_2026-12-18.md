# The seven recitations added to the bundled set, 18 December 2026

The quran factory could measure fourteen chapters but could only ship seven of them, because
`BUNDLED_QURAN_AUDIO` listed chapters 93, 94, 95, 99, 100, 101 and 102 with measured durations and no
recording in the checkout. A film cut for any of them would point at audio that is not in the
deployment. This record covers the seven files that close that gap, so the next person does not have to
re-verify them, and so the verification is checkable rather than remembered.

Every one is the same set the other fifteen came from: Aaqib Azeez, CC0 1.0, on Wikimedia Commons. The
gap was in the checkout, not in the rights, which is why the fix is a download and a check rather than a
new decision.

## What was checked, per file, before anything was downloaded

1. The chapter's own file page, not the category and not the collection. The licence template on that
   page had to be `{{self|cc0}}` or `{{self|cc-zero}}`, the uploader dedicating their own work, which is
   the only form of CC0 the rights record accepts, and the page had to name Aaqib Azeez, either in the
   description or by sitting in `Category:Recitations of the Qur'an by Aaqib Azeez`.
2. The uploader had to be Atcovi, the same uploader as the fifteen already shipped.
3. The download had to match the page's own SHA-1 and byte count exactly, so the file committed is the
   file the page describes and not a redirect, a mirror or an error page saved under an .mp3 name.
4. The recording had to be the one the timings were measured on. For the six chapters that have ayah
   timings, the last ayah's end plus the declared tail matches the file's duration to within 4 ms, and
   the register's `durationSeconds` matches to within 0.4 ms. A different chapter, or a re-recording of
   the same chapter, would not land on the same millisecond.

Processing is the same chain as the fifteen already in the tree: mono, 44.1 kHz, 64 kbps MP3,
`loudnorm=I=-16:TP=-1.5:LRA=11`, metadata and cover art stripped.

## The files

| Chapter | Commons file page | Licence template | Original bytes | Original SHA-1 | Duration (s) | Committed bytes |
|---|---|---|---|---|---|---|
| 93 Ad-Dhuha | [093.mp3](https://commons.wikimedia.org/wiki/File:Chapter_93,_Ad-Dhuha_%28Murattal%29_-_Recitation_of_the_Holy_Qur%27an.mp3) | `{{self|cc0}}` | 3,296,711 | `c4fed3abffded907dd78c7c8cb2cf19374ee15c0` | 82.416 | 659,792 |
| 94 Ash-Sharh | [094.mp3](https://commons.wikimedia.org/wiki/File:Chapter_94,_Ash-Sharh_%28Murattal%29_-_Recitation_of_the_Holy_Qur%27an.mp3) | `{{self|cc-zero}}` | 2,034,474 | `6f8a47b0b1f8f6c0b50f651ca707f678f733117c` | 50.860 | 407,345 |
| 95 At-Tin | [095.mp3](https://commons.wikimedia.org/wiki/File:Chapter_95,_At-Tin_%28Murattal%29_-_Recitation_of_the_Holy_Qur%27an.mp3) | `{{self|cc0}}` | 3,028,172 | `199ab9a3af199ad790e53af9fc9bce2740ca1837` | 75.703 | 606,084 |
| 99 Al-Zalzalah | [099.mp3](https://commons.wikimedia.org/wiki/File:Chapter_99,_Al-Zalzalah_%28Murattal%29_-_Recitation_of_the_Holy_Qur%27an.mp3) | `{{self|cc0}}` | 2,870,392 | `95867fc1aed64b9075b042e4f4a0cf3212ae3f01` | 71.758 | 574,528 |
| 100 Al-Adiyat | [100.mp3](https://commons.wikimedia.org/wiki/File:Chapter_100,_Al-Adiyat_%28Murattal%29_-_Recitation_of_the_Holy_Qur%27an.mp3) | `{{self|cc0}}` | 3,159,829 | `33aff7f8ead9b7f87d3aaa8d5e193688e2986224` | 78.994 | 632,416 |
| 101 Al-Qaria | [101.mp3](https://commons.wikimedia.org/wiki/File:Chapter_101,_Al-Qaria_%28Murattal%29_-_Recitation_of_the_Holy_Qur%27an.mp3) | `{{self|cc0}}` | 2,955,029 | `e8adb96b0450092d55fd52ec7e81952cc4058873` | 73.874 | 591,456 |
| 102 At-Takathur | [102.mp3](https://commons.wikimedia.org/wiki/File:Chapter_102,_At-Takathur_%28Murattal%29_-_Recitation_of_the_Holy_Qur%27an.mp3) | `{{self|cc0}}` | 2,353,168 | `44914242ba1879733c92641aa263d83cbb8b9f17` | 58.828 | 471,084 |

All seven: uploader `Atcovi`, `{{Information}}` with `source={{own}}`, in
`Category:Recitations of the Qur'an by Aaqib Azeez`.

## The one that reads differently

**Chapter 94, Ash-Sharh** is the exception on two counts, and neither is a licence problem.

Its file page describes the recording only as "Ash-Sharh, murattal, Hafs an Asim": it does not repeat
the reciter's name in the description the way the other six do. The name is on the page through its
category, `Recitations of the Qur'an by Aaqib Azeez`, and the licence is the same `{{self|cc-zero}}` from
the same uploader. It was uploaded on 2026-09-13 rather than 2022-2024 like the rest, which is
consistent with a later upload of the same chapter from the same set.

Two things were checked before deciding that terse description is the set's convention for this
chapter rather than a gap in this file. Its **Mujawwad** sibling, `File:Chapter 94, Ash-Sharh
(Mujawwad) - Recitation of the Holy Qur'an.mp3`, describes itself just as tersely ("Al-Inshirah,
mujawwad, Hafs an Asim"), carries the same `{{self|cc-zero}}` from the same uploader, and also names
the reciter only through the category: the whole Al-Inshirah pair is written that way. And the
Murattal file's upload log is one event, `Atcovi` at 2026-09-14 "Uploaded own work with UploadWizard",
with no later overwrite, so there is no history of a different recording having stood in this page.

It also has no ayah timings: its ayahs 5 and 6 are the same verse twice and the aligner cannot place
the join (see `QURAN_AYAH_MEASUREMENT.md`). So the millisecond cross-check the other six have does not
exist for it, and cannot: there is nothing to cross-check against. What it does have is the register's
50.860 s against a file of 50.860408 s, the same uploader and licence as the rest of the set, and the
file's own page.

## What this changes

- `public/audio/quran/093.mp3`, `094`, `095`, `099`, `100`, `101`, `102` are committed, named the way
  the existing files are.
- `scripts/clay-series/recitation/approved-sources.json` `bundled_copy.paths` lists all twenty files,
  and `src/features/videos/data/approved-sources.generated.ts` is regenerated from it.
- `BUNDLED_QURAN_AUDIO` needed no change: its seven entries were already there with these durations,
  which is what made the missing files a red gate rather than a silent defect.

## How to check this record without trusting it

```sh
ffprobe -v error -show_entries format=duration -of default=nw=1 public/audio/quran/093.mp3   # 82.416327
```

The SHA-1 on each Commons page is the SHA-1 of the recording before this repository's processing, so it
will not match the committed file. It matches the file downloaded from that page, before ffmpeg.

