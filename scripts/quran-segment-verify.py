"""Does each cut actually contain the ayah it is named for?

The alignment gate scores how much of a CHAPTER's text was heard, which says nothing about where a cut lands. This
test listens to each segment on its own and requires the words it hears to be that ayah's words, in order. A surah
is either wholly verified or it does not ship: one failing segment refuses the whole chapter.

The rule for a pass, and why each part is there:
- every mushaf word of the ayah must be heard, in order (a subsequence match) - a cut that clips the opening or the
  ending fails here, which is the failure a boundary error produces;
- the heard text may not contain more than a small number of words that are not in the ayah, so a cut that runs
  into the next verse fails too;
- the ayah text is compared without diacritics, because ASR output is unvocalised while the mushaf is vocalised.
"""
import json
import os
import re
import subprocess
import sys
import unicodedata
from difflib import SequenceMatcher

SR = 16000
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
    """ASR writes what it heard, not what is written: خوف comes back as خور and من جوع as ميجوع.

    A word counts as heard when it is close enough by character similarity, so the test measures whether the verse
    is in the cut rather than whether whisper can spell.
    """
    if a == b:
        return True
    if abs(len(a) - len(b)) > 3:
        return False
    return SequenceMatcher(None, a, b).ratio() >= floor


def in_order(needle, haystack, floor=0.75):
    """Every word of `needle` appears in `haystack`, in order, allowing a near-miss per word."""
    index = 0
    for word in needle:
        while index < len(haystack) and not similar(word, haystack[index], floor):
            index += 1
        if index == len(haystack):
            return False
        index += 1
    return True


def transcribe(path, model):
    segments, _ = model.transcribe(path, language='ar', word_timestamps=False, vad_filter=False)
    return ' '.join(segment.text.strip() for segment in segments)


def main():
    surah = int(sys.argv[1])
    timings_path = sys.argv[2]
    mushaf_path = '/downloads/zikr/public/quran/mushaf-hafs.json'
    audio = f'/downloads/zikr/public/audio/quran/{surah:03d}.mp3'
    out_dir = f'/downloads/per-ayah-proof/segments-{surah:03d}'
    os.makedirs(out_dir, exist_ok=True)

    timings = json.load(open(timings_path))
    mushaf = json.load(open(mushaf_path))
    verses = {r['ayah_number']: r['text_uthmani'] for r in mushaf if r['surah_id'] == surah}

    from faster_whisper import WhisperModel
    model = WhisperModel(os.environ.get('WHISPER_MODEL', 'small'), device='cpu', compute_type='int8')

    failures = []
    print(f'surah {surah}: {len(timings)} segments')
    for timing in timings:
        ayah = timing['ayahNumber']
        start = timing['startMs'] / 1000
        seconds = (timing['endMs'] - timing['startMs']) / 1000
        cut = f"{out_dir}/{surah:03d}-{ayah:03d}.mp3"
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-ss', f'{start:.3f}', '-t', f'{seconds:.3f}',
                        '-i', audio, '-c:a', 'libmp3lame', '-q:a', '2', cut], check=True)
        heard = transcribe(cut, model)
        heard_words = words(heard)
        ayah_words = words(verses[ayah])
        ordered = in_order(ayah_words, heard_words)
        matched = [w for w in ayah_words if any(similar(w, h) for h in heard_words)]
        coverage = len(set(matched)) / max(1, len(set(ayah_words)))
        extra = len([w for w in heard_words if not any(similar(w, a) for a in ayah_words)])
        ratio = SequenceMatcher(None, ' '.join(ayah_words), ' '.join(heard_words)).ratio()
        ok = ordered and coverage >= 0.8 and extra <= max(2, len(ayah_words) // 4)
        if not ok:
            failures.append((ayah, ordered, round(coverage, 2), extra, heard))
        print(f"  {ayah:3} {'PASS' if ok else 'FAIL'}  in-order={ordered} coverage={coverage:.2f} extra={extra} ratio={ratio:.2f}  heard: {heard[:70]}")

    print()
    if failures:
        print(f'REFUSED: surah {surah} fails on {len(failures)} of {len(timings)} segments')
        for ayah, ordered, coverage, extra, heard in failures:
            print(f'  ayah {ayah}: in-order={ordered} coverage={coverage} extra={extra} heard: {heard[:90]}')
        sys.exit(1)
    print(f'VERIFIED: every one of {len(timings)} segments carries its own ayah')


main()
