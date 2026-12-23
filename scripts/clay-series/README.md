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

## The series voice

`SERIES-VOICE.md` is the record of the narrator: the voice, the instructions string verbatim, and the
hash of that string. The build reads it, compares it to `narr-voice.json` in the narration directory,
and refuses a mismatch by name. A directory of wavs does not say who spoke them, and the wrong narrator
sounds exactly like the right one until someone hears the series and notices the man changed - which is
what happened on 18 December, when لوط and إسماعيل were generated with `Sadaltager` minutes after صالح
and إبراهيم were generated with `Achird`. A record consulted by whoever remembers to consult it is not
a control; this one is read by `check_voice()` on every build.

## The manifests

A manifest is the film: scenes, timings, and the narration strings. `manifests/badr-manifest-v4.json`
carries its seven narration strings and `manifests/nuh.json` its nine, so the manifests are the
durable record of the words even if the audio is ever lost. The `out` path in a manifest points
at the machine the film was built on; set it to wherever the film should land.

## Before a film is placed: the delivered-file gate

`verify_delivered.py` refuses a film whose captions do not match the timeline it was built from.
It takes three frames from the artefact that will actually publish - the Cloudinary URL, not the
local file - one per third, and for each one renders the caption the ASS file says belongs at that
second, on black, with the same style, then compares the two at pixels.

The expectation never comes from the film. A frame checked against another frame of the same film
cannot see an error both frames share, which is why a build that burned its captions one piece too
early looks correct in every still and fails here.

```
python3 scripts/clay-series/verify_delivered.py \
  --source https://res.cloudinary.com/<cloud>/video/upload/.../ep.mp4 \
  --captions /tmp/ep/work-<id>/captions.ass --out-dir /tmp/gate-<id> \
  --expect-bytes <bytes> --expect-sha256 <hash>
```

Exit 0 places, exit 1 refuses. The bytes and the hash are asserted before a frame is looked at,
because a film whose last quarter never arrived has every caption in its first three quarters present
and correct. It prints, per third, the timeline's words beside the verdict, the similarity, and a
side-by-side crop so a refusal can be read by eye.

**Proving the gate still refuses.** Shift the captions and run it again; it must refuse. On
2026-12-18 the same film with its captions eight seconds late scored 0.11-0.26 against a 0.70
threshold, while the correct film scored 0.87-0.99. A gate that has only ever passed has not been
tested.

## Building a long film on a small box

`piece_seconds` in the manifest splits the encode into pieces of that length, each with its own
caption file written beside the film as `captions-piece-NN.ass` and a printed line saying what it
kept and dropped - `captions for the piece at 120.00s: kept 18 dropped 8`. A person can read that
file and check it; a `setpts` chain only the encoder can explain is not auditable.

`build_ep-7d54a20d.py <manifest> piece <n>` and `<manifest> join` build and assemble the film one
piece per call, so a film longer than one call can still be built, and a piece whose duration is not
its window stops the build rather than being reused. `mark_chunk.py <src> <wins.json> <index>` does
the same for the mark pass: the mark is static inside a window, so a window is cut into sub-pieces
that each fit a call, and the window is only written once every sub-piece is there.

`gap_after: "narration"` in a manifest puts the half-second gap after a spoken line and none between
two verse windows. That is how the 15 December آدم build was cut, and its own segment durations prove
it: its shot with three windows is exactly 8.33 + 5.61 + 12.00. Leave it out for the older behaviour.

## Resuming a build without inheriting yesterday's text

A film can be built in pieces when it is too long for one call, and a piece that already exists looks
like work saved. It is only saved if everything that determines it is cached with it. A piece is
picture **and** captions, and on 20 December a resumable build reused five pieces by length alone and
kept their caption files from the previous day, so the film carried one day's pictures and another
day's rule card. Nothing failed: the join was clean and the durations matched.

The rule: hash the caption this run would write, stamp that hash beside the piece
(`piece-NN.caption.sha256`), and reuse the piece only when the stamp matches. A cache keyed on "is the
input newer than the output" is not a cache when the input is regenerated every run - it is a loop
that re-encodes forever and looks like it is working, which is what the first attempt at this did.

Compare artefacts **within one build**, not against the wall clock across builds: every caption file
should predate the piece it belongs to, and every piece should fall inside the same run. That is the
comparison that showed بدر to be clean.

## The audio ceiling: measure after, and limit when loudnorm misses

The rule is -1.0 dBFS true peak, and a film that lands exactly on it passes. The way to reach it is
not "run loudnorm and trust its -1.5 target": on 2026-12-18 آدم came out of the builder at **+0.4 dBFS**,
and loudnorm's own pass brought it only to **-0.4** - still over the ceiling, because the target it
aims at is not the peak the film ends up with.

