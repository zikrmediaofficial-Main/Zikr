# Al-Balad 90 and Al-Bayyina 98: the last two of the sixteen

The sixteen chapters at or under the 300-second ceiling were the shopping list the ceiling was chosen
from. Fourteen went in during the day; these two were blocked by Wikimedia's upload host, which
rate-limited this sandbox to roughly one file per window and answered 429 to every attempt after the
fourteenth. Two hours later the same URLs answered 200 first time, so the block was a rate limit and not
a permission problem.

## The files

| Chapter | File page | Licence | Upload events | Bytes | SHA-1 (matched by download) | Source peak | Duration |
|---|---|---|---|---|---|---|---|
| 90 Al-Balad | [page](https://commons.wikimedia.org/wiki/File:Chapter_90,_Al-Balad_(Murattal)_-_Recitation_of_the_Holy_Qur%27an.mp3) | `{{self|cc0}}`, CC0, no attribution | 1 | 5,968,515 | see register | -4.8 dB | 149.211 s |
| 98 Al-Bayyina | [page](https://commons.wikimedia.org/wiki/File:Chapter_98,_Al-Bayyina_(Murattal)_v2_-_Recitation_of_the_Holy_Qur%27an.mp3) | `{{self|cc0}}`, CC0, no attribution | 5 | 5,927,764 | see register | 0.0 dB | 148.193 s |

Both: the reciter named on the page, uploader `Atcovi`, the download matching the page's own SHA-1 and
byte count exactly. 98's five upload events are all by Atcovi and the newest is the current version, the
same reading the upload-log census records for the rest of the collection. 98 is the v2 take.

Processing, same chain and the same delivered-file measurement: Al-Balad took a -0.60 dB post-gain and
lands at -0.8 dBFS true peak and -17.3 LUFS; Al-Bayyina was inside the band at -0.5 dBFS and -16.4 LUFS
with none.

## One thing Al-Bayyina brought with it

Its eighth ayah is 185 characters, and at 26 characters a line and 3 lines a page that is three pages, so
ayahs 5 and 8 are drawn across pages. They are named in `AYAHS_DRAWN_ACROSS_PAGES` in
`quran-ayah-pages.ts`, which is the mechanism #964 introduced, together with the ayah marker #962 draws
on a continuation page. Al-Balad needs no entry: its longest ayah is 93 characters and it splits none.

This is the check that matters for every chapter added from here on: a chapter is filmable when the
register clears its file, the ceiling admits its duration, and either its ayahs all fit a page or the
ones that do not are named. All three are measured, none is assumed.

## Where the set stands

Thirty-eight chapters are filmable: the twenty the app started the day with, Al-Qadr which joined them
this morning, the thirteen the ceiling brought in, Al-Jumu'ah and Al-Munafiqun once the page marker
landed, and now Al-Balad and Al-Bayyina. Eighteen of them are registered per file with a SHA-1 in
`approved-sources.json`; `bundled_copy.paths` lists thirty-eight files.

Not filmable, and why: Al-Baqarah at 8711 s is a registered whole-surah source and not a candidate at any
ceiling we would set; chapters 3 and 8-32 are the ones the reciter states in writing that he is
re-recording for mistakes; and that is the whole of the exclusion now. Every chapter in the CC0 set under
300 seconds is in the bundle.
