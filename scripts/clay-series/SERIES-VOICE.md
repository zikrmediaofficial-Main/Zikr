# The series voice

The narrator for «أنبياء الله» and «الغزوات» is one voice, and this file is the record of it. It exists
because the record kept getting lost: episode 1's voice was gone before episode 2 was made, and on
18 December صالح and إبراهيم were generated with `Achird` while لوط and إسماعيل were generated with
`Sadaltager` because nobody consulted anything. A record that is consulted by whoever remembers to
consult it is not a control, so the build now reads this file and refuses narration that declares a
different voice or different instructions.

```json
{
  "voice": "Achird",
  "tool": "tools speak",
  "profile": "male, Google profile Friendly",
  "language": "Modern Standard Arabic",
  "instructions": "Warm storyteller for children, unhurried and clear in Modern Standard Arabic: gentle wonder in the descriptions, a soft hush at the disobedience, relief at the repentance. Respectful and calm, never preachy and never hyped.",
  "instructions_sha256": "5a087b9624b3ad354309510f4d0051ca12f43746c1f693491f2e8712278384a7"
}
```

The instructions string is the one given in the owner's instruction of 15 December 2026, relayed to this
lane by the main agent that day. The original message is **not recoverable in this session**, so this is
weaker provenance than a quoted message id and should be read as weaker rather than borrowing the shape
of one. What corroborates it: the same string has been used unchanged for every episode built since, and
آدم's own audio was transcribed against its script, so the instruction demonstrably governed the work even
though the message itself is gone.

The hash is of that string exactly: any edit to the wording is a different voice and the build says so.

## The shape every narration line has

- `tools speak`, voice `Achird`, the instructions above, Modern Standard Arabic.
- **24 kHz mono pcm_s16le WAV**, one file per narration segment, named `narr-01.wav` … in segment order.
  The build resamples internally, so the lines are delivered at the rate the tool emits and not
  resampled by hand.
- Natural level, no clipping. The build applies a highpass at 70 Hz and `loudnorm -16/-1.5` per line,
  then holds the film's own ceiling at -1.0 dBFS true peak and measures it after the pass.

## What the narration directory must declare

A directory of wavs is not evidence of who spoke them. Beside `narr-sha256.json`, every narration
directory carries `narr-voice.json`:

```json
{
  "voice": "Achird",
  "instructions_sha256": "5a087b9624b3ad354309510f4d0051ca12f43746c1f693491f2e8712278384a7",
  "declared_by": "main, message of 20 December 2026",
  "generated_at": "2026-12-20"
}
```

`declared_by` names where the claim came from, because the claim is a person's, not the build's. The
build compares `voice` and `instructions_sha256` against this record and refuses a mismatch by name,
the same way it refuses a wav whose hash is not the one the sidecar records.

## The episodes as built, and the one that is being fixed

| episode | voice | state |
|---|---|---|
| آدم (3) | Achird | built 15 December under that instruction, before this record existed |
| نوح (2) | Achird | built and published 19 December |
| صالح (5) | Achird | built, queued for 21 December |
| إبراهيم (6) | Achird | built, queued for 24 December |
| بدر (الغزوات ١) | Achird | rebuilt 19 December after the v2 film was found carrying نوح's narration |
| لوط (7) | Sadaltager | **wrong voice**; being re-recorded with Achird before its 28 December slot |
| إسماعيل (8) | Sadaltager | **wrong voice**; being re-recorded with Achird before its 31 December slot |
| يعقوب (9) | — | script written, narration not yet made |

The two Sadaltager sets are the reason this file exists. They were made a minute after a set in the
right voice, by the same hands, because the voice was in someone's memory rather than in a file the
build could read.
