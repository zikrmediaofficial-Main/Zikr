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

`recitation/gate.py` refuses any film that needs recitation until an approved source exists.
`recitation/approved-sources.json` is empty on purpose: until a source is chosen, the committed
copy builds only the episodes that carry no recitation. Editing a builder cannot widen that, by
design.

## The manifests

A manifest is the film: scenes, timings, and the narration strings. `manifests/badr-manifest-v4.json`
carries its seven narration strings and `manifests/nuh.json` its nine, so the manifests are the
durable record of the words even if the audio is ever lost. The `out` path in a manifest points
at the machine the film was built on; set it to wherever the film should land.
