import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// The creator store now holds three providers instead of one. The failure that
// matters is the same one as before, multiplied by three: a lookup that answers
// with the wrong row posts to a stranger's account, on a platform where the
// person may not even have an account.
//
// So the assertions are the same shape as the TikTok ones, checked over the new
// module and the routes that write it:
//   1. every request to the creator store carries the user id;
//   2. a provider is never selected without a user id;
//   3. the three providers are one list, rendered once;
//   4. a callback writes only the person named inside the signed state.

const service = readFileSync("src/features/social/services/creator-publish-accounts.ts", "utf8");
const connect = readFileSync("src/app/api/profile/publish/[provider]/connect/route.ts", "utf8");
const disconnect = readFileSync("src/app/api/profile/publish/[provider]/disconnect/route.ts", "utf8");
const callback = readFileSync("src/app/api/social/publish/[provider]/callback/route.ts", "utf8");
const card = readFileSync("src/features/profile/components/connected-accounts.tsx", "utf8");
const stateModule = readFileSync("src/features/social/services/oauth-state.ts", "utf8");
const redirectModule = readFileSync("src/features/social/services/oauth-redirect-uris.ts", "utf8");
const migration = readFileSync(
  "supabase/migrations/20261221010000_creator_publish_accounts_three_platforms.sql",
  "utf8",
);

const requests = [...service.matchAll(/`(\/rest\/v1\/creator_publish_accounts[^`]*)`/g)].map((m) => m[1]);
assert.ok(requests.length >= 3, "the store must be listed, upserted and deleted through this module");

for (const url of requests) {
  assert.match(
    url,
    /user_id=eq\.\$\{id\}/,
    `every creator-credential request must be filtered by the user id: ${url}`,
  );
  const filters = url.split("?")[1] ?? "";
  const hasProvider = /provider=eq\./.test(filters);
  const hasUser = /user_id=eq\./.test(filters);
  assert.ok(
    !hasProvider || hasUser,
    `a request must never select a creator credential by provider alone: ${url}`,
  );
}

assert.match(service, /on_conflict=user_id,provider/, "the upsert must conflict on (user_id, provider)");
assert.match(service, /function requireUserId/, "the module must have one place that validates the user id");
assert.match(service, /if \(!UUID\.test\(value\)\)/, "a user id that is not a uuid must be refused");

// The three platforms are one list, and readiness comes from granted scopes.
assert.match(
  service,
  /CREATOR_PUBLISH_PROVIDERS: readonly CreatorPublishProvider\[\] = \[\s*"youtube",\s*"facebook",\s*"tiktok",\s*\]/,
  "the provider list must be the three platforms in one place",
);
assert.match(service, /publishReady: missing\.length === 0/, "readiness must be computed from the granted scopes");

// The card renders the list, not three hand-written blocks.
assert.match(card, /CREATOR_PUBLISH_PROVIDERS\.map/, "the card must render one row per provider from the list");
assert.match(card, /listCreatorPublishAccounts\(user\.id\)/, "the card must read the signed-in user's own rows");
assert.match(card, /supabase\.auth\.getUser\(\)/, "the card must read the session itself");

// The routes take the user from the session, never from the request.
assert.match(connect, /supabase\.auth\.getUser\(\)/, "the connect route must read the session");
assert.match(disconnect, /supabase\.auth\.getUser\(\)/, "the disconnect route must read the session");
for (const [name, source] of [["connect", connect], ["disconnect", disconnect]] as const) {
  assert.ok(
    !/searchParams\.get\(["'](user|userId|user_id)/.test(source),
    `the ${name} route must not accept a user id as a parameter`,
  );
}

// Creator state cookies are unique per attempt, and both callbacks have one source of truth.
assert.match(stateModule, /createHash\("sha256"\)/);
assert.match(connect, /creatorOAuthStateCookieName\("youtube", state\)/);
assert.match(connect, /creatorOAuthStateCookieName\("facebook", state\)/);
assert.match(connect, /OAUTH_REDIRECT_URIS\.googleYouTubeCreator/, "the YouTube authorization request must use the canonical creator redirect URI");
assert.match(connect, /OAUTH_REDIRECT_URIS\.facebookCreator/, "the Facebook authorization request must use the canonical creator redirect URI");
assert.match(callback, /creatorOAuthStateCookieName\(provider, state\)/);
assert.match(callback, /OAUTH_REDIRECT_URIS\.googleYouTubeCreator/);
assert.match(callback, /OAUTH_REDIRECT_URIS\.facebookCreator/);
assert.match(redirectModule, /googleYouTubeCreator: PRODUCTION_URL \+ OAUTH_REDIRECT_PATHS\.youtubeCreator/);
assert.match(redirectModule, /facebookCreator: PRODUCTION_URL \+ OAUTH_REDIRECT_PATHS\.facebookCreator/);

// The callback writes the person named inside the signed state, and checks the
// state against the cookie this browser was given before it writes anything.
assert.match(callback, /readSignedOAuthState\(state, provider\)/, "the callback must verify the signed state");
assert.match(callback, /saveCreatorPublishCredential\(signed\.profileId/, "the write must be for the state's profile");
assert.ok(
  !/searchParams\.get\(["'](user|userId|user_id)/.test(callback),
  "the callback must not accept a user id as a parameter",
);

// The migration widens the check to exactly the three providers.
assert.match(
  migration,
  /check \(provider in \('tiktok', 'youtube', 'facebook'\)\)/,
  "the store must accept the three providers",
);

console.log("Creator publishing account contracts passed.");