So the step is two measurements, not one: encode, measure true peak with `ebur128=peak=true`, and when
loudnorm misses, apply a gain reduction with a limiter at the target and measure again. On آدم that was
`-af "volume=-1.5dB,alimiter=limit=0.79:level=disabled"` with `-c:v copy`, which landed at **-2.0 dBFS**
without touching a frame. The other five films measured -2.9 to -3.0 because loudnorm worked on them;
the next film that defeats it will defeat it in a way nobody predicts, so the measurement is the rule
and the filter is only how it was met.

## Are the assets there? Ask the manifest

`check_assets.py <manifest>` reads the manifest's `assets` block - the script, every still, every
narration file, each with its sha256 - and answers two questions separately: **MISSING** is a file that
is not there, which is a loss; **CHANGED** is a file that is not the one the manifest recorded, which is
a regeneration that was not written back into the record. It exits non-zero on either, so a person and
a pipeline get the same answer. `--record` writes the current hashes into the manifest.

It exists because آدم's narration set and seven stills could not be found on 18 December, four days
after the script was approved, and nothing noticed until somebody sat down to assemble the film.

## Where a finished film goes: the upload handoff

A build box does not have a GitHub credential, and it should not be given one. Three films this week
ended finished and blocked because the last step - putting the file into the release - needed a token
that lived in another box: آدم, إسماعيل and يعقوب. This section is the convention that stops that
being rediscovered every time.

**The build's last step is not the upload. It is the handoff file.** A build that has a film it will
not itself publish writes `<film>.upload.json` beside the film, with the facts the uploader needs and
nothing it has to decide:

```json
{
  "film": "/tmp/ep/yaqub-episode-v1-peak.mp4",
  "bytes": 43439745,
  "sha256": "e95c934473980ff04d56feeae8c381629aa1d76d06d7bc6e7123ad09ba3193f2",
  "duration_seconds": 284.75,
  "asset_name": "yaqub-ep4-e95c9344.mp4",
  "release_tag": "media-archive-2026-12-20",
  "series": "yaqub",
  "episode": 4
}
```

The asset name is `<series>-ep<N>-<first eight of the film sha256>.mp4`, and it is the name the
publish row's `video_url` will point at, so a different name is a dead link that only fails at
playback. Check it against the release before uploading rather than after: the archive already holds
`adam-ep1-cards-8d4287fa.mp4`, `ismail-ep8-a4e7ee88.mp4`, `nuh-ep2-1333ecf7.mp4`,
`ibrahim-ep6-6b823a9f.mp4` and `saleh-ep5-0b9514b0.mp4` in exactly that shape.

**Whoever holds the token does three things and decides nothing:** join and hash the parts, upload the
asset under the name in the handoff file, then download it again from the release URL and hash that.
The hash is the proof; a 200 on the asset URL is not. يعقوب went up that way on 21 December: joined
43,439,745 bytes with sha256 `e95c9344...`, uploaded, re-downloaded, `cmp` byte-identical, and
`ffprobe` confirming h264 1080x1920, aac mono 48 kHz, 284.750s.

A film is not placed until that hash matches. A film whose hash does not match is not the film that
was verified at the frame, whatever its size says.

**Why a file and not a token.** Handing the build box a credential buys one step and creates a
permanent second writer to the repository, which is the thing that has already cost this project two
credential rotations in a day. The handoff file costs one step and no new secret, and it leaves a
record beside the film of exactly what was built, which the upload can be checked against later.

## The same handoff for code: a lane that cannot push

A lane that can build and test but cannot push ends the same way a film does: work finished, waiting on a credential in another box. Twice on 21 December - the clay lane's films and the taxi lane's patch - and both times the last step was a person relaying a file.

So the same convention applies to a change: **the lane that cannot push writes `<branch>.handoff/` beside its work**, with four files and nothing to decide.

```
<branch>.handoff/
  change.patch      the commit, `git format-patch` output, rebased onto the base it names
  branch.txt        the branch name to push it as, one line
  base.txt          the sha it was rebased onto, one line
  body.md           the pull request body, written
```

Landing it is then one command each, and no judgement:

```
git checkout -b "$(cat branch.txt)" "$(cat base.txt)"
git am change.patch
git push origin "$(cat branch.txt)"
# create-pull-request base=main head="$(cat branch.txt)" body=body.md
```

**The base is named, not assumed.** `base.txt` is the sha the patch was rebased onto and re-tested against, so the person landing it can see whether main has moved since and re-run the tests rather than discovering it after the merge.

**The body is written by the lane, not by the relay.** A body written at the point of the work carries what the lane measured and what it could not: on 21 December the taxi patch's own body records that the 50 s hold drove 44.9 m, so its density answer holds and its "0 after twenty seconds" comparison does not. That distinction survives only if the person who measured it writes it down.

A patch whose context belongs to a file that is not in the repository cannot be landed or reviewed - check the patch applies to the named base before writing the handoff, because a handoff that does not apply is a second round trip.
