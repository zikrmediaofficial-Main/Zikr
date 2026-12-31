/**
 * Record a handmade film's identity from its own bytes.
 *
 * The publish gate builds its approval fingerprint out of the request's source hash, content hash and
 * film hash, and it refuses a request that cannot produce one: "the source, content or film-file
 * fingerprint is incomplete". A handmade film has no words a template rendered, so its identity is the
 * sha256 of the file - and the manual placement route writes `content.filmSha256` for exactly that
 * reason, so the writer derives the two column hashes from the file rather than from a description.
 *
 * One film placed before that line existed carries none of the three: ae48bdf2, «الحلقة ٦: إبراهيم
 * عليه السلام». Its master resolves, so the three values can be recorded from the file itself. That is
 * not fabrication - it is reading what the file is with the writer's own reader and hash, which is what
 * every other placed film already carries.
 *
 * What this refuses: a request that is not completed or has no master, a master it cannot fetch, a row
 * whose stored hashes disagree with the file (a disagreement is a finding, and it is printed rather
 * than overwritten), and a row that moved while this ran.
 */
import { createHash } from "node:crypto";
import { videoContentHash, sourceHash } from "../providers/content-hash";
import { resolveFilmIdentity } from "./film-identity";

/** The three values the gate's fingerprint is built from. */
export type RecordedFilmIdentity = {
  filmSha256: string;
  sourceHash: string;
  contentHash: string;
};

export type IdentityRequestRow = {
  id: string;
  status?: string | null;
  category?: string | null;
  video_url?: string | null;
  source_hash?: string | null;
  content_hash?: string | null;
  template_version?: string | null;
  content?: unknown;
  updated_at?: string | null;
};

const HEX64 = /^[0-9a-f]{64}$/;

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

/**
 * The three hashes, computed the way the writer computes them.
 *
 * `filmSha256` comes from the file. `resolveFilmIdentity` then reads the film's identity as its own
 * bytes (that is what `filmSha256` means to it), and the two column hashes follow from that identity
 * with the same two functions createVideoGenerationRequest calls. Nothing here is a new rule: if the
 * writer would produce different values for the same row, this is wrong and the test says so.
 */
export function recordFilmIdentity(input: {
  category: string;
  content: Record<string, unknown>;
  fileSha256: string;
}): RecordedFilmIdentity | null {
  const filmSha256 = input.fileSha256.trim().toLowerCase();
  if (!HEX64.test(filmSha256)) return null;
  // Annotated: a spread of a Record plus one literal narrows to the literal alone in this position,
  // and the reader below needs the row's own keys as well as the digest.
  const content: Record<string, unknown> = { ...input.content, filmSha256 };
  const identity = resolveFilmIdentity({ category: input.category, content, description: null });
  const templateVersion = typeof content.templateVersion === "string" && content.templateVersion.trim()
    ? content.templateVersion.trim()
    : "";
  const language = typeof content.language === "string" ? content.language : "ar";
  const style = typeof content.templateAssetKey === "string"
    ? content.templateAssetKey
    : typeof content.style === "string" ? content.style : "";
  const sourceUrl = typeof content.sourceUrl === "string" ? content.sourceUrl : "";
  return {
    filmSha256,
    sourceHash: sourceHash({ sourceId: identity.sourceId, sourceUrl, text: identity.text }),
    contentHash: videoContentHash({
      category: identity.category,
      sourceId: identity.sourceId,
      text: identity.text,
      format: identity.format,
      templateVersion,
      language,
      style,
    }),
  };
}

/**
 * Whether this row may be written at all, before the file is fetched.
 *
 * A request that is not completed, or has no master, has nothing whose bytes could be recorded. A row
 * whose three values are already stored and agree with the file needs nothing.
 */
export function identityRefusal(row: IdentityRequestRow | null): string | null {
  if (!row) return "no such video_generation_requests row";
  if (row.status !== "completed") return `status is ${row.status ?? "null"}; only a completed film has a file to record`;
  if (typeof row.video_url !== "string" || !row.video_url.trim()) return "the request names no master";
  if (!row.category || !row.category.trim()) return "the request names no category";
  return null;
}

/**
 * What the row already carries, and whether it agrees with what the file produces.
 *
 * `agree` needs all three present and equal; `disagree` is a stored value that the file does not
 * produce, which is a finding for a person and never a value to overwrite; `absent` is the row this
 * tool exists for.
 */
