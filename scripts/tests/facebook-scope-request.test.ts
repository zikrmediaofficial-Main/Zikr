import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  FACEBOOK_OPTIONAL_INSIGHTS_PERMISSION,
  FACEBOOK_REQUIRED_PUBLISH_PERMISSIONS,
  FACEBOOK_REQUESTED_PERMISSIONS,
} from "../../src/features/social/services/facebook-oauth-policy";

/**
 * A deprecated scope in the request does not fail on its own: Meta rejects the
 * whole authorisation with "Invalid Scopes: <name>", so one stale word turns a
 * working connect button into a dead end and looks like an account problem.
 * On 12 December the admin's tap died on exactly that.
 */
const KNOWN_GOOD = new Set([
  "pages_show_list",
  "pages_read_engagement",
  "pages_manage_posts",
  "read_insights",
]);

// Scopes Meta retired, plus the ones that only ever made sense for a user token.
const RETIRED = [
  "manage_pages",
  "publish_actions",
  "publish_pages",
  "publish_stream",
  "read_stream",
  "user_photos",
  "user_friends",
  "offline_access",
  "manage_notifications",
];

// 1. What we ask for is what publishing needs, and nothing else.
assert.deepEqual(
  [...FACEBOOK_REQUESTED_PERMISSIONS].sort(),
  [...FACEBOOK_REQUIRED_PUBLISH_PERMISSIONS, FACEBOOK_OPTIONAL_INSIGHTS_PERMISSION].sort(),
  "the requested scopes are the three publishing permissions plus the optional insights one",
);
for (const scope of FACEBOOK_REQUESTED_PERMISSIONS) {
  assert.ok(KNOWN_GOOD.has(scope), `${scope} must be on the known-good list before it is requested`);
}

// 2. The scope list is built in one place and from the policy constant.
const connect = readFileSync("src/app/api/admin/social/facebook/connect/route.ts", "utf8");
// The dialog URL - and with it the scope - moved into the shared builder when the business-type login
// configuration landed. The rule is unchanged, it just lives where the code does now.
const oauthPolicySource = readFileSync("src/features/social/services/facebook-oauth-policy.ts", "utf8");
assert.match(
  oauthPolicySource,
  /searchParams\.set\("scope", \(input\.permissions \?\? FACEBOOK_REQUESTED_PERMISSIONS\)\.join\(","\)\)/,
  "the shared Facebook dialog builder must build its scope from the policy constant",
);
assert.match(
  connect,
  /buildFacebookLoginDialogUrl\(/,
  "the connect route must build its dialog through the shared builder",
);
const builders = readdirSync("src", { recursive: true })
  .map(String)
  .filter((file) => file.endsWith(".ts") || file.endsWith(".tsx"))
  .filter((file) => {
    const path = join("src", file);
    try {
      return statSync(path).isFile() && /dialog\/oauth|oauth\/authorize/.test(readFileSync(path, "utf8"));
    } catch {
      return false;
    }
  })
  .filter((file) => readFileSync(join("src", file), "utf8").includes("facebook"));
assert.deepEqual(builders, ["features/social/services/facebook-oauth-policy.ts"], "only the shared builder composes a Facebook authorise URL");

// 3. No retired scope is requested anywhere in the source, on any path.
const sources = readdirSync("src", { recursive: true }).map(String).filter((file) => /\.(ts|tsx)$/.test(file));
const offenders: string[] = [];
for (const file of sources) {
  const text = readFileSync(join("src", file), "utf8");
  for (const scope of RETIRED) {
    // Match the scope as a quoted token so a mention in a comment is not a hit.
    if (new RegExp(`["'\`]${scope}["'\`]`).test(text)) offenders.push(`${file}: ${scope}`);
  }
}
assert.deepEqual(offenders, [], "a retired scope anywhere in the source would break the whole authorisation");

console.log("facebook scope request tests passed");
