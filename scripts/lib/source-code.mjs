/**
 * The source text of a file, with its comments removed.
 *
 * A guard that scans source text is measuring what the file says. Comments are the part of a file
 * that says things without doing them, so every guard that greps code has to read the code and not
 * the prose around it. Two guards in this suite learned that the hard way:
 *
 *   - `app-timeouts-below-role-limits.test.mjs` looked 400 characters back from a `timeoutMs` for a
 *     request helper, and a three-line comment between the call and the option pushed the helper out
 *     of the window: nine real request timeouts were skipped, including the one this guard exists for.
 *   - `github-user-agent-everywhere.test.mjs` looked for the literal `User-Agent` anywhere in a file,
 *     and a comment reading "no User-Agent" satisfied it on a file that sent no header at all.
 *
 * Replacing comment text with spaces keeps every offset and every line number, so a match index in
 * the stripped text still points at the same place in the original file and a reported line number
 * is the line a person will find. That is the whole contract: same length, same newlines, no
 * comments.
 *
 * It is a scanner rather than a regular expression because a regular expression cannot tell a
 * comment from a string: `"https://api.github.com"` carries `//`, and a URL inside a string would
 * otherwise blank the rest of its line and hide real code after it. Strings, template literals and
 * their escapes are tracked so the only thing removed is a comment.
 *
 * It does not understand regular-expression literals, which is the one place a `//` can still appear
 * outside a string: a source with `/[^/]*\/\//` in it would be misread. No file in this repository
 * has one, and a guard that silently mangles a file is worse than one that fails loudly, so
 * `stripComments` is only used on `src` and `scripts` sources that are typechecked anyway.
 */
export function stripComments(source) {
  let out = "";
  let state = "code";
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    const pair = source.slice(i, i + 2);
    if (state === "code") {
      if (pair === "//") {
        state = "line";
        out += "  ";
        i++;
        continue;
      }
      if (pair === "/*") {
        state = "block";
        out += "  ";
        i++;
        continue;
      }
      if (char === '"' || char === "'" || char === "`") state = char;
      out += char;
      continue;
    }
    if (state === "line") {
      if (char === "\n") {
        state = "code";
        out += char;
      } else {
        out += " ";
      }
      continue;
    }
    if (state === "block") {
      if (pair === "*/") {
        state = "code";
        out += "  ";
        i++;
        continue;
      }
      out += char === "\n" ? char : " ";
      continue;
    }
    // A string or template literal: copy it through, escapes and all.
    if (char === "\\") {
      out += char + (source[i + 1] ?? "");
      i++;
      continue;
    }
    if (char === state) state = "code";
    out += char;
  }
  return out;
}

/**
 * SQL source with its comments removed, for the guards that assert on migrations.
 *
 * A migration is where a `--` comment is most likely to be mistaken for the thing it describes:
 * the files in `supabase/migrations` argue at length, and an assertion that a migration "creates a
 * unique index" or "revokes PUBLIC" is satisfied by a sentence saying so. `stripComments` above
 * cannot do this job - it knows `//` and `/* *\/`, and `--` is not a comment in TypeScript.
 *
 * The body of a dollar-quoted block is read as SQL, so a `--` inside a function body is removed
 * with the rest: a guard asking whether the function does something must not be answered by a
 * comment inside the function saying it does. The cost is that a `$$` literal carrying data that
 * contains `--` loses that text, which no guard in this suite asserts on.
 *
 * Three things are copied through rather than stripped:
 *   - single-quoted strings, with `''` as the escape, because a `--` inside a string is data;
 *   - dollar-quoted delimiters (`$$`, `$function$`, `$fn$`), because they carry a body this must
 *     keep reading as SQL rather than as one opaque string;
 *   - everything else, character for character, so offsets and line numbers survive as they do in
 *     `stripComments`.
 *
 * Postgres block comments nest, so `/* a /* b *\/ c *\/` is one comment; this counts depth rather
 * than looking for the first `*\/`.
 */
export function stripSqlComments(source) {
  let out = "";
  let depth = 0;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    const pair = source.slice(i, i + 2);
    if (depth > 0) {
      if (pair === "/*") {
        depth += 1;
        out += "  ";
        i++;
        continue;
      }
      if (pair === "*/") {
        depth -= 1;
        out += "  ";
        i++;
        continue;
      }
      out += char === "\n" ? char : " ";
      continue;
    }
    if (pair === "--") {
      while (i < source.length && source[i] !== "\n") {
        out += " ";
        i++;
      }
      if (i < source.length) out += "\n";
      continue;
    }
    if (pair === "/*") {
      depth = 1;
      out += "  ";
      i++;
      continue;
    }
    if (char === "'") {
      out += char;
      i++;
      while (i < source.length) {
        if (source[i] === "'" && source[i + 1] === "'") {
          out += "''";
          i += 2;
          continue;
        }
        out += source[i];
        if (source[i] === "'") break;
        i++;
      }
      continue;
    }
    const dollar = /^\$[A-Za-z_]*\$/.exec(source.slice(i));
    if (dollar) {
      out += dollar[0];
      i += dollar[0].length - 1;
      continue;
    }
    out += char;
  }
  return out;
}
