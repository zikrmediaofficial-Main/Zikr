import { supabaseServerAdminRequest } from "@/lib/supabase/admin-rest";
import { PRODUCTION_URL } from "@/lib/site";
import { isVideoContentType } from "@/features/videos/services/video-publish-approval";
import { clearCachePurgeFailure, recordCachePurgeFailure } from "@/features/social/services/cache-purge-failure";

/**
 * "Published" and "visible" are two states, and what sits between them is a cache.
 *
 * The Worker caches public content routes for 24 hours and keys every entry on the version token
 * in public.content_cache_version (id 'public-pages'). The article publisher retires that cache
 * after it publishes, which is why a published article appears without waiting out a TTL. A
 * published *video* never did: the film's catalog row was written with published = true and its
 * youtube_id, the listing query returned it at rank 1, and /videos kept serving the render from
 * before the film existed. Nothing was wrong with the row. Nothing retired the cache.
 *
 * So a successful video publish now bumps the same row and warms the listing it changed. One PATCH
 * and up to four GETs, on the same service-role path the publisher already uses - no new secret,
 * no purge token, no deploy per publish.
 *
 * A bump retires every cached page rather than one family. That is the price of having no mapping
 * to keep in step with the cache allowlist, and it is the same price the article path pays.
 */

const CACHE_VERSION_ID = "public-pages";

/**
 * A purge that did not happen. Distinct from any other retirement failure so the catch below can
 * record it as the named condition the stall guard watches.
 */
export class CachePurgeError extends Error {
  readonly paths: readonly string[];
  /** The host the purge was sent to, and the Worker build that answered. Without these a transient
   *  failure is a mystery: on 20 December the only surviving evidence was the bare word "forbidden",
   *  which our own route does not produce, and nothing recorded which host or build had said it. */
  readonly host?: string;
  readonly build?: string;
  constructor(message: string, paths: readonly string[], detail: { host?: string; build?: string } = {}) {
    super(message);
    this.name = "CachePurgeError";
    this.paths = paths;
    this.host = detail.host;
    this.build = detail.build;
  }
}

/**
 * awaiting_creator: the film was handed to the account owner as a draft and is not
 * published. It is its own outcome because it must not retire the public cache - the
 * cache exists for content readers can reach, and nobody can reach a draft.
 */
export type SocialPublishOutcome = "published" | "awaiting_creator" | "auth_blocked" | "approval_blocked" | "deferred" | "failed";

export type CacheRetirementDeps = {
  /** PATCH the version row. Returns the representation, which must hold exactly one row. */
  patchVersion: (body: { version: number; updated_at: string }) => Promise<unknown>;
  /** The published row's slug, so its own two pages are warmed as well as the listing. */
  readSlug: (contentId: string) => Promise<string | null>;
  fetchImpl: (url: string) => Promise<{ status: number }>;
  /**
   * Delete the cached entries for these paths at the edge.
   *
   * The version token in the key retires everything on a bump - while the token can be read. When
   * the version read fails the Worker falls back to a static token and the key stops changing, so
   * a bump becomes invisible and the TTL is the only invalidation left. The purge is the one thing
   * that still retires a page in that state, because it deletes by path rather than by version.
   */
  purgePaths: (paths: readonly string[]) => Promise<{ purged: number; requested: number }>;
  siteUrl: string;
  now: () => number;
  /**
   * Retire a recorded purge failure once a purge works. Optional so a caller that only cares about
   * the retirement itself does not have to know about the record.
   */
  clearPurgeFailure?: () => Promise<void>;
};

export type CacheRetirementResult =
  | { ok: true; version: string; warmed: number; failed: string[] }
  | { ok: false; reason: string };

/** Every public path a published video changes. The listing is the one that was stale. */
export function videoPublishPaths(slug: string | null | undefined): string[] {
  const paths = ["/videos", "/en/videos"];
  if (typeof slug === "string" && slug.trim()) {
    paths.push(`/videos/${encodeURIComponent(slug.trim())}`, `/en/videos/${encodeURIComponent(slug.trim())}`);
  }
  return paths;
}

/**
 * The Worker build that answered, from the health endpoint.
 *
 * Only called when a purge fails, so a working purge costs no extra request. The build is the one
 * question a failure record could not answer on 20 December: the same route returns a different body
 * from a different build, and production was serving a build several commits behind main.
 */
