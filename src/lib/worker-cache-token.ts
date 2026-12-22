// The token the Worker's page-cache key carries, as a plain function.
//
// It lives here rather than in worker.ts for the same reason worker-cache-policy does:
// worker.ts imports the built OpenNext worker, so a test cannot load it, and the rule that
// decides what a key means is the part worth exercising directly.
//
// Three components, and each exists because it can fail on its own:
//
//   base      env.CACHE_VERSION, the manual lever. Somebody may need to retire every entry by
//             hand, without a deploy and without a publish, and that lever costs one constant.
//   commit    the commit this build was made from. A deploy is new code in a new isolate, so
//             the commit retires every entry a deploy could have made stale, with no read and
//             no bump. Until 2026-12-22 the base was the only build-side component and it is
//             the constant "1", so a deploy rotated nothing: the database row was the entire
//             mechanism, and in every 402 window the Worker served and stored under the bare
//             base, a key space no successful bump ever retires.
//   database  the row a publish bumps (public.content_cache_version). A publish does not
//             change the commit, so publish-time invalidation still needs this.
//
// An empty or malformed commit must not collapse the token back to base alone: that is the
// same defect, a third time, and it would be silent. So the function reports whether it used a
// commit at all and the caller says so out loud when it did not.

/** A commit this code is willing to put in a key: hex, as git writes it, 7 to 40 characters. */
export const CACHE_TOKEN_COMMIT_PATTERN = /^[0-9a-f]{7,40}$/i;

/** The commit to use in a key, or null when the build cannot say what it is. */
export function usableCommit(raw: string | null | undefined): string | null {
  const commit = (raw ?? "").trim();
  return CACHE_TOKEN_COMMIT_PATTERN.test(commit) ? commit : null;
}

export interface CacheTokenParts {
  /** The build-specific part of the token: base, plus the commit when there is one. */
  build: string;
  /** The commit used, or null when the build could not name one. */
  commit: string | null;
  /** The whole token: the build part, plus the database row when the read answered. */
  token: string;
}

/**
 * Assemble the token. Same base, same commit and same row give the same token, so one build
 * cannot split its own cache across two key spaces.
 *
 * `database` is null when the version read failed. The token is then the build part alone, which
 * is still specific to this build: two builds never share a key space, and a build that stored
 * entries during an outage is retired by the next deploy rather than only by its TTL.
 */
export function cacheToken(
  base: string,
  commit: string | null,
  database: string | null
): CacheTokenParts {
  const usable = usableCommit(commit);
  const build = usable === null ? base : `${base}.${usable}`;
  return {
    build,
    commit: usable,
    token: database === null ? build : `${build}.${database}`,
  };
}
