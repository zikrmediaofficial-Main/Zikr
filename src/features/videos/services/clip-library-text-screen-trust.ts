import { supabaseServerAdminRequest } from "../../../lib/supabase/admin-rest";
import { renderProvenance, textScreenFor, type ProvenanceSource } from "./render-provenance";

/**
 * Which text screen a render gets, once the clip it uses has been screened.
 *
 * The negative burned-in text screen exists to catch someone else's lettering inside footage we
 * licensed. Every generative provider is switched off, so the footage in play is the site's own clay
 * library, and on that footage the screen answers yes to texture: on 2026-12-16 it rejected three
 * correct renders, and a scan of the library found nine clips it flags with no lettering in any of
 * them (see docs/GUARD_DESIGN_NOTES.md).
 *
 * So the clip's own verdict decides, once, and the render reads it instead of re-running the screen:
 *
 *   clean      -> the positive caption check, because the render still has to draw its own captions
 *   flagged    -> the full negative screen, because a person has not cleared it
 *   null/absent-> the full negative screen, because an unscreened clip must fail closed
 *
 * The screen itself is untouched. It earns its place the moment a provider is switched back on.
 */

export type ClipTextScreenVerdict = "clean" | "flagged" | null;

export type TextScreenMode = "provider-negative" | "own-caption-positive";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** The clip id a request recorded when it took footage from the library. */
export function clipIdFromContent(content: Record<string, unknown> | null | undefined): string | null {
  const rights = content?.clipLibraryRights;
  if (!rights || typeof rights !== "object") return null;
  const clipId = (rights as { clipId?: unknown }).clipId;
  return typeof clipId === "string" && UUID_PATTERN.test(clipId) ? clipId : null;
}

/** Read the stored verdict. Any failure reads as unscreened, which keeps the full screen. */
export async function resolveClipTextScreenVerdict(clipId: string | null): Promise<ClipTextScreenVerdict> {
  if (!clipId) return null;
  try {
    const rows = await supabaseServerAdminRequest<Array<{ text_screen_verdict: string | null }>>(
      `/rest/v1/video_clip_library?id=eq.${encodeURIComponent(clipId)}&select=text_screen_verdict&limit=1`,
      { method: "GET", timeoutMs: 8000, retries: 1 },
    );
    const verdict = rows?.[0]?.text_screen_verdict;
    return verdict === "clean" || verdict === "flagged" ? verdict : null;
  } catch (error) {
    console.warn("[template-video] Clip text-screen verdict unreadable; the full screen applies:", error);
    return null;
  }
}

/** The decision, pure, so it can be asserted without a database. */
export function textScreenForClip(input: {
  provenance: "own" | "third_party";
  clipVerdict: ClipTextScreenVerdict;
}): TextScreenMode {
  if (input.provenance === "own") return textScreenFor("own");
  // Third-party footage: only a clip a person has screened and cleared skips the negative screen.
  return input.clipVerdict === "clean" ? textScreenFor("own") : textScreenFor("third_party");
}

/** The decision for a render, reading the clip's stored verdict when the render used one. */
export async function textScreenForRender(row: ProvenanceSource & { content?: Record<string, unknown> | null }): Promise<TextScreenMode> {
  const provenance = renderProvenance(row);
  const clipVerdict = provenance === "third_party"
    ? await resolveClipTextScreenVerdict(clipIdFromContent(row.content))
    : null;
  return textScreenForClip({ provenance, clipVerdict });
}
