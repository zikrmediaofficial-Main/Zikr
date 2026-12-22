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

# A surah of short consecutive ayahs, so a run of them can be spliced into the shapes that matter:
# the whole run, the run with a word dropped from the middle ayah, two ayahs swapped, and a card
# longer than the run its label names.
IKHLAS = {
    1: "قُلْ هُوَ ٱللَّهُ أَحَدٌ",
    2: "ٱللَّهُ ٱلصَّمَدُ",
    3: "لَمْ يَلِدْ وَلَمْ يُولَدْ",
    4: "وَلَمْ يَكُن لَّهُۥ كُفُوًا أَحَدٌۢ",
}
RUN_1_3 = " ".join(IKHLAS[i] for i in (1, 2, 3))
CORPUS = {
    "names": {"الأعراف": 7, "الإخلاص": 112},
    "ayahs": {
        "7:73": {"text_uthmani": AYAH, "text_ar": AYAH},
        **{"112:%d" % i: {"text_uthmani": text, "text_ar": text} for i, text in IKHLAS.items()},
    },
}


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
    # a comma-separated reference is a list of ayahs, not a range. Each member is validated on its
    # own, and a list whose members are not consecutive must show a gap on the card.
    ("a comma list with a gap marker passes",
     {"a": {"text": IKHLAS[1] + " \u06dd " + IKHLAS[3], "label": "\u0627\u0644\u0625\u062e\u0644\u0627\u0635 \u0661\u060c \u0663"}},
     0, None),
    ("a comma list without a gap marker is refused",
     {"a": {"text": IKHLAS[1] + " " + IKHLAS[3], "label": "\u0627\u0644\u0625\u062e\u0644\u0627\u0635 \u0661\u060c \u0663"}},
     1, "list_without_gap_marker"),
    ("a comma list whose member is a fragment is refused",
     {"a": {"text": IKHLAS[1] + " \u06dd " + IKHLAS[3].split()[0], "label": "\u0627\u0644\u0625\u062e\u0644\u0627\u0635 \u0661\u060c \u0663"}},
     1, "text_differs"),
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

    # A card may quote a run of consecutive ayahs. Before 2026-12-19 parse_reference read only the
    # first number of «نوح ١-٣», so every range card was compared against a single ayah and no
    # correct range card could pass: the gate refused three of نوح's ten verses.
    ("a range card that is the whole run passes",
     {"a": {"text": RUN_1_3, "label": "الإخلاص ١-٣"}}, 0, None),
    ("a word dropped from the middle ayah of a range is refused",
     {"a": {"text": " ".join([IKHLAS[1], "ٱللَّهُ ٱلْأَحَدُ", IKHLAS[3]]), "label": "الإخلاص ١-٣"}},
     1, "text_differs"),
    ("two ayahs of a range swapped is refused",
     {"a": {"text": " ".join([IKHLAS[1], IKHLAS[3], IKHLAS[2]]), "label": "الإخلاص ١-٣"}},
     1, "text_differs"),
    ("a ١-٢ label over a ١-٣ card is refused",
     {"a": {"text": RUN_1_3, "label": "الإخلاص ١-٢"}}, 1, "text_differs"),
    ("a range with an ayah missing from the corpus is refused",
     {"a": {"text": RUN_1_3, "label": "الإخلاص ٢-٥"}}, 1, "range_incomplete"),
    ("a reversed range is refused",
     {"a": {"text": RUN_1_3, "label": "الإخلاص ٣-١"}}, 1, "range_reversed"),
    ("a single ayah with one word altered is still refused",
     {"a": {"text": "ٱللَّهُ ٱلْأَحَدُ", "label": "الإخلاص ٢"}}, 1, "text_differs"),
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
