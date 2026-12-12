/**
 * Whose footage a render is, in one place, because two screens depend on the answer.
 *
 * The negative burned-in text screen exists to catch someone else's lettering inside footage we
 * licensed or found: a clip-library video that already carries captions. Applied to our own
 * generated art it answers a question nobody asked, and on our clay footage it answers yes to
 * texture, which is how two good published episodes came to fail their own gate.
 *
 * So provenance is decided once, here, from what the request recorded about itself, and both the
 * render path and the revalidation pass consult this instead of each deciding for themselves.
 */

export type RenderProvenance = "own" | "third_party";

export type ProvenanceSource = {
  content?: Record<string, unknown> | null;
};

/**
 * Third-party means the pixels came from a clip we did not make. The clip library records the
 * rights of every clip it hands out, so its presence is the evidence; a provider name alone is not,
 * because our own generative renders also name a provider.
 */
export function renderProvenance(row: ProvenanceSource): RenderProvenance {
  const content = row.content ?? {};
  if (content.clipLibraryRights && typeof content.clipLibraryRights === "object") return "third_party";
  const provider = typeof content.aiProvider === "string" ? content.aiProvider.trim().toLowerCase() : "";
  if (provider === "clip_library") return "third_party";
  return "own";
}

/**
 * Which text screen applies. Third-party footage keeps the negative screen; our own art gets the
 * positive caption band check, so the screen keeps teeth on the footage we make most of instead of
 * being skipped for it.
 */
export function textScreenFor(provenance: RenderProvenance): "provider-negative" | "own-caption-positive" {
  return provenance === "third_party" ? "provider-negative" : "own-caption-positive";
}
