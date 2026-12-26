/**
 * What film a row is about to publish, identified by its bytes.
 *
 * The publish approval used to be bound to a master URL: `buildVideoApprovalSnapshotHash` hashed the
 * URL along with the source and content hashes, so the approval described a URL rather than a film.
 * That held together while every master lived on Cloudinary. On 2026-12-20 the media archive copied
 * every master to the GitHub release, the queue rows were reconciled to the release URL, and #1598
 * taught the four-URL comparison to match by file identity across hosts - but the fingerprint derived
 * from that URL was not taught the same thing. So the repair that fixed the URL disagreement created
 * a fingerprint disagreement on every row it touched: on 2026-12-21 row 14c2c009 was refused at its
 * 06:00Z slot for the URL and again before its 16:00Z slot for the fingerprint, with the same film on
 * every row.
 *
 * The answer is not to make the URL comparison cleverer. It is to stop asking a URL what a film is.
 * A file is identified by its sha256, and this module resolves that digest for both halves of the
 * question:
 *
 *   - the file the publisher is about to upload, from the release asset's own digest when the URL is
 *     a GitHub release asset, and otherwise by reading the bytes and hashing them;
 *   - the file the approval describes, from the digest the row records for it.
 *
 * A row whose approval records no digest is not verifiable and is refused by name rather than falling
 * back to a URL hash, because a fallback to the thing that just failed is how this class survived one
 * repair already.
 */

import { createHash } from "node:crypto";

const SHA256 = /^[a-f0-9]{64}$/i;

/** The media archive names each copied master with the first 16 hex of its sha256. */
/**
 * The media archive names each copied master with the first 16 hex of its sha256.
 *
 * Two shapes exist, and both are the same statement. A factory render is named by its digest already
 * (`auto-adhkar-morning-17-0c3d458ac98a0af1`), so the archive leaves it alone. A render whose name
 * carries no digest (`auto-adhkar-evening-16-...`) keeps the name it had and the archive appends an
 * 8-hex tag of its own, so the digest prefix sits one group further in. A handmade film
 * (`saleh-ep5-0b9514b0`, `lut-ep1-b4b22a4c`) carries a name and an 8-hex tag and no digest at all,
 * which is why the tag alone is never accepted: the digest has to begin with it.
 */
const ARCHIVE_TAG = /-([0-9a-f]{16})(?:-[0-9a-f]{8,16})?$/i;

export type MasterDigestSource = "recorded" | "release-asset" | "downloaded";

export type MasterDigest = {
  sha256: string;
  source: MasterDigestSource;
};