export function storedIdentityState(row: IdentityRequestRow, computed: RecordedFilmIdentity): "agree" | "disagree" | "absent" {
  const content = record(row.content);
  const storedFilm = typeof content?.filmSha256 === "string" ? content.filmSha256.trim().toLowerCase() : "";
  const storedSource = typeof row.source_hash === "string" ? row.source_hash.trim().toLowerCase() : "";
  const storedContent = typeof row.content_hash === "string" ? row.content_hash.trim().toLowerCase() : "";
  if (!storedFilm && !storedSource && !storedContent) return "absent";
  if (storedFilm === computed.filmSha256 && storedSource === computed.sourceHash && storedContent === computed.contentHash) return "agree";
  return "disagree";
}

/** The write: the two column hashes and the film hash inside the content record. */
export function identityPatch(row: IdentityRequestRow, computed: RecordedFilmIdentity): {
  source_hash: string;
  content_hash: string;
  content: Record<string, unknown>;
} {
  return {
    source_hash: computed.sourceHash,
    content_hash: computed.contentHash,
    content: { ...(record(row.content) ?? {}), filmSha256: computed.filmSha256 },
  };
}

/**
 * The one approval a hand-placed film may actually carry: the publication to its channel.
 *
 * The owner's decision is that a channel approval and a site approval are the same approval. For a film
 * placed by hand there is no render QA record and no named reviewer; what exists is the moment it went
 * out on YouTube or Facebook. That is evidence, not an assumption - it has a platform, a time and a
 * queue row - and a film with no such record has no approval of any kind.
 */
export type ChannelPublicationEvidence = {
  rowId: string;
  platforms: string[];
  publishedAt: string;
};

export function channelPublicationEvidence(rows: ReadonlyArray<{
  id: string;
  status?: string | null;
  target_platforms?: string[] | null;
  published_at?: string | null;
}>): ChannelPublicationEvidence | null {
  for (const row of rows) {
    if (row.status !== "published") continue;
    const publishedAt = typeof row.published_at === "string" ? row.published_at.trim() : "";
    if (!publishedAt || !Number.isFinite(Date.parse(publishedAt))) continue;
    const platforms = (row.target_platforms ?? []).filter((platform): platform is string => typeof platform === "string" && platform.trim().length > 0);
    if (platforms.length === 0) continue;
    return { rowId: row.id, platforms, publishedAt };
  }
  return null;
}

export type RecordIdentityArgs = { ids: string[]; apply: boolean; confirmation: string; acceptReplacedMaster: boolean };

export function parseRecordIdentityArgs(argv: string[], projectRef: string): RecordIdentityArgs {
  const ids: string[] = [];
  let apply = false;
  let confirmation = "";
  let acceptReplacedMaster = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--apply") apply = true;
    // A replaced master makes the stored values disagree with the file. Recording the file's own digest
    // is factual; overwriting a disagreement without saying so is not, so this is a separate, explicit
    // act and the job prints both sets of values when it is used.
    else if (arg === "--accept-replaced-master") acceptReplacedMaster = true;
    else if (arg === "--ids") ids.push(...String(argv[++i] ?? "").split(",").map((value) => value.trim()).filter(Boolean));
    else if (arg === "--confirmation") confirmation = String(argv[++i] ?? "").trim();
    else if (!arg.startsWith("--")) ids.push(arg);
  }
  const unique = [...new Set(ids)];
  if (unique.length === 0) throw new Error("Pass --ids with one or more video_generation_requests ids.");
  for (const id of unique) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
      throw new Error(`Not a request id: ${id}`);
    }
  }
  if (apply) {
    const expected = `RECORD_FILM_IDENTITY ${unique.length} ${projectRef}`;
    if (confirmation !== expected) {
      throw new Error(`Refusing to write without the exact confirmation. Type: ${expected}`);
    }
  }
  return { ids: unique, apply, confirmation, acceptReplacedMaster };
}

/** The digest of the bytes, which is the only thing here that cannot be derived. */
export async function sha256OfUrl(url: string): Promise<string> {
  const response = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(120_000) });
  if (!response.ok) throw new Error(`the master answered ${response.status}`);
  const digest = createHash("sha256");
  const buffer = Buffer.from(await response.arrayBuffer());
  digest.update(buffer);
  return digest.digest("hex");
}