async function readWorkerBuild(site: string): Promise<string | undefined> {
  try {
    const response = await fetch(`${site}/api/health?cb=${Date.now()}`, { headers: { "cache-control": "no-cache" } });
    if (!response.ok) return undefined;
    const body = (await response.json().catch(() => null)) as { commit?: unknown } | null;
    return typeof body?.commit === "string" ? body.commit.slice(0, 12) : undefined;
  } catch {
    return undefined;
  }
}

export function defaultCacheRetirementDeps(): CacheRetirementDeps {
  return {
    patchVersion: body =>
      supabaseServerAdminRequest<unknown>(`/rest/v1/content_cache_version?id=eq.${CACHE_VERSION_ID}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Prefer: "return=representation" },
        body: JSON.stringify(body),
      }),
    readSlug: async contentId => {
      const rows = await supabaseServerAdminRequest<Array<{ slug?: unknown }>>(
        `/rest/v1/videos?id=eq.${encodeURIComponent(contentId)}&select=slug&limit=1`,
      );
      const slug = Array.isArray(rows) && rows[0] ? rows[0].slug : null;
      return typeof slug === "string" && slug.trim() ? slug.trim() : null;
    },
    purgePaths: async paths => {
      const secret = (process.env.CACHE_PURGE_SECRET ?? "").trim();
      const site = (process.env.SITE_URL || PRODUCTION_URL || "").replace(/\/$/, "");
      const host = (() => {
        try {
          return new URL(site).host;
        } catch {
          return site;
        }
      })();
      // No secret means no purge, and that is said out loud rather than swallowed: the bump below
      // will still retire the cache while the version read works, and will not while it does not.
      if (!secret) throw new CachePurgeError("CACHE_PURGE_SECRET is not set, so a bumped cache cannot be purged", paths, { host });
      // Every attempt names its host, success or failure: a failure that says only "forbidden" cannot
      // be told from a wrong host, a stale build, or a rule in front of the Worker.
      console.log(`[cache-retirement] purge attempt host=${host} paths=${paths.length}`);
      const response = await fetch(`${site}/api/internal/cache/purge`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-zikr-cache-purge": secret },
        body: JSON.stringify({ paths: [...paths] }),
      });
      if (!response.ok) {
        const detail = await response.text().catch(() => "");
        const build = await readWorkerBuild(site);
        console.error(`[cache-retirement] purge failed host=${host} status=${response.status} build=${build ?? "unknown"} body=${detail.slice(0, 120)}`);
        throw new CachePurgeError(
          `cache purge failed: HTTP ${response.status} ${detail.slice(0, 200)} (host ${host}${build ? `, build ${build}` : ""})`,
          paths,
          { host, build },
        );
      }
      console.log(`[cache-retirement] purge ok host=${host} paths=${paths.length}`);
      await clearCachePurgeFailure().catch(error => {
        console.error("[cache-retirement] could not clear the purge failure record:", error instanceof Error ? error.message : String(error));
      });
      const body = (await response.json().catch(() => null)) as { purged?: unknown; requested?: unknown } | null;
      return { purged: Number(body?.purged ?? 0), requested: Number(body?.requested ?? paths.length) };
    },
    fetchImpl: (url: string) => fetch(url, { headers: { "cache-control": "no-cache" } }),
    siteUrl: (process.env.SITE_URL || PRODUCTION_URL || "").replace(/\/$/, ""),
    now: () => Date.now(),
  };
}

/**
 * Bump the version row, which is what retires the cache.
 *
 * The value is the clock in milliseconds: monotonic, no read-modify-write, and it cannot collide
 * with an earlier bump. A PATCH that matched no row is not a bump, and saying so is the difference
 * between a cache that invalidates and one that only looks like it does.
 */
export async function bumpPublicCacheVersion(deps: CacheRetirementDeps): Promise<string> {
  const version = deps.now();
  const rows = await deps.patchVersion({ version, updated_at: new Date(version).toISOString() });
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error(`cache version bump matched no row in content_cache_version (id='${CACHE_VERSION_ID}')`);
  }
  const written = (rows[0] as { version?: unknown } | undefined)?.version;
  return String(written ?? version);
}

/** Render each changed page once, so the first reader after the bump is not the one paying for it. */
export async function warmPublicPaths(
  deps: CacheRetirementDeps,
  paths: readonly string[],
): Promise<{ warmed: number; failed: string[] }> {
  const failed: string[] = [];
  let warmed = 0;
  for (const path of paths) {
    let ok = false;
    try {
      const response = await deps.fetchImpl(`${deps.siteUrl}${path}`);
      ok = response.status < 500;
    } catch {
      ok = false;
    }
    if (ok) warmed += 1;
    else failed.push(path);
  }
  return { warmed, failed };
}

/**
 * Retire the cache for a set of paths, whoever changed the content.
 *
 * This is the same three steps a publish takes - bump, purge, warm - with the paths handed in. It
 * exists because a publish was the only writer that took them: on 2026-12-20 a row was changed and
 * the version bumped, and the page did not change for the reader, because the edge answered from
 * its own copy (cf-cache-status HIT, no x-zikr-cache, both fetches) and the Worker never ran. The
 * token retires the Worker's cache; only a purge reaches the edge, and the edge holds a page for
 * six hours.
 *
 * Purge before warming, for the same reason the publish path does: the warm render is what the
 * first reader then gets, and warming a page still cached under the old key measures the old bytes.
 */
export async function retirePublicPaths(
  paths: readonly string[],
  deps: CacheRetirementDeps,
): Promise<CacheRetirementResult> {
  const version = await bumpPublicCacheVersion(deps);
  await deps.purgePaths(paths);
  const warm = deps.siteUrl ? await warmPublicPaths(deps, paths) : { warmed: 0, failed: [] as string[] };
  return { ok: true, version, warmed: warm.warmed, failed: warm.failed };
}

export async function retirePublicCacheForVideo(
  input: { contentId: string },
  deps: CacheRetirementDeps,
): Promise<CacheRetirementResult> {
  const slug = await deps.readSlug(input.contentId).catch(() => null);
  return retirePublicPaths(videoPublishPaths(slug), deps);
}

/**
 * Retire the cache only for a publish that happened.
 *
 * A bump on a failed, deferred or held item would retire every cached page for nothing: the site
 * would re-render itself at its own cost for a video that is not there. So the outcome decides,
 * not the caller.
 *
 * A retirement that fails is loud in the log and does not throw. The video is already on the
 * channel by then, and throwing would hand the queue row back for a retry it must not get.
 */
export async function retireCacheForPublishOutcome(
  outcome: SocialPublishOutcome,
  input: { contentType: string | null | undefined; contentId: string | null | undefined },
  deps: CacheRetirementDeps = defaultCacheRetirementDeps(),
): Promise<CacheRetirementResult | null> {
  if (outcome !== "published") return null;
  if (typeof input.contentType !== "string" || !isVideoContentType(input.contentType) || !input.contentId) return null;
  try {
    const result = await retirePublicCacheForVideo({ contentId: input.contentId }, deps);
    // A purge that worked is the evidence the stored failure is history. Without this the record
    // outlives the condition it describes and the stall guard keeps raising it for 24 hours.
    if (result.ok) {
      await (deps.clearPurgeFailure ?? clearCachePurgeFailure)().catch(clearError => {
        console.error(
          "[social-publishing] the cache purged but the recorded purge failure could not be cleared:",
          clearError instanceof Error ? clearError.message : String(clearError),
        );
      });
    }
    if (result.ok && result.failed.length) {
      console.error(
        "[social-publishing] public cache retired but these pages did not warm:", input.contentId, result.failed.join(", "),
      );
    }
    return result;
  } catch (error) {
    console.error(
      "[social-publishing] public cache was NOT retired after a published video; the listing will keep its old render until the next publish or the TTL:",
      input.contentId,
      error instanceof Error ? error.message : String(error),
    );
    // A purge failure is the one retirement failure a person has to see: the bump happened, the page
    // did not retire, and nothing retries it. It is recorded for the stall guard to raise as a named
    // condition - not thrown, because the film is already on the channel and a throw would hand the
    // queue row back for a second publish, which is the one thing that must not happen.
    if (error instanceof CachePurgeError) {
      await recordCachePurgeFailure({ paths: error.paths, error: error.message, host: error.host, build: error.build }).catch(recordError => {
        console.error("[social-publishing] could not record the cache purge failure:", recordError instanceof Error ? recordError.message : String(recordError));
      });
    }
    return { ok: false, reason: error instanceof Error ? error.message : String(error) };
  }
}
