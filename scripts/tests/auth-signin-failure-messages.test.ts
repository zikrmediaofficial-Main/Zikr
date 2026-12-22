/**
 * A failed sign-in says which failure it was, and never guesses at the password.
 *
 * On 22 December the auth gateway was answering 402 and a person with a correct password was told
 * "wrong email or password" - the one message that makes someone reset a password that was never
 * broken. This pins the four outcomes a person acts on differently, and pins that a gateway refusal
 * and a transport failure are never reported as a credential verdict.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { stripComments } from "../lib/source-code.mjs";

import {
  classifySignInFailure,
  loginFailureMessage,
  type SignInFailure,
} from "../../src/features/auth/sign-in-failure";

const CREDENTIALS = "البريد الإلكتروني أو كلمة المرور غير صحيحة.";

// 1. A real credential rejection: the auth API said so, so we say so.
assert.equal(
  classifySignInFailure({ message: "Invalid login credentials", status: 400 }),
  "credentials",
  "an invalid-grant answer from the auth API is the credentials case",
);
assert.equal(loginFailureMessage("credentials"), CREDENTIALS);

// 2. The regression this file exists for: a gateway refusal is not a password verdict.
const quota = classifySignInFailure({ message: "exceed_egress_quota", status: 402 });
assert.equal(quota, "unavailable", "a 402 quota wall is the service being unavailable");
assert.notEqual(
  loginFailureMessage(quota),
  CREDENTIALS,
  "a person with a correct password must not be told their password is wrong during an outage",
);
assert.match(loginFailureMessage(quota), /لم نتحقق من كلمة المرور/, "and the message says the password was not judged");

// 3. Server-side failures and transport failures are the same class for the person reading them.
assert.equal(classifySignInFailure({ message: "Internal Server Error", status: 503 }), "unavailable");
assert.equal(classifySignInFailure({ message: "fetch failed" }), "unavailable", "a thrown transport error is not a verdict");
assert.equal(classifySignInFailure({ message: "" }), "unavailable", "an empty message is never evidence about a password");
assert.equal(classifySignInFailure({ message: "Something nobody has seen before" }), "unavailable");

// 4. The three failures the old code already named keep their own sentence.
assert.equal(classifySignInFailure({ message: "Email not confirmed", status: 400 }), "unconfirmed");
assert.equal(classifySignInFailure({ message: "Request rate limit reached", status: 429 }), "rate_limited");
assert.equal(classifySignInFailure({ message: "Email logins are disabled", status: 400 }), "provider_disabled");

// 5. An auth API 400 with an unrecognised body is its invalid-grant class, and that is ours to state.
assert.equal(classifySignInFailure({ message: "unexpected 400 body", status: 400 }), "credentials");

// 6. The classifier can only ever answer one of five things, so a sixth cannot appear silently.
const answers = new Set<SignInFailure>([
  classifySignInFailure({ message: "Invalid login credentials", status: 400 }),
  classifySignInFailure({ message: "x", status: 402 }),
  classifySignInFailure({ message: "Email not confirmed" }),
  classifySignInFailure({ message: "rate limit", status: 429 }),
  classifySignInFailure({ message: "Email logins are disabled" }),
]);
assert.equal(answers.size, 5, "every outcome has its own answer");

// 7. The credentials sentence is written once, in loginFailureMessage, so no call site can hardcode it
//    again and skip the classification.
const modules = ["src/features/auth/sign-in-failure.ts", "src/features/auth/actions.ts"]
  .map((path) => stripComments(readFileSync(path, "utf8")))
  .join("\n");
const occurrences = modules.split(CREDENTIALS).length - 1;
assert.equal(occurrences, 1, `the credentials sentence must exist once, found ${occurrences}`);

console.log("auth sign-in failures: a gateway refusal is never reported as a wrong password.");
