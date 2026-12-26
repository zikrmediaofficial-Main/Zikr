/**
 * Why a request must not be put on the social queue, when the reason is the request itself.
 *
 * A QA render is a film made to check the factory, not a film for the channel: the worker refuses to
 * register one in the public catalog and refuses to queue one, in two places, by design. On
 * 2026-12-26 a QA-only request was found sitting on the publish queue - row 7d355cfd, request
 * da469fb1, `qaOnly: true`, automation key `quran-qa:12:108` - deferring every slot with "the video is
 * not registered in the public catalog yet". The gate was right; the row was the anomaly.
 *
 * The worker's own enqueue already refuses these, so the row was written by something else. The only
 * code in the repository that knows the word `qaOnly` was the worker, which means every other writer
 * could queue one and none of them would notice. So the refusal lives here, where any writer can reach
 * it, instead of in the writer that was guessed at.
 *
 * What is NOT known, and is deliberately not claimed: which writer created that row on 23 December.
 * The row's metadata carries none of the fields the worker's enqueue writes, so it was not the worker;
 * beyond that the instance could not be named, and this closes the class instead.
 */
export function queueRefusalForRequestContent(content: unknown): string | null {
  const record = content && typeof content === "object" && !Array.isArray(content)
    ? content as Record<string, unknown>
    : null;
  if (record?.qaOnly === true) {
    return "the request is a QA-only render: it is deliberately not registered in the public catalog and not queued";
  }
  return null;
}
