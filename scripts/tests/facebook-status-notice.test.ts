import assert from "node:assert/strict";
import { isFacebookQueryNoticeStale, stripFacebookQueryParams } from "../../src/features/social/services/facebook-status-notice";

// The rule: a URL notice never outlives a connection the credential row says is healthy.
for (const status of ["page_not_found", "oauth_failed", "permission_missing", "state_mismatch", "reauthorization_required", "admin_session_missing"]) {
  assert.equal(isFacebookQueryNoticeStale(status, "connected"), true, status + " over connected");
  assert.equal(isFacebookQueryNoticeStale(status, "reauthorization_required"), false, status + " over a failing row");
  assert.equal(isFacebookQueryNoticeStale(status, "error"), false, status + " over an errored row");
  assert.equal(isFacebookQueryNoticeStale(status, undefined), false, status + " before health loads");
}
assert.equal(isFacebookQueryNoticeStale("connected", "connected"), false);
assert.equal(isFacebookQueryNoticeStale(null, "connected"), false);

assert.equal(stripFacebookQueryParams("?facebook=page_not_found"), "");
assert.equal(stripFacebookQueryParams("?facebook=connected&insights=missing&tab=publishing"), "?tab=publishing");
assert.equal(stripFacebookQueryParams(""), "");
console.log("facebook-status-notice ok");
