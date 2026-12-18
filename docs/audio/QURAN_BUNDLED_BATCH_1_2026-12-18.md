# Batch one: five chapters under the 300-second ceiling, fetched and verified

The quran ceiling is moving from 90 seconds to 300, decided from the measured distribution rather than
a round number, because the Friday slot films Al-Jumu'ah at 285 seconds and 240 would have left it
broken. At 300 seconds the CC0 set offers 37 chapters instead of 21. This batch is the first five of
the sixteen that are not yet in the tree: Al-Infitar 82, At-Tariq 86, Al-A'la 87, Ash-Shams 91 and
Al-Alaq 96.

Same six rules as `QURAN_BUNDLED_ADDITIONS_2026-12-18.md`. Nothing here is in the filmable list yet,
because the ceiling change is not on main and an entry above 90 seconds today would turn a recorded
skip into a render throw.

## What was verified, per file

| Chapter | File page | Licence | Upload events | Bytes | SHA-1 (matched by download) | Source peak | Duration |
|---|---|---|---|---|---|---|---|
| 82 Al-Infitar | [page](https://commons.wikimedia.org/wiki/File:Chapter_82,_Al-Infitar_(Murattal)_-_Recitation_of_the_Holy_Qur%27an.mp3) | `{{self|cc0}}`, CC0, no attribution | 4 | 5,856,692 | `e9c349feb848e80351040c91139fc1a69a64245f` | -1.6 dB | 146.359 s |
| 86 At-Tariq | [page](https://commons.wikimedia.org/wiki/File:Chapter_86,_At-Tariq_(Murattal)_-_Recitation_of_the_Holy_Qur%27an.mp3) | `{{self|cc-zero}}`, CC0, no attribution | 1 | 4,682,245 | `6b55b04424eac96f3fd7f512cd61ce4e5ab2b271` | -0.6 dB | 117.055 s |
| 87 Al-A'la (v2) | [page](https://commons.wikimedia.org/wiki/File:Chapter_87,_Al-Ala_(Murattal)_v2_-_Recitation_of_the_Holy_Qur%27an.mp3) | `{{self|cc-zero}}`, CC0, no attribution | 1 | 5,047,960 | `f3c323ac163dbab4ae2e5f0ce2aad5565b5814b5` | 0.0 dB | 126.198 s |
| 91 Ash-Shams | [page](https://commons.wikimedia.org/wiki/File:Chapter_91,_Ash-Shams_(Murattal)_-_Recitation_of_the_Holy_Qur%27an.mp3) | `{{self|cc-zero}}`, CC0, no attribution | 3 | 4,356,237 | `e8d23659c3dd277d50e23ba81311f909a212a372` | -2.3 dB | 108.904 s |
| 96 Al-Alaq (v2) | [page](https://commons.wikimedia.org/wiki/File:Chapter_96,_Al-Alaq_(Murattal)_v2_-_Recitation_of_the_Holy_Qur%27an.mp3) | `{{self|cc0}}`, CC0, no attribution | 6 | 5,034,376 | `eb2346bd0fa89fe45f5f54753fd4f1a0b6cb3d37` | -2.5 dB | 125.858 s |

Every one: the reciter is named in the description and the page sits in
`Category:Recitations of the Qur'an by Aaqib Azeez`, the uploader is `Atcovi`, the licence template is
the self-CC0 dedication and no other licence template appears on the page, `AttributionRequired` is
false, and the downloaded bytes match the page's own SHA-1 and byte count exactly. Durations are
measured from the download and agree with each page's own duration hint to within its one-second
rounding.

Chapters 87 and 96 are the **v2** uploads, which are the newer takes of those chapters; the older
files exist under separate titles and were not used.

## The upload-log rule, and the census that decides how to read it

Two of these five have one upload event. Three do not: 82 has four, 91 has three, 96 has six. That is
not a coincidence of these files, so the whole category was counted:

- **120 Murattal files. 66 have one upload event. 54 have more than one. 0 have an event by any
  account other than `Atcovi`.**

The rule as written asks for one event, and its stated purpose is "a later overwrite by someone else".
Across this entire collection there is no such overwrite: the only account that has ever written to
these files is the one that uploaded them and dedicated them, and every one of the extra events is
that account saying "improved recitation", "cleaning up", or "murattal recitation". The newest event
is the current version, and that is the revision whose SHA-1 and byte count are verified above.

So the rule is applied at the level it was written for - nobody else has overwritten the file - and
each multi-event file records its own log and that reading in the register, under `uploadLogNote`.
This is not the Al-Qadr exception being reused: Al-Qadr's entry is still its own recorded exception,
and if the owner wants "one upload event" held literally, this batch loses three of its five files and
the remaining sixteen chapters would lose most of their number too. That decision is the owner's, and
it is named here rather than buried.

## Processing, and the peak correction this batch needed

Same chain: mono, 44.1 kHz, 64 kbps MP3, `loudnorm=I=-16:TP=-1.5:LRA=11`, metadata stripped.

The chain does not hit its own true-peak target on these files, and the measurement says so. After the
first encode the five measured -0.0, +0.3, -0.1, -0.4 and -0.1 dBFS true peak: the MP3 encoder
overshoots `loudnorm`'s ceiling, and 87's +0.3 dBFS is above full scale on inter-sample peaks. The
twenty files already in the repository measure -0.7 and -0.8, which is what the set sounds like.

So each delivered file is measured and, when it sits above -0.4 dBFS, re-encoded with a post-gain
computed from that measurement: -0.70, -0.80, -1.00 and -0.70 dB for 82, 86, 87 and 96; 91 was already
inside the band at -0.40 and got none. Delivered true peaks are -1.00, -1.00, -1.00, -0.40 and -0.60
dBFS, integrated -17.3, -17.5, -17.7, -17.0 and -17.4 LUFS, `Flat factor` 0 on all five so nothing is
clipped. The per-file gain is recorded in the register as `postGainDb`.

This is the rule-6 "check each file's peak and trim where needed" applied where it actually matters,
which is the delivered file rather than the pre-encode signal: a pre-gain in front of single-pass
`loudnorm` is cancelled by it, as the Al-Jumu'ah record shows.

## What this changes

- `public/audio/quran/082.mp3`, `086`, `087`, `091`, `096` are committed at 64 kbps mono.
- Each is a `whole_surah_files` entry in `scripts/clay-series/recitation/approved-sources.json`,
  keyed per file and SHA-1, with its upload log reading and its `vendoredCopy`. `bundled_copy.paths`
  lists 27 files.
- `BUNDLED_QURAN_AUDIO` is unchanged. The filmable entries for everything above 90 seconds land with
  the ceiling change, one commit, when it is on main.

## How to check this record without trusting it

```sh
for n in 082 086 087 091 096; do ffprobe -v error -show_entries format=duration -of default=nw=1 public/audio/quran/$n.mp3; done
ffmpeg -hide_banner -i public/audio/quran/087.mp3 -af ebur128=peak=true -f null - 2>&1 | grep -A4 Summary
```

The SHA-1s above are the hashes of the Commons recordings before this repository's processing, so they
match the downloads and not the committed files.
