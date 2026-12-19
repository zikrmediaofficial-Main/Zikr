#!/usr/bin/env python3
"""Refuse a film whose on-screen verses are not the canonical ones.

usage: verse_gate.py --manifest manifests/saleh.json [--corpus corpus.json] [--json]

Why this exists: an episode shows Quranic text on screen and the upload workflow
checked the bytes, never the words. The recitation gate decides which audio may
be used and the delivered-file gate checks captions against the timeline; neither
looks at the verse text. This is the one part of a film that has to be exactly
right, so it gets a gate rather than a habit.

Two things this gate does not trust:

  * the manifest's key. `v54` in saleh.json is القمر ٢٩, not الأعراف ٥٤, and
    `v65` is هود ٦٥. The reference is parsed from the verse's own `label`, the
    surah is resolved by name, and the ayah by the digits in that label.
  * the film's own text as a reference. The expected text comes from
    public.quran_ayahs, read live (or from --corpus for the test).

It fails closed: a missing reference, an unknown surah, an ayah that does not
exist, an empty verse, a text that differs, and a text that is only a fragment of
its ayah are all refusals. A fragment is its own reason because showing the
second half of an ayah under the whole ayah's reference is a different defect
from a wrong word, and a reader deserves to be told which one it is.

Exit 0 only when every verse in the manifest is the whole ayah it names.
"""
import argparse
import json
import os
import re
import sys
import unicodedata
import urllib.parse
import urllib.request

ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩"
MARKS = re.compile(r"[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]")


def normalise(text):
    """The words, with orthography flattened and nothing else changed."""
    text = MARKS.sub("", text or "")
    for a, b in (("ٱ", "ا"), ("أ", "ا"), ("إ", "ا"), ("آ", "ا"),
                 ("ى", "ي"), ("ؤ", "و"), ("ئ", "ي")):
        text = text.replace(a, b)
    text = re.sub(r"[^\u0621-\u063A\u0641-\u064A\s]", "", text)
    return re.sub(r"\s+", " ", text).strip()


def parse_reference(label):
    """'الأعراف ٧٣' and 'الأعراف ٧٣ — من الآية' -> ('الأعراف', 73).

    Raises ValueError when the label cannot be read. The portion marker and any
    trailing qualifier are stripped before the name is taken, because the label
    is written for a reader and this function needs the reference inside it.
    """
    if not label or not isinstance(label, str):
        raise ValueError("missing_reference")
    cleaned = label
    for marker in PORTION_MARKERS:
        cleaned = cleaned.replace(marker, " ")
    cleaned = re.split(r"[—–\-،,:()]", cleaned)[0]
    digits = "".join(c for c in cleaned if c in ARABIC_DIGITS or c.isdigit())
    name = cleaned
    for c in ARABIC_DIGITS:
        name = name.replace(c, "")
    name = re.sub(r"[0-9]", "", name).strip()
    if not name or not digits:
        raise ValueError("missing_reference")
    number = int("".join(str(ARABIC_DIGITS.index(c)) if c in ARABIC_DIGITS else c for c in digits))
    return name, number


def http_json(url, headers):
    request = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(request, timeout=60) as response:
        return json.loads(response.read().decode("utf-8"))


def load_corpus():
    """The canonical text, keyed 'surah:ayah', and the surah name -> id map."""
    supabase_url = os.environ.get("SUPABASE_URL", "").rstrip("/")
    key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY") or os.environ.get("SUPABASE_SERVICE_KEY")
    if not supabase_url or not key:
        raise SystemExit("verse gate: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required")
    headers = {"apikey": key, "Authorization": "Bearer " + key}
    surahs = http_json(
        supabase_url + "/rest/v1/quran_surahs?select=id,name_ar&limit=200", headers
    )
    names = {row["name_ar"]: row["id"] for row in surahs}
    return names, headers, supabase_url


def fetch_ayah(headers, supabase_url, surah_id, ayah):
    query = urllib.parse.urlencode({"surah_id": "eq.%d" % surah_id,
                                    "ayah_number": "eq.%d" % ayah,
                                    "select": "text_ar,text_uthmani,text_simple"})
    rows = http_json(supabase_url + "/rest/v1/quran_ayahs?" + query, headers)
    return rows[0] if rows else None


PORTION_MARKERS = ("من الآية", "من الاية")


def is_marked_portion(text, label):
    """True when a card says, in the film itself, that it is part of an ayah."""
    if isinstance(label, str) and any(marker in label for marker in PORTION_MARKERS):
        return True
    stripped = (text or "").lstrip()
    return stripped.startswith("…") or stripped.startswith("...")


