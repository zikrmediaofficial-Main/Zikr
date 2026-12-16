# Clay series pipeline

The source of the clay series: two episode builders, the film marking pass, the recitation
gate, and the manifests that define each film.

This is committed as source, not as something CI runs. Nothing in this directory is part of
the test suite or the deploy, and it should not be added to either.

## What a build needs

- **ffmpeg** built with `libass`, `libfribidi`, `libharfbuzz` and `libx264`. The stock ffmpeg
  from most distributions lacks the subtitle stack and the Arabic shaping that libass needs, so
  a plain install will produce films with unshaped or missing Arabic.
- **Noto Naskh Arabic** and **Noto Kufi Arabic** installed system-wide. libass resolves fonts by
  family name, so a font that lives only in the repository will not be found.
- **python3 with numpy**.
- A **writable work directory**. Builders write intermediates there and expect to find the marks
  in it.

## Layout

```
build_ep_ab.py            episode builder, A/B narration variant
build_ep-7d54a20d.py      episode builder, fixed narration variant
mark_film.py              mark and end card pass over a finished film
recitation/gate.py        refuses a film that needs recitation with no approved source
recitation/approved-sources.json   the sources a build may use; empty on purpose
recitation/test_gate.py   tests for the gate
assets/                   the four marks the marking pass uses
manifests/                one file per film: scenes, timings, and the narration strings
```

The marks live in `assets/` in the repository, but `mark_film.py` reads them from
`/tmp/ep/assets/`. Copy them into the work directory before running a build.

`build.py` and `build2.py` are legacy and are deliberately not here.

## Recitation

`recitation/gate.py` refuses any film that needs recitation until an approved source exists, and
`recitation/approved-sources.json` is the list it reads. Editing a builder cannot widen that, by
design.

**What you may cut to, as of 2026-12-15.** One source is approved:

| | |
|---|---|
| Reciter | Aaqib Azeez (عاقب عزيز) |
| Licence | CC0 1.0, a worldwide waiver, commercial use included |
| Usable chapters | **1-2, 4-7, 33-66, 68-114** |
| Not usable | **3, 8-32, 67** (excluded for tajweed: he states in writing that these are being re-recorded) and **28** (no recording) |
| Source page | https://commons.wikimedia.org/wiki/Category:Recitations_of_the_Qur%27an_by_Aaqib_Azeez |

So before you choose verses for a film, check the chapter. A film that recites هود (11),
العنكبوت (29) or any other chapter in 8-32 has no approved recording to cut to, whatever the
episode is about, and it will not build. That is why بدر (3, 8) and يونس (21) are held, and why
نوح, whose verses are 71, 11 and 29, cannot use this source either.

The gate refuses those chapters itself — they are listed as `missing_chapters` in the approved
file — and the builder writes the chapters it actually recites to `<film>.recitation.json` beside
the output, so the queue row can carry them and the publish gate can check the same band.

Every field in the approved list cites its evidence. The decisions, and the sources that were
considered and rejected with the reason for each, are in
`docs/audio/RECITATION_RIGHTS_RECORD_2026-12-12.md`. Read that before proposing a new reciter.

## The manifests

A manifest is the film: scenes, timings, and the narration strings. `manifests/badr-manifest-v4.json`
carries its seven narration strings and `manifests/nuh.json` its nine, so the manifests are the
durable record of the words even if the audio is ever lost. The `out` path in a manifest points
at the machine the film was built on; set it to wherever the film should land.