export function isFileSha256(value: unknown): value is string {
  return typeof value === "string" && SHA256.test(value.trim());
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/**
 * The digest the row says it approved.
 *
 * A handmade episode records `manualEpisodeApproval.fileSha256`, and that is the only place a file
 * digest has ever been written for a row. Generated films record `approvedFileSha256` from the moment
 * this module exists; before that they recorded nothing, which is the state `resolveApprovedDigest`
 * below is honest about.
 */
export function recordedMasterDigest(requestContent: unknown): string | null {
  const content = asRecord(requestContent);
  if (!content) return null;
  const manual = asRecord(content.manualEpisodeApproval);
  if (isFileSha256(manual?.fileSha256)) return String(manual?.fileSha256).trim().toLowerCase();
  if (isFileSha256(content.approvedFileSha256)) return String(content.approvedFileSha256).trim().toLowerCase();
  const qa = asRecord(content.automatedVideoQa);
  if (isFileSha256(qa?.fileSha256)) return String(qa?.fileSha256).trim().toLowerCase();
  return null;
}

/**
 * The 16-hex tag the archive appends to a copied master's name.
 *
 * `auto-7ad2822c-...-b56423f96f2ad8c5.mp4` was copied from a render whose sha256 begins
 * `b56423f96f2ad8c5`, so the name states the first 64 bits of the digest of the bytes it names.
 * That is not a substitute for a recorded digest, and it is not treated as one here: it is the
 * weakest evidence this module accepts, it is only consulted for rows approved before any digest was
 * recorded, and it is checked against the digest of the file that is actually about to be published,
 * so a file swapped under that name fails.
 */
export function filenameDigestTag(url: string | null | undefined): string | null {
  const value = typeof url === "string" ? url.trim() : "";
  if (!value) return null;
  let pathname: string;
  try {
    pathname = new URL(value).pathname;
  } catch {
    return null;
  }
  const base = pathname.split("/").filter(Boolean).pop() ?? "";
  const withoutExtension = base.replace(/\.[A-Za-z0-9]+$/, "");
  const match = ARCHIVE_TAG.exec(withoutExtension);
  return match ? match[1].toLowerCase() : null;}

/**
 * Every 16-hex tag a master's name carries at its tail.
 *
 * A copied master's name can end in two of them: the film hash the render gave it, then the digest
 * the archive appended. On 2026-12-26 both fresh Quran films were refused with "the approved name
 * carries 64e93968a663e3eb" and "carries de4a422bb266679e" while the bytes hashed to 98e2843a... and
 * 0716a792... - the two film hashes were read as digests. ARCHIVE_TAG matches the first of the pair,
 * so the digest that sits after it was never consulted.
 *
 * The digest is the one the bytes agree with, so both trailing tags are candidates and the file is
 * accepted when its sha256 begins with any of them. filenameDigestTag keeps its single answer for the
 * callers that only ask what a name states.
 */
export function filenameDigestTags(url: string | null | undefined): string[] {
  const value = typeof url === "string" ? url.trim() : "";
  if (!value) return [];
  let pathname: string;
  try {
    pathname = new URL(value).pathname;
  } catch {
    return [];
  }
  const base = pathname.split("/").filter(Boolean).pop() ?? "";
  const withoutExtension = base.replace(/\.[A-Za-z0-9]+$/, "");
  const tags: string[] = [];
  for (const segment of withoutExtension.split("-").slice(-2)) {
    if (/^[0-9a-f]{16}$/i.test(segment)) tags.push(segment.toLowerCase());
  }
  return tags;
}

/** `https://github.com/<owner>/<repo>/releases/download/<tag>/<asset>`, or null for any other URL. */
export function releaseAssetOf(url: string | null | undefined): { owner: string; repo: string; tag: string; asset: string } | null {
  const value = typeof url === "string" ? url.trim() : "";
  if (!value) return null;
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return null;
  }
  if (parsed.hostname.toLowerCase() !== "github.com") return null;
  const parts = parsed.pathname.split("/").filter(Boolean).map(decodeURIComponent);
  if (parts.length !== 6 || parts[2] !== "releases" || parts[3] !== "download") return null;
  return { owner: parts[0], repo: parts[1], tag: parts[4], asset: parts[5] };
}

const releaseDigestCache = new Map<string, Map<string, string> | null>();

/**
 * The digest GitHub publishes for a release asset.
 *
 * One call per release per process: a publish pass handles a handful of rows and every one of them
 * names the same archive. An unauthenticated call is enough because the release repository is public;
 * a failure returns null rather than throwing, so the caller falls through to reading the bytes.
 */
export async function releaseAssetDigest(
  url: string | null | undefined,
  fetchImpl: typeof fetch = fetch,
): Promise<string | null> {
  const asset = releaseAssetOf(url);
  if (!asset) return null;
  const key = asset.owner + "/" + asset.repo + "@" + asset.tag;
  if (releaseDigestCache.has(key)) {
    return releaseDigestCache.get(key)?.get(asset.asset) ?? null;
  }
  const digests = new Map<string, string>();
  try {
    const response = await fetchImpl(
      "https://api.github.com/repos/" + asset.owner + "/" + asset.repo + "/releases/tags/" + encodeURIComponent(asset.tag),
      {
        headers: {
          accept: "application/vnd.github+json",
          // GitHub refuses a REST call with no User-Agent, and Node's fetch does not always send one.
          "User-Agent": "zikr-site/1.0 (+https://zikrmediaofficial.dpdns.org)",
        },
      },
    );
    if (!response.ok) {
      releaseDigestCache.set(key, null);
      return null;
    }
    const body = await response.json() as { assets?: Array<{ name?: string; digest?: string | null }> };
    for (const entry of body.assets ?? []) {
      const digest = typeof entry.digest === "string" ? entry.digest.trim().toLowerCase() : "";
      if (entry.name && digest.startsWith("sha256:")) digests.set(entry.name, digest.slice("sha256:".length));
    }
  } catch {
    releaseDigestCache.set(key, null);
    return null;
  }
  releaseDigestCache.set(key, digests.size > 0 ? digests : null);
  return digests.get(asset.asset) ?? null;
}