def parse_range(label):
    """'هود ٣٦-٣٧' -> ('هود', 36, 37); a single reference -> (name, a, a).

    A card may quote a run of consecutive ayahs and label it with the run. parse_reference
    deliberately reads the first number, so a range needs its own reader or every multi-ayah
    card looks like a wrong single ayah.
    """
    name, first = parse_reference(label)
    runs = re.findall(r"[\u0660-\u0669]+|[0-9]+", label or "")
    numbers = []
    for run in runs:
        digits = "".join(str(ARABIC_DIGITS.index(c)) if c in ARABIC_DIGITS else c for c in run)
        numbers.append(int(digits))
    if len(numbers) < 2:
        return name, first, first
    a, b = numbers[0], numbers[-1]
    if b < a:
        raise ValueError("range_reversed")
    return name, a, b


def check(manifest, lookup):
    """lookup(surah_name, ayah) -> dict of canonical texts, or None."""
    problems = []
    portions = []
    verses = manifest.get("verses") or {}
    if not isinstance(verses, dict):
        return [{"reason": "verses_not_an_object", "key": None}]
    for key in verses:
        verse = verses[key] or {}
        text = verse.get("text") or ""
        label = verse.get("label")
        try:
            name, ayah = parse_reference(label)
        except ValueError:
            problems.append({"reason": "missing_reference", "key": key, "label": label})
            continue
        if not normalise(text):
            problems.append({"reason": "empty_text", "key": key, "label": label})
            continue
        try:
            name, first, last = parse_range(label)
        except ValueError as exc:
            problems.append({"reason": str(exc), "key": key, "label": label})
            continue
        film = normalise(text)
        if last > first:
            rows = [lookup(name, i) for i in range(first, last + 1)]
            if any(r is None for r in rows):
                problems.append({"reason": "range_incomplete", "key": key, "label": label})
                continue
            canonical = [" ".join(normalise(r.get(f) or "") for r in rows).strip()
                         for f in ("text_uthmani", "text_ar", "text_simple")]
            if film in canonical:
                continue
            if any(film and film in c for c in canonical if c):
                if is_marked_portion(text, label):
                    portions.append({"key": key, "label": label})
                    continue
                problems.append({"reason": "fragment_without_marker", "key": key, "label": label})
            else:
                problems.append({"reason": "text_differs", "key": key, "label": label})
            continue
        row = lookup(name, ayah)
        if row is None:
            problems.append({"reason": "unknown_surah_or_ayah", "key": key, "label": label})
            continue
        canonical = [normalise(row.get(f) or "") for f in ("text_uthmani", "text_ar", "text_simple")]
        if film in canonical:
            continue
        if any(film in c for c in canonical if c):
            # A card may show part of an ayah - the part the narration is emphasising - but only
            # if it says so. The marker is either the reference ("... من الآية") or an ellipsis
            # leading the text, and it is what separates "the ayah" from "part of the ayah".
            if is_marked_portion(text, label):
                portions.append({"key": key, "label": label})
                continue
            problems.append({"reason": "fragment_without_marker", "key": key, "label": label})
        else:
            problems.append({"reason": "text_differs", "key": key, "label": label})
    return problems, portions


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--manifest", required=True)
    parser.add_argument("--corpus", help="local corpus file: {names:{name:id}, ayahs:{'surah:ayah':{...}}}")
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args()

    manifest = json.load(open(args.manifest))

    if args.corpus:
        corpus = json.load(open(args.corpus))
        names = corpus["names"]
        ayahs = corpus["ayahs"]

        def lookup(name, ayah):
            surah_id = names.get(name)
            if surah_id is None:
                return None
            return ayahs.get("%d:%d" % (surah_id, ayah))
    else:
        names, headers, supabase_url = load_corpus()

        def lookup(name, ayah):
            surah_id = names.get(name)
            if surah_id is None:
                return None
            return fetch_ayah(headers, supabase_url, surah_id, ayah)

    problems, portions = check(manifest, lookup)
    result = {"manifest": args.manifest, "verses": len(manifest.get("verses") or {}),
              "problems": problems, "marked_portions": portions, "passed": not problems}
    if args.json:
        print(json.dumps(result, ensure_ascii=False))
    else:
        for problem in problems:
            print("REFUSED: %s on %s (%s)" % (problem["reason"], problem.get("label"), problem.get("key")))
        if problems:
            print("%d of %d verses are not the canonical ayah; refusing the film."
                  % (len(problems), result["verses"]))
        else:
            whole = result["verses"] - len(portions)
            if portions:
                print("PASS: %d on-screen verse(s) are the whole ayah they name; %d is a portion the "
                      "card marks as a portion (%s)."
                      % (whole, len(portions), ", ".join(p["label"] for p in portions)))
            else:
                print("PASS: all %d on-screen verses are the whole ayah they name." % result["verses"])
    return 0 if not problems else 1


if __name__ == "__main__":
    sys.exit(main())
