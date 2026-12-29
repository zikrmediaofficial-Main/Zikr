import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildFacebookLoginDialogUrl } from "../../src/features/social/services/facebook-oauth-policy";

// A Business-type Meta app takes a named login configuration: config_id INSTEAD of scope. Sending
// scope alone grants permissions but no assets, /me/accounts comes back empty, and the connect flow
// ends in "page not found" while every permission looks granted. These cases are the whole rule.

const business = buildFacebookLoginDialogUrl({
  clientId: "1684939193364455",
  redirectUri: "https://example.test/callback",
  state: "signed-state",
  version: "v26.0",
  configId: "1234567890123456",
});
assert.equal(business.searchParams.get("config_id"), "1234567890123456", "a configured app sends config_id");
assert.equal(business.searchParams.get("scope"), null, "a configured app must not send an ad-hoc scope");
assert.equal(business.searchParams.get("client_id"), "1684939193364455");
assert.equal(business.searchParams.get("redirect_uri"), "https://example.test/callback");
assert.equal(business.searchParams.get("response_type"), "code");
assert.equal(business.searchParams.get("state"), "signed-state");

const classic = buildFacebookLoginDialogUrl({
  clientId: "1684939193364455",
  redirectUri: "https://example.test/callback",
  state: "signed-state",
  configId: null,
});
assert.equal(classic.searchParams.get("config_id"), null, "an unconfigured app sends no config_id");
const scope = classic.searchParams.get("scope") ?? "";
for (const permission of ["pages_show_list", "pages_read_engagement", "pages_manage_posts"]) {
  assert.ok(scope.split(",").includes(permission), `the classic path still asks for ${permission}`);
}

const blank = buildFacebookLoginDialogUrl({
  clientId: "1684939193364455",
  redirectUri: "https://example.test/callback",
  state: "signed-state",
  configId: "   ",
});
assert.equal(blank.searchParams.get("config_id"), null, "a blank configuration id behaves as unset");
assert.ok((blank.searchParams.get("scope") ?? "").length > 0, "a blank configuration id keeps the scope path");

const envExample = readFileSync(".env.example", "utf8");
assert.match(envExample, /^FACEBOOK_LOGIN_CONFIG_ID=/m, "the Meta Business Login configuration ID must be documented as a runtime variable");
const route = readFileSync("src/app/api/admin/social/facebook/connect/route.ts", "utf8");
const creatorRoute = readFileSync("src/app/api/profile/publish/[provider]/connect/route.ts", "utf8");
assert.ok(creatorRoute.includes("buildFacebookLoginDialogUrl("), "profile creator link must use the shared Meta dialog builder");
assert.ok(creatorRoute.includes("configId: env.FACEBOOK_LOGIN_CONFIG_ID"), "profile creator link must pass the configured Business Login ID");
assert.ok(route.includes("buildFacebookLoginDialogUrl("), "the connect route builds the dialog through the shared builder");
assert.ok(route.includes("configId: env.FACEBOOK_LOGIN_CONFIG_ID"), "the route passes the configured login configuration id");

console.log("Facebook login dialog: config_id for a business-type app, scope for a classic one, and a blank id behaves as unset.");
