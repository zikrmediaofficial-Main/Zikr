"""Whole-file transcription, then a check of the boundaries rather than of each segment's recall.

WHY WHOLE-FILE: transcribing a two-second clip is the weakest use of an ASR - it has no context and drops the
opening word, which is exactly the shape of the first per-segment failures (فليعبدوا missing from Quraysh 3,
لايلاف from Quraysh 1). One pass over the file gives the model the context and produces word timings, and the
question becomes the one worth asking: at each boundary we hold, is the first word heard after it the first word
of the ayah that should start there?

WHAT IS MEANINGFUL IN THE OUTPUT: the `after` column and its verdict. The `before` column is not: with a 1.6s
window it is usually empty because the previous word ended earlier, so it reports False on boundaries that are
right. It is printed for inspection, not as a criterion.

THE COVERAGE LINE IS NOT A GATE: whisper's Arabic orthography differs from the mushaf's (لايلاف comes back as
لإله), so a word-identity coverage number lands near 20% on a perfect transcript. Compare WORD COUNTS instead:
Quraysh 106 is 21 mushaf words and 22 heard, Hud 105 is 27 and 26 - one token apart either way, which is a split
or a merge, not a missing verse.

MEASURED: on 105, whose boundaries we trust, all four boundaries start on the correct first word (ألم / وأرسل /
ترميهم / فجعلهم). On 106, two of three did, and the third was one word late - whisper put فليعبدوا at the end of
ayah 2 - and moving that boundary to whisper's own start for the word (21.46s) made it three of three.
"""
import json
import os
import re
import subprocess
import sys
import unicodedata
from difflib import SequenceMatcher

MARKS = re.compile(r'[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\uFEFF\u200B-\u200F\u0640]')


def norm(text):
    text = unicodedata.normalize('NFC', str(text or ''))
    text = MARKS.sub('', text)
    text = re.sub(r'[إأآٱ]', 'ا', text)
    text = re.sub(r'[ىی]', 'ي', text)
    text = re.sub(r'ة', 'ه', text)
    text = re.sub(r'[^\w\s]', ' ', text)
    return re.sub(r'\s+', ' ', text).strip()


def words(text):
    return [w for w in norm(text).split(' ') if w]


def similar(a, b, floor=0.75):
    """Close enough by spelling, or one contains the other at its start.

    The second clause is what handles a merged token: whisper writes "ألم تر" as "ألمت ركي", so the heard word
    STARTS with the mushaf word and continues into the next one. Without it a correct boundary reads as a miss.
    """
    if a == b:
        return True
    if b.startswith(a) or a.startswith(b):
        return True
    if abs(len(a) - len(b)) > 3:
        return False
    return SequenceMatcher(None, a, b).ratio() >= floor


def heard_words(dump_path):
    return [(w['startSeconds'], w['text']) for w in json.load(open(dump_path))]


def mushaf_words(surah):
    rows = [r for r in json.load(open('/downloads/zikr/public/quran/mushaf-hafs.json')) if r['surah_id'] == surah]
    rows.sort(key=lambda r: r['ayah_number'])
    return {r['ayah_number']: words(r['text_uthmani']) for r in rows}


def coverage(mushaf, heard):
    """How much of the surah's text the transcript accounts for, in order, allowing a near-miss per word."""
    index = 0
    matched = 0
    total = 0
    for ayah in sorted(mushaf):
        for word in mushaf[ayah]:
            total += 1
            while index < len(heard) and not similar(word, heard[index][1]):
                index += 1
            if index < len(heard):
                matched += 1
                index += 1
    return matched, total


def at_boundaries(mushaf, heard, timings):
    """For each boundary, the words heard in the 1.2s either side, against the ayah they should belong to."""
    rows = []
    for timing in timings[1:]:
        start = timing['startMs'] / 1000
        before = [w for w in heard if start - 1.6 <= w[0] < start]
        after = [w for w in heard if start <= w[0] < start + 1.6]
        ayah = timing['ayahNumber']
        previous = ayah - 1
        first_words = mushaf.get(ayah, [])[:3]
        last_words = mushaf.get(previous, [])[-2:]
        before_ok = any(similar(w, h) for w in last_words for _, h in before) if last_words else None
        after_ok = any(similar(w, h) for w in first_words for _, h in after) if first_words else None
        rows.append({
            'boundary_seconds': round(start, 2),
            'ayah_starting': ayah,
            'heard_before': ' '.join(h for _, h in before),
            'heard_after': ' '.join(h for _, h in after),
            'before_matches_previous_ayah': before_ok,
            'after_matches_this_ayah': after_ok,
        })
    return rows


def main():
    surah = int(sys.argv[1])
    dump = sys.argv[2]
    timings_path = sys.argv[3] if len(sys.argv) > 3 else None
    mushaf = mushaf_words(surah)
    heard = heard_words(dump)
    matched, total = coverage(mushaf, heard)
    print(f'surah {surah}: transcript covers {matched}/{total} of the surah words ({100*matched/total:.0f}%) from {len(heard)} heard words')
    if timings_path:
        timings = json.load(open(timings_path))
        for row in at_boundaries(mushaf, heard, timings):
            print(f"  at {row['boundary_seconds']:>6}s (ayah {row['ayah_starting']} starts): "
                  f"before [{row['heard_before']}] -> previous ayah {row['before_matches_previous_ayah']} | "
                  f"after [{row['heard_after']}] -> this ayah {row['after_matches_this_ayah']}")


main()
