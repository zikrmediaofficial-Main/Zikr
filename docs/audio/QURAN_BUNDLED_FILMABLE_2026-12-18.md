# The filmable set at the 300-second ceiling: thirteen chapters more

`QURAN_MAX_VIDEO_SECONDS` is 300 on main (#954), chosen from this set's own measured durations rather
than a round number. This commit is the other half of that decision: the chapters that were fetched,
verified and vendored during the day become the list the slot films from.

## What is filmable now

Thirty-four chapters, up from twenty-one. The thirteen added here, with the duration measured from the
committed file:

| Chapter | Seconds | Ayahs | Registered in |
|---|---|---|---|
| 75 Al-Qiyama | 291.004 | 40 | `QURAN_BUNDLED_BATCH_2_2026-12-18.md` |
| 80 Abasa | 246.753 | 42 | batch two |
| 81 At-Takwir | 195.161 | 29 | batch two |
| 82 Al-Infitar | 146.359 | 19 | batch one |
| 84 Al-Inshiqaq | 200.908 | 25 | batch two |
| 85 Al-Burooj | 174.576 | 22 | batch two |
| 86 At-Tariq | 117.055 | 17 | batch one |
| 87 Al-A'la | 126.198 | 19 | batch one |
| 88 Al-Ghashiyah | 157.858 | 26 | batch three |
| 89 Al-Fajr | 239.935 | 30 | batch three |
| 91 Ash-Shams | 108.904 | 15 | batch one |
| 92 Al-Layl | 147.827 | 21 | batch four |
| 96 Al-Alaq | 125.858 | 19 | batch one |

Every one is the self-CC0 dedication on its own Commons page, with `AttributionRequired` false, the
reciter named, and a download that matched the page's own SHA-1 and byte count. Every one is registered
per file in `approved-sources.json` under `whole_surah_files`, with its upload log, its source peak, its
post-gain and its delivered true peak.

## The two that are vendored and are still not filmable, and the reason

Al-Jumu'ah 62 and Al-Munafiqun 63 are in the repository, registered and under the ceiling, and they are
**not** in the filmable list. The reason was measured on the page plan the renderer draws, not assumed.

A page is 26 characters a line and 3 lines. Al-Jumu'ah's fifth ayah is 221 characters, so it takes four
pages. The plan for it is:

```
7   مَثَلُ ٱلَّذِينَ | حُمِّلُوا۟ ٱلتَّوْرَىٰةَ | ثُمَّ لَمْ يَحْمِلُوهَا
8   كَمَثَلِ ٱلْحِمَارِ | يَحْمِلُ أَسْفَارًۢا ۚ | بِئْسَ مَثَلُ ٱلْقَوْمِ
9   ٱلَّذِينَ كَذَّبُوا۟ | بِـَٔايَٰتِ ٱللَّهِ ۚ | وَٱللَّهُ لَا يَهْدِى
10  ٱلْقَوْمَ ٱلظَّٰلِمِينَ
```

Two things are true of that. The breaks are clean: every page ends between two words, never inside one.
And the continuation carries nothing: page 10 is the last line of ayah 5 and no mark on it says which
ayah it belongs to, because the film draws no ayah marker on any page. A reader sees a page that looks
like the start of a new verse and is the tail of the old one.

The condition for allowing a split was both: a word boundary and a marked continuation. The first holds
and the second does not, so both chapters stay out. The guard in
`scripts/tests/quran-ayah-pages.test.ts` is therefore still absolute, and its comment now carries this
measurement so the next person does not have to rediscover why.

Either of two changes would let them in, and both need a rendered frame to judge:

- an ayah marker on a page that continues an ayah, which is the smaller change and the one that matches
  how a mushaf reads;
- a wider page composition for chapters with long ayahs. At 26 characters a line it would take nine
  lines to hold 221 characters whole, which is a layout change rather than a parameter.

## What else is deliberately not filmable

- **Al-Baqarah 2** at 8711 s is a registered whole-surah source and is not a candidate at any ceiling we
  would set. Two and a half hours is a different product, not a longer film.
- **Chapters 3 and 8-32** stay out for the reason the register already records: the reciter states in
  writing that he is re-recording them for mistakes, and a film carrying a disowned recitation is a
  defect in a religious product.
- **Al-Balad 90 and Al-Bayyina 98** are under the ceiling and are not here, because their recordings
  were never fetched: Wikimedia's upload host rate-limited this sandbox to roughly one file per window.
  There is no file to film, so there is no entry.

## Runway

Thirty-four whole-chapter films at two a day is seventeen days, and the window path adds more on top for
the fourteen chapters that have measured boundaries. The Friday slot is the one place this does not
reach: it asks for Al-Jumu'ah by name and Al-Jumu'ah is one of the two held back by the page rule, so it
stays empty until that rule is answered.
