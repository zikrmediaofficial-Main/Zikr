import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// A per-creator credential is a refresh token that can post publicly to someone's
// own account. The failure that matters is not "the page looks wrong" - it is a
// lookup that answers with the wrong row and posts to a stranger's account.
//
// Two ways to get that wrong, so two assertions:
//   1. a request that omits the user id entirely;
//   2. a request that selects a credential by provider alone.

const service = readFileSync("src/features/social/services/creator-tiktok-credentials.ts", "utf8");
const connect = readFileSync("src/app/api/profile/tiktok/connect/route.ts", "utf8");
const disconnect = readFileSync("src/app/api/profile/tiktok/disconnect/route.ts", "utf8");
const callback = readFileSync("src/app/api/social/tiktok/callback/route.ts", "utf8");
const migration = readFileSync(
  "supabase/migrations/20261216021500_creator_publish_accounts.sql",
  "utf8",
);

// Every request to the creator store, wherever it lives.
const requests = [...service.matchAll(/`(\/rest\/v1\/creator_publish_accounts[^`]*)`/g)].map((m) => m[1]);
assert.ok(requests.length >= 3, "the creator store must be read, written and deleted through this module");

for (const url of requests) {
  assert.match(
    url,
    /user_id=eq\.\$\{id\}/,
    `every creator-credential request must be filtered by the user id: ${url}`,
  );
}

// The second shape of the same bug: provider-only selection.
for (const url of requests) {
  const filters = url.split("?")[1] ?? "";
  const hasProvider = /provider=eq\./.test(filters);
  const hasUser = /user_id=eq\./.test(filters);
  assert.ok(
    !hasProvider || hasUser,
    `a request must never select a creator credential by provider alone: ${url}`,
  );
}

// The write path is keyed on the pair, not on the provider.
assert.match(
  service,
  /on_conflict=user_id,provider/,
  "the upsert must conflict on (user_id, provider): provider alone would overwrite another creator's row",
);

// A user id is required, and a non-uuid is refused rather than passed through.
assert.match(service, /function requireUserId/, "the module must have one place that validates the user id");
assert.match(service, /if \(!UUID\.test\(value\)\)/, "a user id that is not a uuid must be refused");
assert.match(service, /refusing to read or write without one/, "the refusal must say what it refused");

// The routes take the user from the session, never from the request.
assert.match(connect, /supabase\.auth\.getUser\(\)/, "the connect route must read the session");
assert.match(disconnect, /supabase\.auth\.getUser\(\)/, "the disconnect route must read the session");
for (const [name, source] of [["connect", connect], ["disconnect", disconnect]] as const) {
  assert.ok(
    !/searchParams\.get\(["'](user|userId|user_id)/.test(source),
    `the ${name} route must not accept a user id as a parameter`,
  );
}

// The callback decides which store to write from the signed state, not a query value.
assert.match(callback, /isCreatorFlow = stateParts\[0\] === "creator"/, "the callback must branch on the signed purpose");
assert.match(callback, /saveCreatorTikTokCredential\(connectedBy/, "the creator branch must write the creator store");
assert.match(connect, /signState\(clientSecret, `creator\.\$\{user\.id\}\./, "the connect route must sign the creator purpose and the session user id");

// The migration: the pair is unique, tokens are server-only, and a deleted account takes its token with it.
assert.match(migration, /unique \(user_id, provider\)/, "the pair must be unique");
assert.match(migration, /references auth\.users\(id\) on delete cascade/, "a deleted account must take its token with it");
assert.match(migration, /revoke all on table public\.creator_publish_accounts from anon, authenticated/, "no client role may touch the token table");
assert.match(migration, /grant select, insert, update, delete on table public\.creator_publish_accounts to service_role/, "service_role is the only reader");
assert.match(migration, /enable row level security/, "RLS must be on even though only service_role has grants");

console.log("Creator TikTok credential contracts passed.");
