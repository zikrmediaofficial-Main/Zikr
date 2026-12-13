#!/usr/bin/env node
/**
 * Find Arabic that is resolved before any locale exists.
 *
 *   node scripts/i18n/module-scope-arabic.mjs            # everything
 *   node scripts/i18n/module-scope-arabic.mjs --chrome   # only the UI-side files
 *
 * The English tree renders by asking the page for the locale, so a value built once at
 * module scope is built once for both trees. That is how /audio looked translated and
 * stayed Arabic: the fallback library, the bundled assets and the choice labels were
 * constructed at module scope, before any locale existed, so moving every string into the
 * catalogue changed nothing. This finds the same shape elsewhere.
 *
 * TWO CAVEATS, BOTH LEARNED BY GETTING THEM WRONG
 *
 * 1. A bilingual block shaped as `{ ar: {...}, en: {...} }` reads as untranslated to any
 *    check that counts Arabic lines against `en:` keys: it has one `en:` for sixty-three
 *    Arabic lines. /platform is that shape and is fully bilingual. So a block carrying
 *    both an `ar:` key and an `en:` key is skipped rather than reported. The first version
 *    of this script did not skip it and reported 327 blocks where the true number was 299,
 *    which is exactly the kind of confident wrong number this file exists to prevent.
 *
 * 2. English stored beside the Arabic as `titleEn` / `descriptionEn` (seerah, the audio
 *    library, the radio stations) is invisible to this check, so those files still appear
 *    here after they were finished. Read the file before believing the row.
 *
 * 3. Not every Arabic string in a chrome-shaped file is copy. `ARABIC_DIGITS`, the
 *    spiritual-ai keyword tables and the search suffixes are Arabic used as input to
 *    parsing and formatting, and translating them would break behaviour rather than fix a
 *    page. The kind column narrows the list; it does not finish it.
 *
 * It is a tool for finding work, not a guard. The guard is verify-en-arabic.mjs, and it
 * only sees static routes, which is why the dynamic mirrors below have no budget anywhere.
 *
 * WHAT THE OUTPUT MEANS
 *
 *   record    A data file under features/<name>/data or a content module. Arabic here is
 *             correct until someone writes the English as content, reviewed as content.
 *   chrome    A component, a lib module or a page. Arabic here is a defect: it is our copy
 *             and it cannot follow the locale from where it sits.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

const ARABIC = /[\u0600-\u06FF]/;
const CHROME_ONLY = process.argv.includes("--chrome");
const ROOTS = ["src/app", "src/features", "src/components", "src/lib"];

function files(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) files(full, out);
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

/** Record data is content; everything else is chrome that has to follow the locale. */
function kindOf(path) {
  return /\/(data|datasets)\/[^/]+\.tsx?$|\/data\.tsx?$|content\//.test(path) ? "record" : "chrome";
}

const hits = [];
for (const root of ROOTS) {
  for (const file of files(root)) {
    const src = readFileSync(file, "utf8");
    if (!ARABIC.test(src)) continue;
    const lines = src.split("\n");
    let depth = 0;
    for (let index = 0; index < lines.length; index += 1) {
      const declaration = /^(?:export\s+)?(?:const|let)\s+([A-Za-z0-9_]+)\s*(?::[^=]+)?=\s*[[{]/.exec(lines[index]);
      if (depth === 0 && declaration) {
        let nesting = 0;
        const body = [];
        for (let cursor = index; cursor < lines.length; cursor += 1) {
          for (const character of lines[cursor]) {
            if (character === "[" || character === "{") nesting += 1;
            else if (character === "]" || character === "}") nesting -= 1;
          }
          body.push(lines[cursor]);
          if (nesting <= 0) break;
        }
        const arabic = body.filter(
          (line) => ARABIC.test(line) && !line.trim().startsWith("//") && !line.trim().startsWith("*"),
        );
        const bilingual = body.some((line) => /^\s*ar\s*:/.test(line)) && body.some((line) => /^\s*en\s*:/.test(line));
        if (arabic.length && !bilingual) {
          const path = relative("src", file);
          hits.push({ path, name: declaration[1], kind: kindOf(path), arabic: arabic.length, line: index + 1 });
        }
        index += body.length - 1;
        continue;
      }
      for (const character of lines[index]) {
        if (character === "{" || character === "[") depth += 1;
        else if (character === "}" || character === "]") depth -= 1;
      }
    }
  }
}

const rows = CHROME_ONLY ? hits.filter((hit) => hit.kind === "chrome") : hits;
rows.sort((a, b) => b.arabic - a.arabic);
for (const row of rows) console.log(`${String(row.arabic).padStart(4)} ar  ${row.kind.padEnd(6)}  ${row.path}:${row.line}  ${row.name}`);
const chrome = hits.filter((hit) => hit.kind === "chrome");
const record = hits.filter((hit) => hit.kind === "record");
console.log(
  `\n${hits.length} blocks: ${chrome.length} chrome (ours to fix), ${record.length} record data (content, not chrome)`,
);
