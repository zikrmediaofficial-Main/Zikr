#!/usr/bin/env node
/**
 * Split a SQL file into the statements it contains, without cutting one in half.
 *
 * The apply workflow has to send a concurrent file's statements one at a time, because CREATE INDEX
 * CONCURRENTLY refuses to run inside a transaction block. It used to do that with a line-oriented
 * awk that flushed a chunk whenever a line ended in `;`. That is a splitter for statements that
 * never contain a semicolon inside themselves, and a function body always does: on 2026-12-23
 * 20261222150000_search_reads_its_indexes.sql was applied that way and the fourth statement died
 * with
 *
 *   ERROR 42601: unterminated dollar-quoted string at or near "$function$..."
 *
 * because the body had been cut at its first line-ending semicolon. The workflow's own guard only
 * looked for `$$`, and this body is tagged `$function$`, so nothing stopped it.
 *
 * So the splitter tracks the four things SQL uses to hide a semicolon:
 *
 *   - single-quoted strings, including E'' with backslash escapes and '' doubling
 *   - double-quoted identifiers, with "" doubling
 *   - line comments (-- to end of line) and block comments (with nesting)
 *   - dollar-quoted bodies, $tag$ ... $tag$, with the tag matched exactly
 *
 * A semicolon outside all four ends a statement. An unterminated dollar quote is an error rather
 * than a guess: the file is broken, or this is, and either way splitting it would send SQL nobody
 * wrote.
 *
 * Usage: node scripts/split-sql-statements.mjs <file> <outdir>
 */

import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const IDENT_CHAR = /[A-Za-z0-9_]/;

/** The dollar tag opening at `at`, `$$` included, or null when this `$` is not a tag. */
function dollarTagAt(sql, at) {
  if (sql[at] !== "$") return null;
  let i = at + 1;
  if (sql[i] === "$") return "$$";
  if (!/[A-Za-z_]/.test(sql[i] ?? "")) return null;
  i += 1;
  while (i < sql.length && IDENT_CHAR.test(sql[i])) i += 1;
  if (sql[i] !== "$") return null;
  return sql.slice(at, i + 1);
}

/** Index just past the quoted run that starts at `at`. */
function skipQuoted(sql, at) {
  const quote = sql[at];
  // E'...' is the one form where a backslash escapes, so it has to be skipped differently.
  let backslashEscapes = false;
  if (quote === "'") {
    const before = sql.slice(Math.max(0, at - 2), at);
    if (/(^|[^A-Za-z0-9_])[Ee]$/.test(before)) backslashEscapes = true;
  }
  let i = at + 1;
  while (i < sql.length) {
    const ch = sql[i];
    if (backslashEscapes && ch === "\\") {
      i += 2;
      continue;
    }
    if (ch === quote) {
      if (sql[i + 1] === quote) {
        i += 2;
        continue;
      }
      return i + 1;
    }
    i += 1;
  }
  throw new Error(`unterminated ${quote === "'" ? "single-quoted string" : "quoted identifier"} at offset ${at}`);
}

/** Index just past the block comment that starts at `at`, honouring nesting. */
function skipBlockComment(sql, at) {
  let depth = 0;
  let i = at;
  while (i < sql.length) {
    if (sql[i] === "/" && sql[i + 1] === "*") {
      depth += 1;
      i += 2;
      continue;
    }
    if (sql[i] === "*" && sql[i + 1] === "/") {
      depth -= 1;
      i += 2;
      if (depth === 0) return i;
      continue;
    }
    i += 1;
  }
  throw new Error(`unterminated block comment at offset ${at}`);
}

/** Index just past the dollar-quoted body that starts at `at`. */
function skipDollarQuoted(sql, at, tag) {
  const close = sql.indexOf(tag, at + tag.length);
  if (close === -1) {
    throw new Error(`unterminated dollar-quoted string: ${tag} opened at offset ${at} is never closed`);
  }
  return close + tag.length;
}

/**
 * The statements in `sql`, in order, each trimmed and still carrying its own semicolon.
 *
 * A chunk with no non-whitespace is not a statement and is not returned. A chunk that is only
 * comments is returned, because the caller's own filter names it in the log rather than dropping it
 * silently.
 */
export function splitStatements(sql) {
  const statements = [];
  let start = 0;
  let i = 0;
  const push = (end) => {
    const chunk = sql.slice(start, end);
    if (chunk.trim().length > 0) statements.push(chunk.trim());
    start = end;
  };
  while (i < sql.length) {
    const ch = sql[i];
    if (ch === "'" || ch === '"') {
      i = skipQuoted(sql, i);
      continue;
    }
    if (ch === "-" && sql[i + 1] === "-") {
      const newline = sql.indexOf("\n", i);
      i = newline === -1 ? sql.length : newline + 1;
      continue;
    }
    if (ch === "/" && sql[i + 1] === "*") {
      i = skipBlockComment(sql, i);
      continue;
    }
    if (ch === "$") {
      const tag = dollarTagAt(sql, i);
      if (tag) {
        i = skipDollarQuoted(sql, i, tag);
        continue;
      }
    }
    if (ch === ";") {
      push(i + 1);
      i += 1;
      continue;
    }
    i += 1;
  }
  push(sql.length);
  return statements;
}

/** The splitter this replaces, kept so a test can show what it did to the same input. */
export function splitStatementsByLineEnding(sql) {
  const statements = [];
  let buffer = "";
  for (const line of sql.split("\n")) {
    buffer += line + "\n";
    if (/;[ \t]*$/.test(line)) {
      if (buffer.trim().length > 0) statements.push(buffer.trim());
      buffer = "";
    }
  }
  if (buffer.trim().length > 0) statements.push(buffer.trim());
  return statements;
}

function main(argv) {
  const [file, outdir] = argv.slice(2);
  if (!file || !outdir) {
    console.error("usage: node scripts/split-sql-statements.mjs <file> <outdir>");
    process.exit(2);
  }
  const statements = splitStatements(readFileSync(file, "utf8"));
  rmSync(outdir, { recursive: true, force: true });
  mkdirSync(outdir, { recursive: true });
  statements.forEach((statement, index) => {
    writeFileSync(join(outdir, `${String(index + 1).padStart(3, "0")}.sql`), statement + "\n");
  });
  console.log(`split ${file} into ${statements.length} statement(s) in ${outdir}`);
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv);
