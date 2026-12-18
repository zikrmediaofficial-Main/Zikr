"""Does every cut start on its own ayah's first word, and does the whole file say the whole surah?

TWO FAILURES, TWO CHECKS. They catch different things and neither one alone is enough:

- DISPLACEMENT: a boundary sits one word early or late, so an ayah borrows its neighbour's opening word. The check
  is positional: at each boundary, the first word heard after it must be the first word of the ayah that should
  start there. This is what caught Quraysh 106, where the recording heard فليعبدوا at 21.46s while our boundary sat
  at 22.86s, so ayah 2 ended with ayah 3's opening word.
- ABSENCE: a verse is missing from the transcript altogether. A positional check cannot see this, because every
  boundary it inspects can be right about the word it finds while an entire ayah went unheard. So the whole mushaf
  text of the surah is compared with the whole transcript, character by character with the spaces removed, and any
  run of two or more consecutive mushaf words that the transcript does not contain refuses the surah.

WHY CHARACTERS AND NOT WORDS. The first version aligned word to word and refused Hud 105, whose boundaries we
trust. The transcript is «المت ركي ففعل» for «الم تر كيف فعل»: the words are mangled but the characters are all
there, and a word-level matcher reads that as a missing phrase. Whisper splits and merges tokens; it does not
usually lose characters. Removing spaces makes the comparison insensitive to where it chose to put them, so a gap
in the character match means text really is absent rather than differently tokenised.

WHY THE WHOLE FILE AND NOT EACH SEGMENT. Transcribing a two-second clip is the weakest use of an ASR: it has no
context and it loses the opening word. Requiring each segment to carry its own ayah refused Quraysh 106 on four of
four segments while the audio was correct - the missing words were فليعبدوا and لايلاف, both the first word of
their clip. A guard that refuses correct work gets switched off, which is worse than no guard. One pass over the
file gives the model context and word timings, and the question becomes the one worth asking. Per-segment
transcription stays here as an advisory line, never as a refusal.

THE FUZZY MATCH IS BOUNDED BY AN EXACT CHECK ELSEWHERE. ASR writes what it heard, not what is written: whisper
returns لإله for لايلاف and ميجوع for من جوع. So this comparison has to be tolerant, and a tolerant matcher will
also tolerate a small real error. That is safe only because the CARD text is checked exactly against
public/quran/mushaf-hafs.json by the auto-approval verse gate (content.autoApprovalVerseCheck, commit on the
verse-gate-producer branch). This gate answers "is the audio cut in the right place"; that one answers "is the
text on the card the mushaf". Neither substitutes for the other.

WHAT THIS DOES NOT ESTABLISH.
- It is measured on 4- and 5-ayah surahs plus one long one; a small model's word timings are exactly where length
  would hurt, so the long-surah run is the test of that, not this docstring's promise.
- A boundary that is wrong but lands on a word that is identical at both ends of the join cannot be seen from the
  words alone. Nothing in the audio is being checked against a known-good reference here, only against the text.
- The per-word coverage percentage is NOT a gate and must not be read as a score: the orthography gap puts it near
  20% on a perfect transcript. The alignment gaps and the boundary column are the results.

usage: python3 scripts/quran-boundary-gate.py <surah> <dump.json> <timings.json>
  dump.json    whole-file word timings: [{"startSeconds": 0.12, "endSeconds": 0.51, "text": "..."}]
  timings.json [{"ayahNumber": 1, "startMs": 0, "endMs": 11190}, ...]
exit 0 = passed, 1 = refused (the reason is printed on the boundary table or the gap list)
"""
import json
import re
import sys
import unicodedata
from difflib import SequenceMatcher

MUSHAF = '/downloads/zikr/public/quran/mushaf-hafs.json'
MARKS = re.compile(r'[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\uFEFF\u200B-\u200F\u0640]')
BOUNDARY_TOLERANCE_S = 0.30
BEFORE_TOLERANCE_S = 0.05
SIMILARITY_FLOOR = 0.72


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


def has_arabic_letters(text):
    """Whether a transcript token contains a letter at all: «12» and «٣» do not, «الحمد» does."""
    return any('\u0621' <= char <= '\u064a' for char in norm(text))


def similar(a, b, floor=SIMILARITY_FLOOR):
    if a == b:
        return True
    if abs(len(a) - len(b)) > 3:
        return False
    return SequenceMatcher(None, a, b).ratio() >= floor


