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
 * Regular-expression literals are recognised, because a quote inside one is not a string and a `//`
 * inside one is not a comment. The first version of this function did not handle them and said so
 * here: it claimed no file in the repository had one, and `scripts/verify-project-integrity.mjs`
 * does - `/versionName\s+"([^"]+)"/` - so a true assertion was read wrong and a guard went red on
 * it. The guard caught the instrument, which is the right direction for that to happen in.
 *
 * Telling a regex from a division is the classic ambiguity, decided the usual way: a `/` that
 * follows an operator, an opening bracket, a comma, a colon or a keyword (`return`, `typeof`,
 * `case`, `in`, `of`, `void`, `delete`, `instanceof`, `new`, `do`, `else`, `yield`, `await`) starts
 * a literal; anywhere else it divides.
 */
const REGEX_PRECEDING = new Set([..."(,=:[!&|?{};+-*%<>~^"]);
const REGEX_KEYWORDS = /(?:^|[^\w$])(return|typeof|case|in|of|void|delete|instanceof|new|do|else|yield|await)$/;

/** True when a `/` at this point starts a regular-expression literal rather than dividing. */
function startsRegex(source, index) {
  let j = index - 1;
  while (j >= 0 && /\s/.test(source[j])) j--;
  if (j < 0) return true;
  // `<` is a comparison operator in JavaScript and a closing-tag opener in JSX, and `</p>` is far
  // more common in this repository than `< /regex/`. Reading `</p>` as a regex start swallows the
  // markup that follows - it did, in adhkar-page.tsx, where it ate a link's href and turned a true
  // assertion red.
  if (source[j] === "<") return false;
  if (REGEX_PRECEDING.has(source[j])) return true;
  return REGEX_KEYWORDS.test(source.slice(0, j + 1));
}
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
      if (char === "/" && startsRegex(source, i)) {
        // Copy the literal through: a quote inside it is not a string, and a `//` inside it is not
        // a comment. A character class can hold an unescaped `/`, so it is tracked separately.
        out += char;
        i++;
        let inClass = false;
        while (i < source.length) {
          const c = source[i];
          if (c === "\\") {
            out += c + (source[i + 1] ?? "");
            i += 2;
            continue;
          }
          if (c === "[") inClass = true;
          else if (c === "]") inClass = false;
          else if (c === "/" && !inClass) {
            out += c;
            i++;
            while (i < source.length && /[a-z]/i.test(source[i])) {
              out += source[i];
              i++;
            }
            i--;
            break;
          }
          out += c;
          i++;
        }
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
/**
 * YAML source with its comments removed.
 *
 * YAML has exactly one comment form: a `#` that begins a token - the first non-space character of
 * a line, or a `#` preceded by whitespace outside a quoted scalar. A `#` inside a scalar is
 * literal, and nothing in YAML starts a comment with `//`.
 *
 * This exists because `stripComments` is a JavaScript lexer and YAML is not JavaScript. The
 * failure that produced this function: a workflow's `SUPABASE_URL: https://...` line survived
 * stripping or was cut at `//` depending on whether an unrelated line above it left the JS lexer
 * inside a string. The same line, in two branches, was read two different ways - so a guard that
 * greps a workflow for a URL or a project ref was measuring the quoting accident above it rather
 * than the line it named.
 *
 * Quoted scalars are tracked because a `#` inside "a # b" is data. Every other character is copied
 * through, so offsets and line numbers survive as they do in `stripComments`.
 */
export function stripYamlComments(source) {
  let out = "";
  let quote = null;
  let atLineStart = true;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quote) {
      if (char === "\\") {
        out += char + (source[i + 1] ?? "");
        i++;
        continue;
      }
      if (char === quote) quote = null;
      out += char;
      continue;
    }
    if (char === "\n") {
      atLineStart = true;
      out += char;
      continue;
    }
    if (atLineStart && char !== " " && char !== "\t") {
      atLineStart = false;
      if (char === "#") {
        while (i < source.length && source[i] !== "\n") {
          out += " ";
          i++;
        }
        if (i < source.length) out += "\n";
        atLineStart = true;
        continue;
      }
    }
    if (char === '"' || char === "'") {
      quote = char;
      out += char;
      continue;
    }
    out += char;
  }
  return out;
}

/**
 * Strip comments from a file, choosing the scanner by its extension.
 *
 * The extension is required rather than guessed: a scanner that assumes JavaScript reads YAML
 * wrongly, and it did, silently. An extension this does not know is a loud failure, because the
 * alternative is a guard that passes on text it did not understand.
 */
export function stripCommentsForFile(path, source) {
  const lower = String(path).toLowerCase();
  if (/\.(mjs|cjs|js|jsx|ts|tsx)$/.test(lower)) return stripComments(source);
  if (/\.(yml|yaml)$/.test(lower)) return stripYamlComments(source);
  if (lower.endsWith(".sql")) return stripSqlComments(source);
  if (lower.endsWith(".json")) return source;
  throw new Error(
    `stripCommentsForFile: no comment scanner for ${path}. Add one rather than assuming a language: ` +
      `a JavaScript lexer reading YAML is how a URL line survived in one branch and was cut in another.`,
  );
}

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
