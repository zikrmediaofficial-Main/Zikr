/**
 * The Arabic caption track a published film carries.
 *
 * Until now the pipeline uploaded no caption track at all: `videos.insert` was called with
 * `part=snippet,status` and nothing else, so the transcript YouTube shows on every film is its own
 * speech recognition of the audio. That is why a film whose narration was wrong also had a wrong
 * transcript, and why a film whose narration was right had a right one - the transcript was only ever
 * a measurement of the audio, never a statement of the content.
 *
 * On 2026-12-19 that cost a whole film. JuOV5ssu4KA went public at 09:32:02Z with an empty card and a
 * narration of the template's own boilerplate; its auto-generated track faithfully transcribed the
 * boilerplate. A real track built from the same string the card draws cannot drift from the card,
 * cannot depend on a recogniser hearing Arabic TTS correctly, and says what the film says.
 *
 * The text is the card's text, and the source line follows it. Two surfaces, one string.
 */

export type CaptionTrackInput = {
  /** The string the card draws: the dhikr, the verse, the hadith matn. */
  text: string;
  /** The attribution line that belongs under it, e.g. «رياض الصالحين ١٤٥١ — رواه مسلم». */
  sourceLine?: string | null;
  /** The film's runtime, so the cues span exactly the film. */
  durationSeconds: number;
};

export type CaptionCue = { startSeconds: number; endSeconds: number; text: string };

/** WebVTT timestamps are `HH:MM:SS.mmm`; a comma decimal is SRT and is rejected by the API. */
export function vttTimestamp(seconds: number): string {
  const total = Math.max(0, Number(seconds) || 0);
  const whole = Math.floor(total);
  const millis = Math.round((total - whole) * 1000);
  const hh = Math.floor(whole / 3600);
  const mm = Math.floor((whole % 3600) / 60);
  const ss = whole % 60;
  const pad = (value: number, width: number) => String(value).padStart(width, "0");
  // A rounded millisecond can carry into the next second; carry it rather than printing .1000.
  const carried = millis === 1000 ? { hh, mm, ss: ss + 1, millis: 0 } : { hh, mm, ss, millis };
  return pad(carried.hh, 2) + ":" + pad(carried.mm, 2) + ":" + pad(carried.ss, 2) + "." + pad(carried.millis, 3);
}

/**
 * Break the text into cues the way the film speaks it: one cue per sentence, each held for its share
 * of the runtime by character count. A single sentence is one cue spanning the whole film, which is
 * what a ten-second dhikr is.
 */
export function planCaptionCues(input: CaptionTrackInput): CaptionCue[] {
  const declared = Number(input.durationSeconds) || 0;
  const body0 = String(input.text ?? "").trim();
  const source0 = String(input.sourceLine ?? "").trim();
  // A row that does not know its runtime still gets a track: one cue holding the whole string, with the
  // source line on its own line. Guessing a runtime would put the source line at a timestamp the film
  // never reaches, which is the one thing worse than a plain cue.
  if (declared <= 0) {
    const joined = [body0, source0].filter(Boolean).join("\n");
    return joined ? [{ startSeconds: 0, endSeconds: 600, text: joined }] : [];
  }
  const duration = Math.max(0.5, declared);
  const body = String(input.text ?? "").trim();
  const source = String(input.sourceLine ?? "").trim();
  // The source line is its own cue, at the end, held for the last fifth of the film - the card draws
  // it under the text for the same reason: it belongs to the film and it is not the content.
  const sourceWindow = source ? Math.min(4, Math.max(1.5, duration * 0.2)) : 0;
  const bodyWindow = Math.max(0.5, duration - sourceWindow);
  const sentences = body
    .split(/(?<=[.؟!،:])\s+/u)
    .map((part) => part.trim())
    .filter(Boolean);
  const parts = sentences.length ? sentences : body ? [body] : [];
  const totalChars = parts.reduce((sum, part) => sum + part.length, 0) || 1;
  const cues: CaptionCue[] = [];
  let cursor = 0;
  for (const part of parts) {
    const span = (part.length / totalChars) * bodyWindow;
    cues.push({ startSeconds: cursor, endSeconds: cursor + span, text: part });
    cursor += span;
  }
  if (source) {
    cues.push({ startSeconds: Math.max(0, duration - sourceWindow), endSeconds: duration, text: source });
  }
  return cues;
}