def starts_with_word(expected, heard, floor=0.5):
    """Did this heard token begin the expected word?

    The boundary check asks a positional question - did the ayah start here - and it must not refuse correct work
    over spelling. Whisper runs a word into its neighbour: «فلا اقتحم» comes back as «فلقت», and the strict
    similarity test scores that 0.43 and fails a boundary that is right. So the fallback is the share of the
    expected word's letters the token contains, in order, which keeps the check on position rather than on whether
    the model can spell. It stays a gate: a token from a different word scores near zero (expected «فلا», heard
    «العقبه»: 0.2), and 106 with its original timings still fails, which is the regression test.
    """
    if similar(expected, heard, floor):
        return True
    if not expected or not heard:
        return False
    sm = SequenceMatcher(None, expected, heard, autojunk=False)
    lcs = sum(block.size for block in sm.get_matching_blocks())
    if (2.0 * lcs / (len(expected) + len(heard))) >= floor:
        return True
    # A token that swallowed the following word as well - «ما القارعة» heard as «مالقادعه» - is longer than the
    # word we are looking for, so compare against just its opening, long enough for the expected word and a little.
    head = heard[:len(expected) + 2]
    head_lcs = sum(block.size for block in SequenceMatcher(None, expected, head, autojunk=False).get_matching_blocks())
    return (2.0 * head_lcs / (len(expected) + len(head))) >= floor


def heard_map(mushaf_chars, heard_chars):
    """Per mushaf character: is it present in the transcript, in order.

    Order-preserving and space-insensitive, so «المت ركي ففعل» counts as having said «الم تر كيف فعل». A word is
    treated as heard when at least half its characters are matched; a word the model mangled beyond that is not
    silently forgiven, it shows up in the unmatched run like any other.
    """
    import difflib
    sm = difflib.SequenceMatcher(None, mushaf_chars, heard_chars, autojunk=False)
    matched = [False] * len(mushaf_chars)
    for block in sm.get_matching_blocks():
        for k in range(block.a, block.a + block.size):
            matched[k] = True
    return matched, sum(matched)


def runs(indices):
    out = []
    for k in indices:
        if out and k == out[-1][-1] + 1:
            out[-1].append(k)
        else:
            out.append([k])
    return out


