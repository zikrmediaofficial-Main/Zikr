/**
 * What the site says the app version is, and where that number comes from.
 *
 * The number a reader sees must be the version of the artefact the download link actually serves.
 * It used to be `packageJson.version` - a statement about the source tree, rendered on every page
 * as "App version" - while /api/download/android served whatever release the selector picked. On
 * 22 December 2026 the footer said 1.1.25, the download redirected to v1.1.24, and /releases/tags/
 * v1.1.25 was a 404: a version badge naming an artefact that did not exist.
 *
 * So the badge reads /api/app-version - the same endpoint the download link resolves through - and
 * when that endpoint cannot answer, it says so. It never falls back to package.json, because a
 * fallback to a different fact is how the two numbers drifted apart in the first place.
 */

export type AppVersionPayload = {
  version?: string | null;
  tag?: string | null;
  publishedAt?: string | null;
  error?: string | null;
};

export type AdvertisedAppVersion =
  | { kind: "version"; version: string; tag: string; publishedAt: string | null }
  | { kind: "unavailable"; reason: string };

/** `v1.1.24` and `1.1.24` are the same release; the payload must not disagree with itself. */
export function versionOfTag(tag: string): string {
  return tag.trim().replace(/^v/i, "");
}

/**
 * Read the endpoint's answer into either a version to show or a stated reason not to.
 *
 * A payload whose `version` disagrees with its own `tag` is refused rather than displayed: the two
 * fields come from one release, so a disagreement means the endpoint is not describing an artefact
 * and the honest answer is that the version is unknown.
 */
export function readAdvertisedAppVersion(payload: AppVersionPayload | null | undefined): AdvertisedAppVersion {
  if (!payload) return { kind: "unavailable", reason: "no answer" };
  if (payload.error) return { kind: "unavailable", reason: "the release lookup failed" };
  const tag = typeof payload.tag === "string" ? payload.tag.trim() : "";
  const version = typeof payload.version === "string" ? payload.version.trim() : "";
  if (!tag || !version) return { kind: "unavailable", reason: "no release names a version" };
  if (versionOfTag(tag) !== versionOfTag(version)) {
    return { kind: "unavailable", reason: "the release disagrees with itself" };
  }
  return {
    kind: "version",
    version: versionOfTag(version),
    tag,
    publishedAt: typeof payload.publishedAt === "string" ? payload.publishedAt : null,
  };
}

/** The badge text. Never a number the endpoint did not give. */
export function appVersionLabel(advertised: AdvertisedAppVersion, isEnglish: boolean): string {
  if (advertised.kind === "version") return advertised.version;
  return isEnglish ? "unavailable" : "غير متاح";
}
