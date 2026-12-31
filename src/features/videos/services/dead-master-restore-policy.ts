/**
 * Restoring a film's master from the release archive when the Cloudinary copy has decayed.
 *
 * On 2026-12-31 a sweep found 79 of 139 completed video requests with no live master: 78 Cloudinary
 * 404s and one whose Supabase hostname no longer resolves. 32 of those have a twin in the release
 * archive whose manifest sha256 begins with the digest the public_id ends in - the same bytes, not a
 * similar file. The rest have nothing to restore from.
 *
 * The repair is one UPDATE per row, and the decisions that keep it honest are here so they are tested
 * without a database:
 *   - a row is only restorable when its digest is embedded in its own public_id and matches the
 *     archive manifest, so a look-alike film can never be substituted for the one that decayed;
 *   - the write is filtered on the dead URL, so it can only touch a row that still points at the
 *     master the plan was built from - an id typed by hand is not evidence of anything;
 *   - nothing here requeues. Restoring a master and putting a film back in a slot are different
 *     decisions, and the second one belongs to a person.
 */

/** The archive the masters were moved to, and the URL shape the factory writes. */
export const MEDIA_RELEASE_TAG = "media-archive-2026-12-20";
export const MEDIA_RELEASE_URL_PREFIX = "https://github.com/zikrmediaofficial-Main/Zikr/releases/download/";

export type DeadMasterRow = {
  id: string;
  category?: string;
  created?: string;
  asset: string;
  bytes?: number;
  sha256: string;
  deadUrl: string;
};

export type RestoreRow = DeadMasterRow & { digest: string; restoreUrl: string };
export type RestorePlan = { restores: RestoreRow[]; refused: Array<{ id: string; reason: string }> };

/**
 * The digest a Cloudinary public_id ends in: the last hyphen-separated run of the file stem, when it
 * is sixteen hex characters. Anything else is not a digest and the row is not restorable.
 */
export function digestFromDeadUrl(deadUrl: string): string | null {
  const value = typeof deadUrl === "string" ? deadUrl.trim() : "";
  if (!value) return null;
  let stem: string;
  try {
    const parsed = new URL(value);
    const segments = parsed.pathname.split("/").filter(Boolean);
    stem = (segments[segments.length - 1] ?? "").replace(/\.mp4$/i, "");
  } catch {
    return null;
  }
  const candidate = stem.includes("-") ? stem.slice(stem.lastIndexOf("-") + 1) : "";
  return /^[a-f0-9]{16}$/i.test(candidate) ? candidate.toLowerCase() : null;
}

/** The release URL for an archived asset. Pinned to the archive tag the rest of the catalog uses. */
export function restoreUrlFor(asset: string, tag: string = MEDIA_RELEASE_TAG): string {
  const name = typeof asset === "string" ? asset.trim() : "";
  if (!name || name.includes("/") || name.includes("\\")) {
    throw new Error("dead-master restore: the archive asset name is missing or is not a plain file name");
  }
  if (!/^[A-Za-z0-9._-]+$/.test(name)) {
    throw new Error("dead-master restore: the archive asset name carries characters a URL path cannot hold: " + name);
  }
  if (!/^[A-Za-z0-9._-]+$/.test(tag)) {
    throw new Error("dead-master restore: the archive tag is not a plain release tag: " + tag);
  }
  return MEDIA_RELEASE_URL_PREFIX + tag + "/" + name;
}

/** The archive manifest's sha256 must begin with the digest the public_id ends in. */
export function digestMatches(digest: string | null, sha256: string): boolean {
  const d = typeof digest === "string" ? digest.trim().toLowerCase() : "";
  const s = typeof sha256 === "string" ? sha256.trim().toLowerCase() : "";
  if (!/^[a-f0-9]{16}$/.test(d) || !/^[a-f0-9]{64}$/.test(s)) return false;
  return s.startsWith(d);
}

/**
 * Build the plan. A row that cannot be restored is refused with its reason rather than dropped, so a
 * dry run says what it could not do as loudly as what it can.
 */
export function planRestore(rows: readonly DeadMasterRow[], tag: string = MEDIA_RELEASE_TAG): RestorePlan {
  const restores: RestoreRow[] = [];
  const refused: Array<{ id: string; reason: string }> = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const id = typeof row?.id === "string" ? row.id.trim() : "";
    if (!id) {
      refused.push({ id: String(row?.id ?? ""), reason: "row has no id" });
      continue;
    }
    if (seen.has(id)) {
      refused.push({ id, reason: "duplicate id in the list" });
      continue;
    }
    seen.add(id);
    if (row.asset === "NO TWIN" || !String(row.asset ?? "").trim()) {
      refused.push({ id, reason: "no archive twin: this film cannot be restored from the release" });
      continue;
    }
    const digest = digestFromDeadUrl(row.deadUrl);
    if (!digest) {
      refused.push({ id, reason: "the dead URL carries no digest in its public_id, so no twin can be proven the same bytes" });
      continue;
    }
    if (!digestMatches(digest, row.sha256)) {
      refused.push({ id, reason: "the archive manifest's sha256 does not begin with the digest in the public_id" });
      continue;
    }
    if (!(Number(row.bytes) > 0)) {
      refused.push({ id, reason: "the archive manifest records no byte size for this asset" });
      continue;
    }
    restores.push({ ...row, id, digest, restoreUrl: restoreUrlFor(row.asset, tag) });
  }
  return { restores, refused };
}

/** What an apply must say to itself before it writes anything. */
export function confirmationString(count: number, projectRef: string): string {
  return "RESTORE_DEAD_MASTERS " + String(count) + " " + projectRef;
}

/**
 * The per-row guard at apply time: the row must still point at the dead master the plan was built
 * from. A row somebody else has already repaired answers with a reason, not with a write.
 */
export function applyRefusal(row: { video_url: string | null; status: string | null } | null, expectedDeadUrl: string): string | null {
  if (!row) return "no such video request";
  if (row.video_url !== expectedDeadUrl) {
    return "the request no longer points at the dead master this plan was built from (" + String(row.video_url) + ")";
  }
  return null;
}

export type RestoreArgs = { file: string; apply: boolean; confirmation: string; only: string[] };

export function parseRestoreArgs(argv: readonly string[], projectRef: string, defaultFile: string): RestoreArgs {
  let file = defaultFile;
  let apply = false;
  let confirmation = "";
  const only: string[] = [];
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    const next = argv[i + 1];
    if (flag === "--file" && next) { file = next; i += 1; continue; }
    if (flag === "--apply") { apply = true; continue; }
    if (flag === "--confirmation" && next) { confirmation = next; i += 1; continue; }
    if (flag === "--only" && next) { only.push(...next.split(",").map((id) => id.trim()).filter(Boolean)); i += 1; continue; }
    if (flag.startsWith("--")) throw new Error("dead-master restore: unknown flag " + flag);
  }
  if (!projectRef) throw new Error("dead-master restore: the project ref is required for the confirmation string");
  return { file, apply, confirmation, only };
}