def main():
    if len(sys.argv) < 4:
        print(__doc__)
        sys.exit(2)
    surah = int(sys.argv[1])
    dump = json.load(open(sys.argv[2]))
    timings = json.load(open(sys.argv[3]))
    timings = sorted(timings, key=lambda t: t['startMs'])

    rows = [r for r in json.load(open(MUSHAF)) if r['surah_id'] == surah]
    verses = {r['ayah_number']: r['text_uthmani'] for r in rows}
    mushaf_words = [(a, w) for a in sorted(verses) for w in words(verses[a])]
    heard = [(float(w['startSeconds']), float(w.get('endSeconds', w['startSeconds'])), w['text']) for w in dump]
    # A transcript carries tokens that are not words: whisper writes the verse number it has learned recitations
    # have ("12", "13") into the gaps, and Al-Fatiha 1 comes back with one before every ayah. They are not Arabic
    # and cannot start a verse, so they are dropped before anything is compared - otherwise a join looks wrong
    # because the token after it is a numeral rather than the word.
    heard = [token for token in heard if has_arabic_letters(token[2])]
    heard_norm = [words(w[2]) for w in heard]
    heard_flat = [w for chunk in heard_norm for w in chunk]

    # ---- boundary check (displacement), both halves of the join
    # The boundary tested is the NEXT ayah's cut start, not the previous ayah's cut end: the two can differ (a
    # pause between verses leaves a gap), and it is the start that decides which words the film carries. Each
    # side of the join is checked, because the two failure modes look different: a cut that starts late clips the
    # ayah's first word, and a cut that ends late carries the next ayah's first word into this one. Quraysh 106
    # with its original timings failed both halves at once, which is what a boundary one word late looks like.
    print(f'surah {surah}: {len(timings)} ayahs, {len(mushaf_words)} mushaf words, {len(heard_flat)} heard words')
    print()
    print('  boundary        at       expected first word  heard after  expected last word   heard before  verdict')
    boundary_failures = []
    for k in range(len(timings) - 1):
        boundary_s = timings[k + 1]['startMs'] / 1000.0
        this_ayah, next_ayah = timings[k]['ayahNumber'], timings[k + 1]['ayahNumber']
        first_expected = words(verses[next_ayah])[0] if words(verses[next_ayah]) else ''
        last_expected = words(verses[this_ayah])[-1] if words(verses[this_ayah]) else ''
        after = [h for h in heard if h[0] >= boundary_s - BOUNDARY_TOLERANCE_S]
        before = [h for h in heard if h[1] <= boundary_s + BEFORE_TOLERANCE_S]
        heard_after = words(after[0][2])[0] if after and words(after[0][2]) else ''
        heard_before = words(before[-1][2])[-1] if before and words(before[-1][2]) else ''
        ok_after = bool(first_expected) and starts_with_word(first_expected, heard_after)
        ok_before = bool(last_expected) and starts_with_word(last_expected, heard_before)
        ok = ok_after and ok_before
        note = ''
        if not ok:
            for cand in after[:4]:
                cw = words(cand[2])
                if cw and starts_with_word(first_expected, cw[0]):
                    note = f'  <- {first_expected} starts at {cand[0]:.2f}s (move the cut start there)'
                    break
            if not note and not ok_after:
                note = '  <- the ayah does not begin with the expected word at this cut'
            if not note and not ok_before:
                note = f'  <- the previous cut runs into the next ayah (last heard word {heard_before})'
            boundary_failures.append((k + 1, next_ayah, boundary_s, first_expected, heard_after, note))
        print(f'  {this_ayah:>3}->{next_ayah:<3} {boundary_s:8.2f}s  {first_expected:<20} {heard_after:<12} '
              f'{last_expected:<20} {heard_before:<12} {"OK" if ok else "FAIL"}{note}')

    # ---- coverage check (absence)
    chars, char_word = [], []
    for idx, (_, w) in enumerate(mushaf_words):
        chars.extend(w)
        char_word.extend([idx] * len(w))
    heard_chars = ''.join(heard_flat)
    matched, matched_chars = heard_map(''.join(chars), heard_chars)
    per_word = {}
    for k, wi in enumerate(char_word):
        tot, hit = per_word.get(wi, (0, 0))
        per_word[wi] = (tot + 1, hit + (1 if matched[k] else 0))
    unheard = [wi for wi in range(len(mushaf_words)) if per_word[wi][1] / per_word[wi][0] < 0.5]
    gap_runs = runs(unheard)
    lost = [g for g in gap_runs if len(g) >= 2]
    print()
    share = matched_chars / max(1, len(chars))
    print(f'coverage: {matched_chars} of {len(chars)} mushaf characters present in the transcript ({share:.0%}); '
          f'{len(mushaf_words) - len(unheard)} of {len(mushaf_words)} mushaf words heard; '
          f'{len(heard_flat)} heard tokens vs {len(mushaf_words)} mushaf words '
          f'({len(heard_flat) - len(mushaf_words):+d})')
    for g in gap_runs:
        ayahs = sorted({mushaf_words[k][0] for k in g})
        shown = ' '.join(mushaf_words[k][1] for k in g[:8])
        print(f'  unmatched run of {len(g)} mushaf word(s), ayah(s) {ayahs}: {shown}')

    # ---- advisory: per-segment recall, never a refusal
    print()
    print('  advisory (per-segment transcriptions; short clips lose their opening word, so this is not a gate)')
    for t in timings:
        a = t['ayahNumber']
        seg_heard = [w for h, hn in zip(heard, heard_norm)
                     if t['startMs'] / 1000.0 <= h[0] < t['endMs'] / 1000.0 for w in hn]
        mushaf_n = len(words(verses[a]))
        flag = '' if abs(len(seg_heard) - mushaf_n) <= 2 else '  <- off by more than 2'
        print(f'    ayah {a:>3}: heard {len(seg_heard):>3} words, mushaf {mushaf_n:>3}{flag}')

    print()
    refused = []
    if boundary_failures:
        refused.append(f'{len(boundary_failures)} boundary failure(s) - an ayah is carrying a neighbour\'s word')
    if lost:
        refused.append(f'{len(lost)} unmatched run(s) of 2+ mushaf words - text is missing from the transcript')
    if refused:
        print('REFUSED: surah ' + str(surah) + ': ' + '; '.join(refused))
        sys.exit(1)
    print(f'PASSED: surah {surah}, all {len(timings) - 1} boundaries start on the right word and the whole '
          f'surah text is accounted for')


main()
