#!/usr/bin/env python3
"""Prove the verse gate refuses, not only that it passes.

usage: python3 test_verse_gate.py

The gate has only ever passed the one film it was written for, and a gate that
has only ever passed has not been shown to be a gate. Each case below feeds it a
corpus and a manifest and asserts the exit code and the reason.
"""
import json
import os
import pathlib
import subprocess
import sys
import tempfile

HERE = pathlib.Path(__file__).resolve().parent
GATE = HERE / "verse_gate.py"

AYAH = "وَإِلَىٰ ثَمُودَ أَخَاهُمْ صَٰلِحًۭا ۗ قَالَ يَٰقَوْمِ ٱعْبُدُوا۟ ٱللَّهَ مَا لَكُم مِّنْ إِلَٰهٍ غَيْرُهُۥ ۖ قَدْ جَاءَتْكُم بَيِّنَةٌۭ مِّن رَّبِّكُمْ ۖ هَٰذِهِۦ نَاقَةُ ٱللَّهِ لَكُمْ ءَايَةًۭ ۖ فَذَرُوهَا تَأْكُلْ فِىٓ أَرْضِ ٱللَّهِ وَلَا تَمَسُّوهَا بِسُوٓءٍۢ فَيَأْخُذَكُمْ عَذَابٌ أَلِيمٌۭ"
PORTION = "هَٰذِهِۦ نَاقَةُ ٱللَّهِ لَكُمْ ءَايَةًۭ ۖ فَذَرُوهَا تَأْكُلْ فِىٓ أَرْضِ ٱللَّهِ وَلَا تَمَسُّوهَا بِسُوٓءٍۢ فَيَأْخُذَكُمْ عَذَابٌ أَلِيمٌۭ"

CORPUS = {"names": {"الأعراف": 7}, "ayahs": {"7:73": {"text_uthmani": AYAH, "text_ar": AYAH}}}


def run(verses, tmp):
    manifest = tmp / "m.json"
    manifest.write_text(json.dumps({"id": "test", "verses": verses}, ensure_ascii=False))
    corpus = tmp / "c.json"
    corpus.write_text(json.dumps(CORPUS, ensure_ascii=False))
    proc = subprocess.run([sys.executable, str(GATE), "--manifest", str(manifest),
                           "--corpus", str(corpus), "--json"],
                          capture_output=True, text=True)
    return proc.returncode, json.loads(proc.stdout)


CASES = [
    ("the whole ayah passes", {"a": {"text": AYAH, "label": "الأعراف ٧٣"}}, 0, None),
    ("a wrong word is refused", {"a": {"text": AYAH.replace("أَلِيمٌ", "عَظِيمٌ"), "label": "الأعراف ٧٣"}},
     1, "text_differs"),
    ("a fragment with no marker is refused", {"a": {"text": PORTION, "label": "الأعراف ٧٣"}},
     1, "fragment_without_marker"),
    ("the same fragment, marked in the label, passes",
     {"a": {"text": PORTION, "label": "الأعراف ٧٣ — من الآية"}}, 0, None),
    ("the same fragment, marked with a leading ellipsis, passes",
     {"a": {"text": "… " + PORTION, "label": "الأعراف ٧٣"}}, 0, None),
    ("an unreadable label is refused", {"a": {"text": AYAH, "label": "الأعراف"}}, 1, "missing_reference"),
    ("an ayah that does not exist is refused", {"a": {"text": AYAH, "label": "الأعراف ٩٩"}},
     1, "unknown_surah_or_ayah"),
    ("an unknown surah is refused", {"a": {"text": AYAH, "label": "الكوثر ٣"}}, 1, "unknown_surah_or_ayah"),
    ("an empty verse is refused", {"a": {"text": "", "label": "الأعراف ٧٣"}}, 1, "empty_text"),
]


def main():
    failures = 0
    with tempfile.TemporaryDirectory() as tmp:
        tmp = pathlib.Path(tmp)
        for name, verses, want_code, want_reason in CASES:
            code, result = run(verses, tmp)
            reasons = [p["reason"] for p in result.get("problems", [])]
            ok = code == want_code and (want_reason is None or want_reason in reasons)
            print("%s %s (exit %d, reasons %s)" % ("PASS" if ok else "FAIL", name, code, reasons or "none"))
            failures += 0 if ok else 1
    print("%d case(s) failed" % failures)
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
