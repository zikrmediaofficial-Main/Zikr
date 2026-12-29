import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  stripComments,
  stripCommentsForFile,
  stripYamlComments,
} from "../lib/source-code.mjs";

// The bug this file exists for: a workflow line carrying a URL was read two different ways in two
// branches, because `stripComments` is a JavaScript lexer and a workflow is YAML. Whether the URL
// survived depended on whether an unrelated line above it happened to leave the lexer inside a
// string. A guard that greps a workflow for a URL or a project ref was therefore measuring the
// quoting accident above the line, not the line.

// 1. A URL in a plain JavaScript string survives: `//` inside a string is data.
assert.equal(
  stripComments('const u = "https://api.example.com/v1"; const after = 1;').includes("https://api.example.com/v1"),
  true,
  "a URL inside a double-quoted string must survive stripping",
);
assert.equal(
  stripComments("const u = 'https://api.example.com/v1';").includes("https://api.example.com/v1"),
  true,
  "a URL inside a single-quoted string must survive stripping",
);
assert.equal(
  stripComments("const u = `https://api.example.com/${id}`;").includes("https://api.example.com/"),
  true,
  "a URL inside a template literal must survive stripping",
);

// 2. A genuine trailing comment is still removed, and the code before it is kept.
const withTrailing = stripComments("const port = 5432; // the pool size, not the port");
assert.equal(withTrailing.includes("const port = 5432;"), true);
assert.equal(withTrailing.includes("the pool size"), false);

// 3. A `//` inside a regular-expression literal is not a comment.
const regexLine = stripComments('const r = /https?:\\/\\/example\\.com/; const kept = 2;');
assert.equal(regexLine.includes("https?"), true, "a regex literal must be copied through");
assert.equal(regexLine.includes("const kept = 2;"), true);

// 4. YAML: an unquoted URL is not a comment, and a comment line is removed.
const yaml = [
  "jobs:",
  "  decide:",
  "    env:",
  "      # the literal, not a secret",
  "      SUPABASE_URL: https://project.supabase.co",
  "      QUEUE_BACKEND: postgres",
].join("\n");
const strippedYaml = stripYamlComments(yaml);
assert.equal(
  strippedYaml.includes("SUPABASE_URL: https://project.supabase.co"),
  true,
  "an unquoted URL in YAML must survive: `//` is not a YAML comment",
);
assert.equal(strippedYaml.includes("the literal, not a secret"), false, "a YAML comment line is removed");
assert.equal(strippedYaml.split("\n").length, yaml.split("\n").length, "line numbers must survive");

// 5. A `#` inside a quoted YAML scalar is data, not a comment.
const quoted = 'name: "issue #42 title"\n# real comment\n';
const strippedQuoted = stripYamlComments(quoted);
assert.equal(strippedQuoted.includes('"issue #42 title"'), true, "a # inside a quoted scalar is data");
assert.equal(strippedQuoted.includes("real comment"), false);

// 6. The dispatch is by extension, and an unknown extension is a loud failure rather than a guess.
assert.equal(stripCommentsForFile("a.yml", yaml).includes("https://project.supabase.co"), true);
assert.equal(stripCommentsForFile("a.ts", "const x = 1; // c").includes("// c"), false);
assert.throws(
  () => stripCommentsForFile("a.rb", "x = 1 # c"),
  /no comment scanner for a\.rb/,
  "an unknown extension must fail loudly: guessing a language is how the YAML bug happened",
);

// 7. The regression itself, against the real workflow.
const workflow = readFileSync(".github/workflows/video-publish-scheduler.yml", "utf8");
const strippedWorkflow = stripCommentsForFile(".github/workflows/video-publish-scheduler.yml", workflow);
assert.match(
  strippedWorkflow,
  /SUPABASE_URL:\s*"?https:\/\/[a-z0-9]+\.supabase\.co"?/,
  "the workflow's SUPABASE_URL must survive stripping with its URL intact",
);

console.log("strip comments by file type: URLs survive in JS and YAML, comments are removed, unknown extensions fail");
