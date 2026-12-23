/**
 * A statement splitter that has never been shown to fail on the shape it broke is a splitter nobody
 * has tested. So this file carries both halves: the line-ending splitter the apply workflow used
 * until 2026-12-23, and the one that replaces it, run against the same text.
 *
 * The shape is not invented. 20261222150000_search_reads_its_indexes.sql is a concurrent file - three
 * CREATE INDEX CONCURRENTLY statements, then a CREATE OR REPLACE FUNCTION whose body is tagged
 * $function$ and is full of semicolons, then a COMMENT ON. The workflow splits a concurrent file and
 * sends each statement on its own, and its old awk flushed a chunk whenever a line ended in `;`:
 *
 *   6 statements instead of 5, and the fourth one ended at
 *   `LIMIT least(greatest(coalesce(p_limit,40),1),40);`
 *
 * which is the middle of the function body. Postgres answered
 * `ERROR 42601: unterminated dollar-quoted string at or near "$function$..."` and nothing applied.
 * The workflow's guard against this only looked for `$$`; this body is tagged `$function$`.
 */

import assert from "node:assert/strict";

import {
  splitStatements,
  splitStatementsByLineEnding,
} from "../split-sql-statements.mjs";

/** The real shape of 20261222150000, trimmed: the header, three concurrent indexes, the function, the comment. */
const MIGRATION = `-- migration: concurrent
--
-- Search reads its indexes again.

create index concurrently if not exists quran_ayahs_searchable_normalized_idx
  on public.quran_ayahs using gin (searchable_normalized);

create index concurrently if not exists articles_searchable_normalized_idx
  on public.articles using gin (searchable_normalized);

create index concurrently if not exists articles_searchable_tags_normalized_idx
  on public.articles using gin (searchable_tags_normalized);

CREATE OR REPLACE FUNCTION public.search_public_content(p_query text, p_limit integer DEFAULT 40)
 RETURNS TABLE(id text, type text, href text, capped boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
 SET statement_timeout TO '5s'
AS $function$
  WITH normalized_query AS (
    SELECT private.normalize_arabic_search_text(left(coalesce(p_query,''), 100)) AS normalized
  ),
  query_words AS (
    SELECT unnest(regexp_split_to_array(normalized, '\\s+')) AS word
    FROM normalized_query
  ),
  capped_ids AS (
    SELECT hb.id AS book_id, s.id, s.text_ar
    FROM public.hadith_books hb
    CROSS JOIN LATERAL (
      SELECT hh.id, hh.text_ar
      FROM public.hadiths hh
      WHERE hh.book_id = hb.id
        AND hh.published IS TRUE
      LIMIT 57
    ) s
  )
  SELECT id, 'hadith'::text, ('/hadith/' || id::text), coalesce(per_book >= 57, false)
  FROM capped_ids
  ORDER BY id
  LIMIT least(greatest(coalesce(p_limit,40),1),40);
$function$;

comment on function public.search_public_content(text, integer) is
  'Public search across the corpus; the 5 s ceiling stays as the guard it was.';
`;

// 1. The splitter this replaces cuts the function in half. This is the red proof, kept as a test.
const byLineEnding = splitStatementsByLineEnding(MIGRATION);
assert.equal(
  byLineEnding.length,
  6,
  "the line-ending splitter this replaces makes six statements out of five, which is the defect: it flushed at a line ending inside the body",
);
const cutFunction = byLineEnding.find((statement) => statement.startsWith("CREATE OR REPLACE FUNCTION"));
assert.ok(cutFunction, "the old splitter must still produce a chunk that starts at the function");
assert.ok(
  !cutFunction.trimEnd().endsWith("$function$;"),
  "the old splitter's function chunk must end inside the body, not at the closing tag - that is the 42601 the audit lane hit",
);
assert.ok(
  cutFunction.includes("LIMIT least(greatest(coalesce(p_limit,40),1),40);"),
  "the old splitter's chunk ends at the statement inside the body, which is where Postgres said the dollar quote was unterminated",
);
assert.equal(
  (cutFunction.match(/\$function\$/g) ?? []).length,
  1,
  "and the chunk carries an opening tag with no closing one, which is exactly the unterminated dollar quote",
);