/** The caption file the API is given. Empty when there is nothing to say. */
export function buildCaptionTrackVtt(input: CaptionTrackInput): string {
  const cues = planCaptionCues(input);
  if (!cues.length) return "";
  const blocks = cues.map((cue, index) =>
    String(index + 1) + "\n" + vttTimestamp(cue.startSeconds) + " --> " + vttTimestamp(cue.endSeconds) + "\n" + cue.text,
  );
  return "WEBVTT\n\n" + blocks.join("\n\n") + "\n";
}

export type CaptionTrackOutcome =
  | { set: true; captionId: string | null }
  | { set: false; error: string; permissionDenied: boolean };

/**
 * Upload the track, and report what the API answered rather than throwing.
 *
 * The film is already uploaded when this runs, so a caption that fails must never turn into a retry:
 * the retry would upload the film a second time. The caller records the outcome.
 *
 * `captions.insert` needs `youtube.force-ssl`; `youtube.upload` covers the film and the thumbnail and
 * not the captions. A grant without it answers 403 `insufficientPermissions`, which is reported here
 * as `permissionDenied` so the caller can say that instead of "the caption failed".
 */
export async function uploadYouTubeCaptionTrack(
  videoId: string,
  accessToken: string,
  input: CaptionTrackInput & { language?: string; name?: string },
): Promise<CaptionTrackOutcome> {
  const vtt = buildCaptionTrackVtt(input);
  if (!vtt) return { set: false, error: "there is no text to caption", permissionDenied: false };
  const boundary = "zikr-caption-" + Math.random().toString(36).slice(2) + Date.now().toString(36);
  const metadata = JSON.stringify({
    snippet: {
      videoId,
      language: input.language ?? "ar",
      name: input.name ?? "العربية",
      isDraft: false,
    },
  });
  const body =
    "--" + boundary + "\r\n" +
    "Content-Type: application/json; charset=UTF-8\r\n\r\n" +
    metadata + "\r\n" +
    "--" + boundary + "\r\n" +
    "Content-Type: text/vtt; charset=UTF-8\r\n\r\n" +
    vtt + "\r\n" +
    "--" + boundary + "--\r\n";
  try {
    const response = await fetch(
      "https://www.googleapis.com/upload/youtube/v3/captions?part=snippet&uploadType=multipart",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "multipart/related; boundary=" + boundary,
        },
        body,
        signal: AbortSignal.timeout(60_000),
      },
    );
    const text = await response.text().catch(() => "");
    if (!response.ok) {
      const permissionDenied = response.status === 403 && /insufficientPermissions|insufficient permission/i.test(text);
      return {
        set: false,
        error: "captions.insert failed (HTTP " + response.status + "): " + text.slice(0, 400),
        permissionDenied,
      };
    }
    let captionId: string | null = null;
    try {
      const parsed = JSON.parse(text) as { id?: string };
      captionId = typeof parsed.id === "string" ? parsed.id : null;
    } catch {
      captionId = null;
    }
    return { set: true, captionId };
  } catch (error) {
    return { set: false, error: error instanceof Error ? error.message : String(error), permissionDenied: false };
  }
}

/** What the API says the film carries now, so the caller reports a reading and not an intention. */
export async function listYouTubeCaptionTracks(
  videoId: string,
  accessToken: string,
): Promise<{ ok: true; tracks: Array<{ id: string; language: string; name: string; kind: string }> } | { ok: false; error: string }> {
  try {
    const response = await fetch(
      "https://www.googleapis.com/youtube/v3/captions?part=snippet&videoId=" + encodeURIComponent(videoId),
      { headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(20_000) },
    );
    const text = await response.text().catch(() => "");
    if (!response.ok) return { ok: false, error: "captions.list failed (HTTP " + response.status + "): " + text.slice(0, 300) };
    const body = JSON.parse(text) as { items?: Array<{ id?: string; snippet?: { language?: string; name?: string; trackKind?: string } }> };
    return {
      ok: true,
      tracks: (body.items ?? []).map((item) => ({
        id: String(item.id ?? ""),
        language: String(item.snippet?.language ?? ""),
        name: String(item.snippet?.name ?? ""),
        kind: String(item.snippet?.trackKind ?? ""),
      })),
    };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
