import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";

// The route must name an invalid app secret instead of reporting oauth_failed,
// because that generic status sent three diagnoses hunting in the wrong place.
const route = stripComments(readFileSync("src/app/api/admin/social/facebook/callback/route.ts", "utf8"));
assert.match(route, /function exchangeFailureStatus\(/, "the callback must classify an exchange failure");
assert.match(route, /error\?\.code === 1 \|\| \/client secret\/i\.test\(message\)\)/, "Meta's invalid-client-secret answer must be recognised");
assert.match(route, /return "app_secret_invalid"/, "the recognised answer must get its own status");
assert.equal(
  (route.match(/redirectResult\(exchangeFailureStatus\(/g) ?? []).length,
  2,
  "both the short-token and long-token exchanges must use the classifier",
);
assert.doesNotMatch(
  route,
  /if \(!shortTokenResult\.ok \|\| !shortToken\) return redirectResult\("oauth_failed"\)/,
  "the short-token exchange must not fall back to the generic status",
);

// And the admin screen must say what to fix, naming the variable and the Worker.
const client = stripComments(readFileSync("src/app/(ar)/admin/social/social-client.tsx", "utf8"));
assert.match(client, /app_secret_invalid: "/, "the admin must have a message for the new status");
const line = client.split("\n").find((value) => value.includes("app_secret_invalid: ")) ?? "";
assert.match(line, /FACEBOOK_APP_SECRET/, "the message must name the variable to fix");
assert.match(line, /zikr-admin/, "the message must name the Worker that carries it");
assert.doesNotMatch(line, /redirect_uri|Valid OAuth/, "the message must not send the reader after the redirect URI");

console.log("facebook oauth failure status tests passed");
