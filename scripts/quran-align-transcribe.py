#!/usr/bin/env python3
"""Transcribe a chapter recording into the word timings the ayah aligner reads.

The ayah timings are not transcribed by hand and not guessed: `scripts/quran-ayah-timings-report.ts`
takes a directory of these dumps, runs the alignment gate and the splitter over them, and prints the
timings plus every chapter it refused and why. This is the step before it, and it existed only as a
manual run on 18 December - which is why the dumps were lost when the machine changed and 24 bundled
chapters have had no timings since.

    python3 scripts/quran-align-transcribe.py public/audio/quran /tmp/quran-dumps 114 112 108

Output is one `<NNN>.json` per chapter: `[{"startSeconds": .., "endSeconds": .., "text": ..}]`, which is
the shape `quran-ayah-timings-report.ts` reads. Words are emitted in order and never merged: the
aligner decides where an ayah ends, and it can only do that from the words it is given.

faster-whisper rather than openai-whisper because it runs on the CPU without torch: the whole suite of
24 chapters is about an hour of audio and this box has two gigabytes of memory.
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path


def transcribe(model, audio_path: Path) -> list[dict]:
    segments, _info = model.transcribe(
        str(audio_path),
        language="ar",
        task="transcribe",
        word_timestamps=True,
        vad_filter=False,
        condition_on_previous_text=False,
        beam_size=5,
    )
    words: list[dict] = []
    for segment in segments:
        for word in segment.words or []:
            text = (word.word or "").strip()
            if not text:
                continue
            words.append(
                {
                    "startSeconds": round(float(word.start), 3),
                    "endSeconds": round(float(word.end), 3),
                    "text": text,
                }
            )
    return words


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("audio_dir", help="directory holding NNN.mp3 chapter recordings")
    parser.add_argument("out_dir", help="directory to write NNN.json word timings into")
    parser.add_argument("chapters", nargs="+", type=int, help="surah ids to transcribe")
    parser.add_argument("--model", default="small", help="whisper model size (default: small)")
    args = parser.parse_args()

    from faster_whisper import WhisperModel

    audio_dir = Path(args.audio_dir)
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    started = time.time()
    model = WhisperModel(args.model, device="cpu", compute_type="int8")

    for surah_id in args.chapters:
        audio_path = audio_dir / f"{surah_id:03d}.mp3"
        if not audio_path.exists():
            print(f"{surah_id:03d}  MISSING {audio_path}", file=sys.stderr)
            continue
        chapter_started = time.time()
        words = transcribe(model, audio_path)
        out_path = out_dir / f"{surah_id:03d}.json"
        out_path.write_text(json.dumps(words, ensure_ascii=False), encoding="utf-8")
        print(
            f"{surah_id:03d}  {len(words)} words in {time.time() - chapter_started:.1f}s -> {out_path}",
            flush=True,
        )

    print(f"done in {time.time() - started:.1f}s", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
