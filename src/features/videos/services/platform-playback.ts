/**
 * Where a film is played from: the platform that carries it, and our own master only when none does.
 *
 * The owner's instruction, 2027-01-01: the site displays films from the platforms, not from our own
 * storage. So the embed is the default and it is the truth - a film whose platform copy is a different cut
 * from our master still shows the platform, because that is where people watch it and where the channel
 * counts. Our master is the fallback for a film that is not on a platform yet.
 *
 * This file is the pure half: given the ids a row carries, which player does the page render. The page
 * still asks masterAnswers() before it falls back, because a fallback that 404s is worse than an embed.
 */

export type PlatformPlayback = {
  platform: "youtube" | "facebook";
  embedUrl: string;
  /** The film's own page on the platform, for the link beside the player and for the record. */
  watchUrl: string;
};

const YOUTUBE_ID = /^[A-Za-z0-9_-]{6,20}$/;

/** A YouTube film plays in YouTube's own player. */
export function youtubePlayback(youtubeId: string | null | undefined): PlatformPlayback | null {
  const id = typeof youtubeId === "string" ? youtubeId.trim() : "";
  if (!id || !YOUTUBE_ID.test(id)) return null;
  return {
    platform: "youtube",
    embedUrl: "https://www.youtube.com/embed/" + id,
    watchUrl: "https://www.youtube.com/watch?v=" + id,
  };
}

/**
 * A Facebook film plays in Facebook's video plugin.
 *
 * The id a row carries is either a Page post id ("<pageId>_<postId>") or a bare video id, and the two need
 * different URLs. A post id is the only form that builds a video URL without guessing, so that is the one
 * that embeds; a bare id gets no embed rather than a coin flip that renders an empty frame, and the page
 * shows the link instead. Which form our rows carry is a question for the writer, not for this function to
 * paper over.
 */
export function facebookPlayback(
  facebookId: string | null | undefined,
  kind?: "video" | "post" | null,
): PlatformPlayback | null {
  const id = typeof facebookId === "string" ? facebookId.trim() : "";
  if (!id) return null;
  // The kind the record states wins. Without one, the id's own shape is the only evidence there is: a page
  // post id is "<pageId>_<postId>" and a video id is a bare number, so the underscore form embeds and a bare
  // id does not - rather than building a URL that renders an empty frame.
  const resolved: "video" | "post" | null =
    kind === "video" || kind === "post"
      ? kind
      : id.includes("_")
        ? "post"
        : null;
  if (resolved === "post") {
    const parts = id.split("_");
    if (parts.length !== 2 || !/^\d+$/.test(parts[0]) || !/^\d+$/.test(parts[1])) return null;
    const watchUrl = "https://www.facebook.com/" + parts[0] + "/videos/" + parts[1];
    return {
      platform: "facebook",
      embedUrl: "https://www.facebook.com/plugins/video.php?href=" + encodeURIComponent(watchUrl),
      watchUrl,
    };
  }
  if (resolved === "video") {
    if (!/^\d+$/.test(id)) return null;
    const watchUrl = "https://www.facebook.com/video.php?v=" + id;
    return {
      platform: "facebook",
      embedUrl: "https://www.facebook.com/plugins/video.php?href=" + encodeURIComponent(watchUrl),
      watchUrl,
    };
  }
  return null;
}

/**
 * The platform player for a film, YouTube first because that is the platform that carries almost all of
 * them, then Facebook where that is what carries it. Null means the film is on no platform yet, and the
 * page falls back to our own master.
 */
/**
 * The Facebook target a row carries, narrowed.
 *
 * A row's metadata is untyped JSON: the id - and, once the publisher records it, the kind - arrive as
 * `unknown`, and a cast at the call site is how a value that is not a string gets into a URL. So the
 * narrowing happens here, once: anything that is not a non-empty string becomes null, and a kind that is
 * not one of the two the player understands becomes null rather than a guess.
 */
export function readFacebookTarget(
  metadata: Record<string, unknown> | null | undefined,
): { id: string | null; kind: "video" | "post" | null } {
  const text = (value: unknown): string | null =>
    typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
  const id = text(metadata?.facebookPublishedId) ?? text(metadata?.facebookId);
  const rawKind = text(metadata?.facebookPublishedIdKind);
  return { id, kind: rawKind === "video" || rawKind === "post" ? rawKind : null };
}

export function platformPlayback(
  youtubeId: string | null | undefined,
  facebookId: string | null | undefined,
  facebookIdKind?: "video" | "post" | null,
): PlatformPlayback | null {
  return youtubePlayback(youtubeId) ?? facebookPlayback(facebookId, facebookIdKind);
}
