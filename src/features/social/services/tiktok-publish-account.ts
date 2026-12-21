/**
 * Which TikTok account publishes.
 *
 * There are two TikTok stores in this product, and they are not interchangeable:
 *
 * - the site store (`youtube_oauth_credentials`, provider tiktok), which holds
 *   the account somebody linked from the admin publishing centre;
 * - the creator store (`creator_publish_accounts`), which holds a person's own
 *   account, linked from their profile.
 *
 * On 12 December the site store was linked to a personal account with
 * `user.info.basic` only, so it cannot publish at all. The account that actually
 * holds `video.publish` is the brand account in the creator store, linked by the
 * same person. The publisher used to read only the site store, so it refused
 * before any provider call and nobody noticed which account was the problem.
 *
 * This module answers one question, and answers it without guessing: prefer the
 * site account when it holds the scope the flow needs, otherwise the creator
 * account of the person who linked the site one. It never searches across creators: posting as the
 * wrong person is worse than refusing, and choosing between several creators is
 * the routing decision that has not been made yet.
 *
 * It is pure on purpose. The resolution is the part that must be provable, and a
 * function with no database behind it can be proven by a test rather than by
 * posting a film.
 */
export const TIKTOK_PUBLISH_SCOPE = "video.publish";

export type TikTokPublishCandidate = {
  refreshToken: string;
  openId: string;
  displayName: string | null;
  grantedScopes: string[];
};

export type ResolvedTikTokPublishAccount = TikTokPublishCandidate & {
  /** Which store it came from, because a rotated token has to go back to the same one. */
  source: "site" | "creator";
  /** The creator store's key. Null when the site account is the one publishing. */
  userId: string | null;
  /** The admin who linked the site account; the creator row is looked up under the same id. */
  connectedBy: string;
};

export function hasTikTokScope(scopes: readonly string[], scope: string): boolean {
  return scopes.includes(scope);
}

function missingScope(scopes: readonly string[], scope: string): string[] {
  return hasTikTokScope(scopes, scope) ? [] : [scope];
}

function nameOf(candidate: { displayName: string | null; openId: string } | null): string {
  if (!candidate) return "none";
  return candidate.displayName?.trim() || candidate.openId;
}

function refusal(
  site: (TikTokPublishCandidate & { connectedBy: string }) | null,
  creator: (TikTokPublishCandidate & { userId: string }) | null,
  requiredScope: string,
): Error {
  if (!site && !creator) {
    return new Error(
      "TikTok publishing needs an account that holds video.publish, and no TikTok account is connected. Connect the account that should publish from the connected-accounts card on the profile page.",
    );
  }
  if (!site) {
    return new Error(
      `TikTok publishing needs an account that holds ${requiredScope}. The creator account «${nameOf(creator)}» is missing ${missingScope(creator?.grantedScopes ?? [], requiredScope).join(", ")}; reconnect it from the connected-accounts card on the profile page and approve it.`,
    );
  }
  const sitePart =
    `The site account «${nameOf(site)}» holds ${site.grantedScopes.join(", ") || "no scopes"}` +
    (hasTikTokScope(site.grantedScopes, requiredScope) ? "" : ` and is missing ${requiredScope}`);
  const creatorPart = creator
    ? `; the creator account «${nameOf(creator)}» is missing ${missingScope(creator.grantedScopes, requiredScope).join(", ")}`
    : "; no creator account is linked under the same owner";
  return new Error(
    `TikTok publishing needs an account that holds ${requiredScope}. ${sitePart}${creatorPart}. Reconnect the account that should publish from the connected-accounts card on the profile page and approve it.`,
  );
}

/**
 * Resolve the account that publishes, or refuse with the account name and the
 * scope it lacks. The refusal is the useful part: "TikTok is connected without
 * video.publish" was true and unhelpful, because the account it named was not the
 * one anybody meant.
 */
export function resolveTikTokPublishAccount(input: {
  site: (TikTokPublishCandidate & { connectedBy: string }) | null;
  creator: (TikTokPublishCandidate & { userId: string }) | null;
  /** What the account must hold for the flow in use: video.publish for Direct Post, video.upload for drafts. */
  requiredScope: string;
}): ResolvedTikTokPublishAccount {
  const { site, creator, requiredScope } = input;
  if (site && hasTikTokScope(site.grantedScopes, requiredScope)) {
    return { ...site, source: "site", userId: null };
  }
  if (creator && hasTikTokScope(creator.grantedScopes, requiredScope)) {
    return { ...creator, source: "creator", connectedBy: creator.userId };
  }
  throw refusal(site, creator, requiredScope);
}
