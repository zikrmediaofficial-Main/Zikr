import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const program = readFileSync(
  "src/features/videos/data/layl-program.ts",
  "utf8"
);
const durationMatch = program.match(
  /export const LAYL_MAX_DURATION_SECONDS = (\d+);/
);
const wordsMatch = program.match(
  /export const LAYL_MAX_NARRATION_WORDS = (\d+);/
);
assert.ok(
  durationMatch,
  "Layl duration ceiling must remain defined in the programme source"
);
assert.ok(
  wordsMatch,
  "Layl narration ceiling must remain defined in the programme source"
);
const durationCeiling = Number(durationMatch[1]);
const narrationWordCeiling = Number(wordsMatch[1]);

const libraryDirectory = "content/studio/series";
const copies = readdirSync(libraryDirectory)
  .filter(name => name.endsWith(".md"))
  .map(name => ({
    name,
    text: readFileSync(join(libraryDirectory, name), "utf8"),
  }))
  .filter(({ text }) => /^series_slug:\s*layl\s*$/m.test(text));
assert.ok(
  copies.length > 0,
  "at least one Layl library copy should be checked"
);

for (const { name, text } of copies) {
  const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---/u.exec(text)?.[1] ?? "";
  const targetMatch = frontmatter.match(
    /^duration_target_seconds:\s*(\d+)\s*$/mu
  );
  if (targetMatch) {
    assert.ok(
      Number(targetMatch[1]) <= durationCeiling,
      `${name}: episode duration target must fit LAYL_MAX_DURATION_SECONDS`
    );
  }
  for (const line of frontmatter.split(/\r?\n/u)) {
    const [key, rawValue] = line.split(/:\s*/u, 2);
    if (!key || rawValue === undefined) continue;
    const value = Number(rawValue);
    if (
      /(?:max|ceiling).*(?:duration|seconds?)|(?:duration|seconds?).*(?:max|ceiling)/iu.test(
        key
      )
    ) {
      assert.equal(
        value,
        durationCeiling,
        `${name}: ${key} must match LAYL_MAX_DURATION_SECONDS`
      );
    }
    if (
      /(?:max|ceiling).*(?:narration|words?)|(?:narration|words?).*(?:max|ceiling)/iu.test(
        key
      )
    ) {
      assert.equal(
        value,
        narrationWordCeiling,
        `${name}: ${key} must match LAYL_MAX_NARRATION_WORDS`
      );
    }
  }

  for (const [index, line] of text.split(/\r?\n/u).entries()) {
    if (!/(?:cap(?:ped)?|ceiling|maximum|max(?:imum)?)/iu.test(line)) continue;
    const seconds = [
      ...line.matchAll(/\b(\d+)\s*(?:seconds?|secs?|s)\b/giu),
    ].map(match => Number(match[1]));
    const words = [
      ...line.matchAll(/\b(\d+)\s+(?:narration\s+)?words?\b/giu),
    ].map(match => Number(match[1]));
    for (const value of seconds) {
      assert.equal(
        value,
        durationCeiling,
        `${name}:${index + 1}: duration ceiling must match LAYL_MAX_DURATION_SECONDS`
      );
    }
    for (const value of words) {
      assert.equal(
        value,
        narrationWordCeiling,
        `${name}:${index + 1}: narration ceiling must match LAYL_MAX_NARRATION_WORDS`
      );
    }
  }
}

console.log(
  `Layl library-copy limits match ${durationCeiling}s and ${narrationWordCeiling} narration words.`
);