/** Read the bytes at a URL and hash them. The fallback when nothing recorded the digest. */
export async function hashUrlBytes(
  url: string | null | undefined,
  fetchImpl: typeof fetch = fetch,
): Promise<string | null> {
  const value = typeof url === "string" ? url.trim() : "";
  if (!value) return null;
  try {
    const response = await fetchImpl(value);
    if (!response.ok || !response.body) return null;
    const hash = createHash("sha256");
    const reader = response.body.getReader();
    for (;;) {
      const { done, value: chunk } = await reader.read();
      if (done) break;
      if (chunk) hash.update(chunk);
    }
    return hash.digest("hex");
  } catch {
    return null;
  }
}

/**
 * The digest of the file at this URL, without trusting the URL to say what it is.
 *
 * The release's own digest is preferred because it is the archive's statement about the bytes it
 * stored, and it costs one API call for the whole pass. Reading the file is the fallback, and it is
 * the same read the upload then does.
 */
export async function publishedMasterDigest(
  url: string | null | undefined,
  options: { fetchImpl?: typeof fetch; preferBytes?: boolean } = {},
): Promise<MasterDigest | null> {
  const fetchImpl = options.fetchImpl ?? fetch;
  if (!options.preferBytes) {
    const fromRelease = await releaseAssetDigest(url, fetchImpl);
    if (fromRelease) return { sha256: fromRelease, source: "release-asset" };
  }
  const downloaded = await hashUrlBytes(url, fetchImpl);
  return downloaded ? { sha256: downloaded, source: "downloaded" } : null;
}

export type MasterBytesVerdict =
  | { ok: true; digest: MasterDigest; approvedBy: "recorded" | "filename-tag" }
  | { ok: false; reason: string };

/**
 * Is the file this row is about to publish the file its approval describes?
 *
 * `allowFilenameTag` is the compatibility door for rows approved before any digest was recorded, and
 * it is deliberately a parameter rather than the default: a caller that wants the strict rule passes
 * false, and the refusal then names the missing digest instead of quietly accepting a name.
 */
export async function verifyApprovedMasterBytes(input: {
  videoUrl: string | null | undefined;
  requestContent: unknown;
  allowFilenameTag: boolean;
  fetchImpl?: typeof fetch;
  preferBytes?: boolean;
}): Promise<MasterBytesVerdict> {
  const recorded = recordedMasterDigest(input.requestContent);
  const tags = input.allowFilenameTag ? filenameDigestTags(input.videoUrl) : [];
  if (!recorded && tags.length === 0) {
    return {
      ok: false,
      reason: "the approval records no file digest and the master's name carries none, so the file cannot be verified against the approval",
    };
  }
  const published = await publishedMasterDigest(input.videoUrl, {
    fetchImpl: input.fetchImpl,
    preferBytes: input.preferBytes,
  });
  if (!published) {
    return { ok: false, reason: "the file this row would publish could not be read, so its digest is unknown" };
  }
  if (recorded) {
    if (published.sha256 === recorded) {
      return { ok: true, digest: published, approvedBy: "recorded" };
    }
    return {
      ok: false,
      reason: "the published file's sha256 is " + published.sha256 + " and the approval records " + recorded,
    };
  }
  if (tags.some((candidate) => published.sha256.startsWith(candidate))) {
    return { ok: true, digest: published, approvedBy: "filename-tag" };
  }
  return {
    ok: false,
    reason: "the published file's sha256 is " + published.sha256 + " and the approved name carries " + (tags.join(" or ") || "none"),
  };
}
