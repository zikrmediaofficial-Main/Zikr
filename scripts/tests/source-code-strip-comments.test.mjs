// What stripComments does to the three things that can look like a comment and are not.
//
// A guard that reads source text is only as honest as the stripper under it, and the stripper has
// been wrong twice: it could not tell a `//` inside a string from a comment, and then it could not
// tell a regular-expression literal from anything - its own doc comment claimed no file in the
// repository had one, and scripts/verify-project-integrity.mjs does.
//
// BOTH DIRECTIONS ARE ASSERTED, and that is the point of this file. A test that only proves a regex
// literal survives would pass against a stripper that treats every slash as the start of a regex,
// which is a worse bug than the one being fixed: it would swallow the code after a division.

import assert from "node:assert/strict";
import { stripComments } from "../lib/source-code.mjs";

const strip = (source) => stripComments(source);

// 1. A regex literal survives, with the quote and the `//` inside it.
const regexSource = 'const found = text.match(/versionName\\s+"([^"]+)"/);';
assert.equal(strip(regexSource), regexSource, "a regex literal carrying a quote must survive stripping");

const slashyRegex = "const protocol = /https?:\\/\\//;";
assert.equal(strip(slashyRegex), slashyRegex, "a regex literal carrying // must not be read as a comment");

// 2. A division is not a regex: the code after it must still be there.
const division = "const half = total / 2;\nconst third = total / 3;";
assert.equal(strip(division), division, "a division must not be mistaken for the start of a regex");

// 3. A comment after a division is still a comment - the division must not swallow it, and the code
//    after the comment must survive.
const divisionThenComment = "const half = total / 2; // half of it\nconst keep = 1;";
const strippedDivision = strip(divisionThenComment);
assert.ok(strippedDivision.includes("const half = total / 2;"), "the division survives");
assert.ok(!strippedDivision.includes("half of it"), "the comment after a division is still removed");
assert.ok(strippedDivision.includes("const keep = 1;"), "code after the comment survives");

// 4. A keyword before the slash starts a literal: `return /x/` is a regex, not a division.
const returned = "function f() { return /ab+c/; }";
assert.equal(strip(returned), returned, "return /.../ is a regex literal");

// 5. A `//` inside a string is not a comment, which was the first fix and must not regress.
const url = 'const endpoint = "https://api.github.com/x"; // real comment';
const strippedUrl = strip(url);
assert.ok(strippedUrl.includes('"https://api.github.com/x"'), "a URL inside a string survives");
assert.ok(!strippedUrl.includes("real comment"), "the real comment is removed");

// 6. Offsets and line numbers survive: same length, same newlines.
const mixed = 'const a = /x\\/y/; // c\nconst b = "s"; /* b */\nconst d = 1 / 2;';
const out = strip(mixed);
assert.equal(out.length, mixed.length, "stripping preserves length, so a reported offset is a real one");
assert.equal(out.split("\n").length, mixed.split("\n").length, "stripping preserves line numbers");

console.log("source-code stripComments: strings, regex literals and divisions are told apart, both ways");
