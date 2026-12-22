import { CLAY_MANIFESTS, type ClayManifestEntry } from "../data/clay-manifest-index.generated";

/**
 * Which manifest a finished film was built from, decided by the film's own sha256.
 *
 * The placement route used to be given the manifest path by the admin panel, and a hand-typed path is a
 * field that gets filled with the nearest-looking manifest - the false pass the verse gate exists to stop.
 * The sha is the tie: the approver signs the film by its sha256, the publisher re-hashes the bytes, and a
 * manifest declares the sha of the film it builds. So the manifest is evidence rather than a string.
 *
 * A sha that matches no manifest refuses, and a sha that matches more than one refuses rather than picking.
 * Refusing with the reason named is the whole point: a resolver that guessed would make the verse gate
 * check the wrong cards and report a pass.
 */
export type ClayManifestResolution =
  | { ok: true; manifestPath: string }
  | { ok: false; reason: "manifest_not_resolvable" | "manifest_ambiguous"; message: string; matches: string[] };

export function resolveManifestPathForFilmSha(
  filmSha256: string,
  index: readonly ClayManifestEntry[] = CLAY_MANIFESTS,
): ClayManifestResolution {
  const sha = typeof filmSha256 === "string" ? filmSha256.trim().toLowerCase() : "";
  const matches = sha
    ? index.filter((entry) => entry.filmSha256 === sha).map((entry) => entry.manifestPath)
    : [];

  if (matches.length === 1) return { ok: true, manifestPath: matches[0] };

  if (matches.length === 0) {
    return {
      ok: false,
      reason: "manifest_not_resolvable",
      message:
        "No manifest in the repo declares this film's sha256, so the verse gate cannot be told which cards " +
        "the film was built from. Add film_sha256 to the manifest that builds it, or place the film from a " +
        "build whose manifest carries it.",
      matches: [],
    };
  }

  return {
    ok: false,
    reason: "manifest_ambiguous",
    message: `More than one manifest declares this film's sha256 (${matches.join(", ")}), so the verse gate cannot be told which cards to check.`,
    matches,
  };
}
