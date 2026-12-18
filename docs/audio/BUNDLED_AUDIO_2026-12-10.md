# Bundled audio — Fajr adhan, Eid takbeerat, offline recitation

Added 2026-12-10. These files ship inside the app, so they play with no network.
Every entry records the licence and the source page it came from; the same data
lives in `src/lib/audio/bundled-library.ts`, and `scripts/tests/bundled-audio-library.test.mjs`
fails if a file is missing or an entry loses its licence fields.

Processing applied to all of them: mono, 44.1 kHz, 64 kbps MP3, loudness
normalised to -16 LUFS with a -1.5 dBTP ceiling (`loudnorm`), cover art and
metadata stripped.

| File | What | Source | Licence |
|---|---|---|---|
| `public/audio/adhan-fajr.mp3` | Full Fajr adhan from Doha, Qatar (3:37). Contains the tathwib "الصلاة خير من النوم" twice, verified by transcribing the recording. | https://archive.org/details/adhan.recordings.from.doha.qatar | Public Domain Mark 1.0 — recorded 2013–2014 and dedicated to the public domain by the recordist |
| `public/audio/takbeerat-eid.mp3` | Eid takbeerat, Grand Mosque in Makkah (1:59). | https://archive.org/details/EidTakbirBySheikhAliMullah | Public Domain Mark (Public Domain Dedication and Certification), declared by Haramain Recordings |
| `public/audio/quran/001.mp3`, `093.mp3`–`095.mp3`, `097.mp3`, `099.mp3`–`102.mp3`, `103.mp3`–`114.mp3` | Al-Fatiha and the short surahs of Juz 30 (21 files), murattal Hafs an Asim. Chapters 93–95 and 99–102 were added on 2026-12-18, each verified on its own Commons file page first: see `QURAN_BUNDLED_ADDITIONS_2026-12-18.md` for the page URL, licence template and SHA-1 of every one. Al-Qadr 97 was added the same day by the same route: see `QURAN_BUNDLED_ADDITION_097_2026-12-18.md`, which also records that it is the last chapter in that CC0 set short enough for the 90-second film ceiling. | https://commons.wikimedia.org/wiki/File:Chapter_1,_Al-Fatiha_(Murattal)_-_Recitation_of_the_Holy_Qur%27an.mp3 (and the sibling chapter files) | CC0 1.0 — Aaqib Azeez / عاقب عزيز, uploaded to Wikimedia Commons by Atcovi |

## Why these and not others

- The Fajr adhan is a separate recording rather than the general adhan because
  the Fajr call carries the tathwib. Its words were checked by transcription,
  not by trusting the file name.
- Two archive.org items titled "takbir" turned out to be something else when
  transcribed (one was the Talbiyah of Hajj), so titles alone were not treated
  as evidence.
- The Eid takbeerat is a group chant; speech transcription cannot read it, so
  the content was checked by spectrogram (voice with vibrato and phrase
  structure, no music) and the licence by the item's own metadata. This is the
  one file here whose words were not verified word for word.
- The recitation is the set already used by the project's adhan catalogue
  (Aaqib Azeez, CC0 on Commons). The rest of the mushaf keeps streaming from
  the reciter CDN and downloading through the existing offline-audio path.

## Where it is wired

- `src/lib/audio/config.ts` — the Fajr recording is a selectable adhan with the
  site choice key `site:adhan-fajr`.
- `src/features/prayer/hooks/use-prayer-alert.ts` — when the user has enabled
  adhan sound, Fajr plays the Fajr recording and the other four prayers play the
  adhan chosen in settings.
- `src/components/audio/takbeerat-player.tsx` — the Eid takbeerat player on the
  audio page, with the licence and source shown beside it.
- `src/features/quran/components/mushaf-reader.tsx` — a bundled reciter that
  plays the local files, so those surahs need no network.