// 2. The splitter that replaces it makes five, and the function is one of them, whole.
const statements = splitStatements(MIGRATION);
assert.equal(statements.length, 5, `the file is five statements; the splitter found ${statements.length}`);
assert.ok(statements[0].startsWith("-- migration: concurrent"), "the header comment travels with the first statement, as it did before");
assert.match(statements[1], /^create index concurrently if not exists articles_searchable_normalized_idx/, "the indexes stay separate statements, because each has to run outside a transaction");
assert.match(statements[2], /^create index concurrently if not exists articles_searchable_tags_normalized_idx/);
const wholeFunction = statements[3];
assert.ok(wholeFunction.startsWith("CREATE OR REPLACE FUNCTION"), "the function is its own statement");
assert.ok(wholeFunction.trimEnd().endsWith("$function$;"), "and it ends at its own closing tag, with the semicolon after it");
assert.equal((wholeFunction.match(/\$function\$/g) ?? []).length, 2, "both tags are inside the one statement");
assert.ok(wholeFunction.includes("LIMIT least(greatest(coalesce(p_limit,40),1),40);"), "the body keeps the semicolons that made the old splitter stop");
assert.match(statements[4], /^comment on function/, "the comment on the function is the fifth statement");

// 3. An untagged $$ body splits the same way.
const untagged = splitStatements("create table t (a int);\ncreate function f() returns void as $$\nbegin\n  perform 1;\n  perform 2;\nend;\n$$ language plpgsql;\nselect 1;\n");
assert.equal(untagged.length, 3, "$$ ... $$ is a dollar quote too, and the workflow's own guard was the only thing that ever noticed it");

// 4. A DO block with its own tag.
const doBlock = splitStatements("do $do$\nbegin\n  if true then\n    raise notice 'a;b';\n  end if;\nend\n$do$;\n");
assert.equal(doBlock.length, 1, "a DO block is one statement however many semicolons its body has");

// 5. Semicolons inside strings, identifiers and comments are not statement boundaries.
const quoted = splitStatements("select 'a;b'; select \"we;ird\"; select 1; -- trailing; comment\nselect 2; /* block; comment */ select 3;\n");
assert.equal(quoted.length, 5, `strings, quoted identifiers and comments must not end a statement; found ${quoted.length}`);
assert.match(quoted[0], /'a;b'/, "a semicolon inside a single-quoted string stays inside it");
assert.match(quoted[1], /"we;ird"/, "a semicolon inside a quoted identifier stays inside it");

// 6. A tag that appears inside a string does not open a dollar quote.
const tagInString = splitStatements("select '$function$'; select 2;\n");
assert.equal(tagInString.length, 2, "a dollar tag inside a single-quoted string is text, not a quote opener");

// 7. E'' escapes and '' doubling.
const escapes = splitStatements("select E'it\\'s; fine'; select 'it''s; fine';\n");
assert.equal(escapes.length, 2, "a backslash-escaped quote and a doubled quote both keep their semicolons inside the string");

// 8. An unterminated dollar quote is an error, not a guess.
assert.throws(
  () => splitStatements("create function f() returns void as $body$\nbegin\n  perform 1;\n"),
  /unterminated dollar-quoted string: \$body\$ opened at offset \d+ is never closed/,
  "a file whose dollar quote never closes must be refused by name, not split into SQL nobody wrote",
);

// 9. A statement with no semicolon at the end of the file is still a statement.
const noTrailingSemicolon = splitStatements("select 1;\nselect 2\n");
assert.equal(noTrailingSemicolon.length, 2, "the last statement does not need a semicolon to be one");

console.log("✅ The statement splitter tracks dollar quotes, strings and comments, and the splitter it replaces cuts a $function$ body in half");

// 10. The workflow uses this splitter, and no longer splits by line ending. A test of the splitter
//     alone would stay green while the workflow went back to the awk, which is how the defect
//     survived the first time.
import { readFileSync } from "node:fs";
import { parse as parseYaml } from "yaml";

const applyWorkflow = parseYaml(readFileSync(".github/workflows/apply-supabase-migration.yml", "utf8"));
const applyRun = (applyWorkflow.jobs.apply.steps ?? [])
  .map((step) => String(step.run ?? ""))
  .join("\n");

assert.match(
  applyRun,
  /node scripts\/split-sql-statements\.mjs "\$MIGRATION" \/tmp\/migration-statements/,
  "the concurrent branch must split with scripts/split-sql-statements.mjs",
);
assert.ok(
  !/buf = buf \$0/.test(applyRun),
  "the line-ending awk must be gone: it is the splitter that cut the $function$ body",
);
assert.ok(
  !/REFUSED: a concurrent file with a dollar-quoted body/.test(applyRun),
  "the refusal that only looked for $$ must be gone too: it refused the shape this now handles, and it never caught the tagged body that actually broke",
);

// What this guard would wrongly reject: a future workflow that splits statements with a different
// tool that is also dollar-quote aware - the assertion names one script, not the property. What it
// would wrongly accept: a workflow that calls this script and then still splits the file again
// somewhere else, because it only asserts that the call is present, not that nothing else splits.
console.log("✅ The apply workflow splits with the dollar-quote-aware splitter, and its line-ending awk and $$-only refusal are gone");
