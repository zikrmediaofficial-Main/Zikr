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
