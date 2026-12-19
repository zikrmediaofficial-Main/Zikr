#!/usr/bin/env python3
"""Count the characters of visible text in a served HTML page.

Bytes are not content: a client-rendered shell is a large document with an empty
body. Strip script/style/template blocks and tags, unescape entities, collapse
whitespace, and print the length of what is left. That number is what separates a
page that renders from a page that would have filled in later.
"""
import html
import re
import sys

raw = open(sys.argv[1], encoding="utf-8", errors="ignore").read()
raw = re.sub(r"(?is)<(script|style|noscript|template)[^>]*>.*?</\1>", " ", raw)
text = re.sub(r"(?s)<[^>]+>", " ", raw)
text = html.unescape(text)
text = re.sub(r"\s+", " ", text).strip()
print(len(text))
