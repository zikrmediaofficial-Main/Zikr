/**
 * The one shape in which a raw img is allowed in application code.
 *
 * Art direction cannot be expressed with next/image: it renders a single img with one src, so
 * avif/webp negotiation with per-width files has to be a picture element with source children.
 * The exception is therefore semantic rather than a file allowlist: an img qualifies only when
 * it is the only img inside a picture element that carries at least two source elements with
 * different type attributes. Everything else still fails, including another img in the same file.
 *
 * A lint suppression is allowed only on the line immediately above an img that qualifies, so a
 * suppression cannot be parked above an image the rule would otherwise reject.
 */
const SOURCE_TYPE = /<source\b[^>]*\btype\s*=\s*(?:"([^"]*)"|'([^']*)'|\{([^}]*)\})/g;
const PICTURE_BLOCK = /<picture\b[\s\S]*?<\/picture>/g;

function lineOf(source, index) {
  return source.slice(0, index).split("\n").length;
}

/** Line numbers (1-based) of img tags that satisfy the art-direction shape. */
export function qualifyingImageLines(source) {
  const qualifying = new Set();
  for (const block of source.matchAll(PICTURE_BLOCK)) {
    const text = block[0];
    const types = new Set();
    for (const match of text.matchAll(SOURCE_TYPE)) {
      const type = (match[1] ?? match[2] ?? match[3] ?? "").trim().replace(/^["']|["']$/g, "");
      if (type) types.add(type);
    }
    const images = [...text.matchAll(/<img\b/g)];
    if (types.size < 2 || images.length !== 1) continue;
    qualifying.add(lineOf(source, block.index + images[0].index));
  }
  return qualifying;
}

/** Problems found in one source file, as ready-to-print messages. */
export function imageRuleProblems(file, source) {
  const problems = [];
  const qualifying = qualifyingImageLines(source);
  const lines = source.split("\n");

  for (const match of source.matchAll(/<img\b/g)) {
    const line = lineOf(source, match.index);
    if (!qualifying.has(line)) {
      problems.push(
        `Raw <img> outside a picture with art direction: ${file}:${line} (an img is allowed only as the only img inside a picture with at least two differently typed sources)`,
      );
    }
  }

  lines.forEach((text, index) => {
    if (!/@next\/next\/no-img-element/.test(text)) return;
    let next = index + 1;
    while (next < lines.length && lines[next].trim() === "") next += 1;
    const nextIsQualifyingImage = next < lines.length && /^\s*<img\b/.test(lines[next]) && qualifying.has(next + 1);
    if (!nextIsQualifyingImage) {
      problems.push(`Image lint suppression not above a qualifying art-direction img: ${file}:${index + 1}`);
    }
  });

  return problems;
}
