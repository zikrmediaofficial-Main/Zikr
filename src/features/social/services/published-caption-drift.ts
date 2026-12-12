/**
 * The caption a row is about to publish, against the caption already on the
 * video it published last time.
 *
 * Why it exists: a queue row carries its caption in `body`, written once when
 * the row was queued. When a description is corrected on the video afterwards,
 * the row keeps the old text and the next republish puts it back on a live page.
 * On 12 December eight films were corrected by hand and every one of their rows
 * still held the wrong verse list; nothing in the publish path would have
 * noticed, and the next retry would have undone the fix silently.
 *
 * The rule: a silent overwrite becomes a refusal. The row fails with the first
 * differing line from each side, so the fix is obvious, and nothing is sent to a
 * provider. A row with no prior successful YouTube publish is never checked: its
 * caption is the only caption there is.
 *
 * A caution for whoever verifies a repair: YouTube can accept a description
 * update, echo the new text back in its response, and still serve the OLD
 * description on reads for several minutes (SZp0o0zSZVI, 12 December). A check
 * run straight after a write can therefore see its own shadow, so any
 * verification of a description repair belongs well after the last write.
 */

export type CaptionDrift = { drift: false } | { drift: true; line: number; bodyLine: string; liveLine: string; message: string };

/** Trailing whitespace and the final newline a provider strips are not drift. */
export function normalizeCaption(value: string | null | undefined): string {
  return (value ?? "")
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, ""))
    .join("\n")
    .replace(/\n+$/g, "")
    .trim();
}

export function describeCaptionDrift(
  body: string | null | undefined,
  liveDescription: string | null | undefined,
): CaptionDrift {
  const next = normalizeCaption(body);
  const live = normalizeCaption(liveDescription);
  if (next === live) return { drift: false };
  const nextLines = next.split("\n");
  const liveLines = live.split("\n");
  const total = Math.max(nextLines.length, liveLines.length);
  for (let index = 0; index < total; index += 1) {
    const nextLine = nextLines[index] ?? "";
    const liveLine = liveLines[index] ?? "";
    if (nextLine === liveLine) continue;
    const line = index + 1;
    return {
      drift: true,
      line,
      bodyLine: nextLine,
      liveLine,
      message:
        "The caption this row would publish differs from the description already on the video, at line " +
        line +
        ". The row says: " +
        (nextLine || "(nothing)") +
        " The video says: " +
        (liveLine || "(nothing)") +
        ". The row was held before any provider request; align the row body with the live description, or update the video deliberately, then retry.",
    };
  }
  return { drift: false };
}
